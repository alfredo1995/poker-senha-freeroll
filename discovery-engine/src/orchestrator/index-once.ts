import "dotenv/config";
import { logger } from "../shared/logger.js";
import { config } from "../shared/config.js";
import { initializeDiscoveryQueries, runDiscoveryCycle, runSourceExpansion } from "../discovery/index.js";
import { crawlStaticPage, crawlRSSFeed, getCrawlMetrics, getCrawlAggregates, getCrawlSuccessRate } from "../crawler/index.js";
import { extractFreerolls } from "../parser/index.js";
import { publishFreerolls } from "../publisher/index.js";
import { shutdownSearch } from "../infrastructure/external/free-search-hub.provider.js";
import { closeQueues } from "../orchestrator/queues.js";
import {
  getSourcesForMonitoring,
  upsertSourceDocument,
  markSourceDocumentParsed,
  insertSourceLink,
  updateSourceCheck,
} from "../db/supabase.js";
import { recordSourceFeedback, applySourceScore, getBestHours, applyTemporalScheduling, logDiagnosticReport } from "../db/feedback.js";
import { SourceType } from "../shared/types.js";

const mainLogger = logger.child({ component: "main-once" });

function httpStatusFromError(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/HTTP (\d{3})/);
  return match ? Number(match[1]) : null;
}

function getSelectorForSource(source: { url: string; source_type: string | null }): string {
  const url = source.url;
  if (url.includes("freerollpass.com")) return "freerollpass";
  if (url.includes("cardmates.com.br")) return "cardmates";
  if (url.includes("freerollsdb.com")) return "freerollsdb";
  if (url.includes("freeroll.today")) return "freeroll-today";
  if (url.includes("freerolltracker.com")) return "freeroll-tracker";
  if (url.includes("gipsyteam.com.br")) return "gipsyteam";
  if (url.includes("pokernews.com")) return "pokernews";
  if (url.includes("freeroll-password.com")) return "freeroll-password";
  if (url.includes("freerollpasswords.com")) return "freerollpasswords";
  if (url.includes("pokerfreerollpasswords.com")) return "pokerfreerollpasswords";
  if (url.includes("worldpokerdeals.com")) return "worldpokerdeals";
  if (url.includes("anygamesir.com")) return "anygamesir";
  if (url.includes("pokerdicas.com")) return "pokerdicas";
  if (url.includes("mundopoker.com.br")) return "mundopoker";
  if (url.includes("coinpoker.com")) return "coinpoker";
  if (url.includes("playfreerolls.com")) return "playfreerolls";
  if (url.includes("findpokertournaments.com")) return "findpokertournaments";
  if (url.includes("acrpoker.eu")) return "acr-official";
  if (url.includes("partypoker.com")) return "partypoker";
  if (url.includes("torneos.poker")) return "suprema";
  if (url.includes("rakeback.com")) return "rakeback";
  if (url.includes("universalpoker.com")) return "universal-poker";
  if (url.includes("raketherake.com")) return "raketherake";
  if (url.includes("freerollsbrasil.com.br")) return "freerolls-brasil";
  return "default";
}

async function runOnce(): Promise<void> {
  mainLogger.info("Starting FreeRoll Discovery Engine (one-shot, no Redis)");

  try {
    // 1. Initialize discovery queries (best-effort: one bad query must not abort)
    try {
      await initializeDiscoveryQueries();
      mainLogger.info("Discovery queries initialized");
    } catch (error) {
      mainLogger.warn(
        { err: error instanceof Error ? error.message : error },
        "Discovery query initialization failed (continuing)"
      );
    }

    // 2. Run keyword discovery and add new sources to Supabase.
    mainLogger.info("Running discovery cycle...");
    const discovery = await runDiscoveryCycle();
    mainLogger.info("Discovery cycle completed");

    // 3. Crawl sources synchronously
    mainLogger.info("Fetching sources for monitoring...");
    const sources = await getSourcesForMonitoring(config.discovery.monitoredSourcesPerRun);
    mainLogger.info({ count: sources.length }, "Sources to crawl");

    let totalNewDocs = 0;
    let blockedCount = 0;
    let failedCount = 0;
    const sourceMetrics: Array<{ sourceId: string; url: string; selector: string; success: boolean; httpStatus: number | null; extractions: number; validPasswords: number; latencyMs: number }> = [];

    for (const source of sources) {
      const sourceStartTime = Date.now();
      try {
        const sourceType = (source.source_type as SourceType) ?? SourceType.Web;
        const selector = getSelectorForSource(source);
        let extractions = 0;
        let validPasswords = 0;

        if (sourceType === SourceType.RSS) {
          const results = await crawlRSSFeed(source.url);
          for (const r of results) {
            const { id, isNew, needsParse, metadata } = await upsertSourceDocument({
              sourceId: source.id,
              canonicalUrl: r.url,
              title: r.title,
              contentHash: r.contentHash,
              rawText: r.rawText,
              publishedAt: r.publishedAt,
              metadata: r.metadata,
            });
            if (isNew) totalNewDocs++;
            if (needsParse) {
              const parsed = await extractFreerolls(id, source.id, r.url, r.rawText, sourceType);
              await markSourceDocumentParsed(id, metadata);
              extractions += parsed.extractions;
              validPasswords += parsed.validPasswords;
            }
          }
          await updateSourceCheck(source.id, true, 5);
          await recordSourceFeedback({
            sourceId: source.id,
            httpStatus: 200,
            success: true,
            newDocuments: results.length,
            extractions,
            validPasswords,
            pattern: "rss",
          });
          await applySourceScore(source.id, { success: true, httpStatus: 200, extractions, validPasswords });
          sourceMetrics.push({
            sourceId: source.id,
            url: source.url,
            selector,
            success: true,
            httpStatus: 200,
            extractions,
            validPasswords,
            latencyMs: Date.now() - sourceStartTime,
          });
          continue;
        }

        const outcome = await crawlStaticPage(source.url, selector, source.id);

        // Handle blocked domains (403/429) gracefully - not a fatal error
        if (!outcome.success) {
          if (outcome.isBlocked) {
            blockedCount++;
            mainLogger.info(
              { sourceId: source.id, url: source.url, status: outcome.httpStatus },
              "Domain blocked (403/429), skipping gracefully"
            );
            await updateSourceCheck(source.id, false, -5); // mild penalty
            await recordSourceFeedback({
              sourceId: source.id,
              httpStatus: outcome.httpStatus ?? 403,
              success: false,
              notes: outcome.error,
            });
            await applySourceScore(source.id, { success: false, httpStatus: outcome.httpStatus ?? 403 });
            sourceMetrics.push({
              sourceId: source.id,
              url: source.url,
              selector,
              success: false,
              httpStatus: outcome.httpStatus ?? 403,
              extractions: 0,
              validPasswords: 0,
              latencyMs: Date.now() - sourceStartTime,
            });
            continue; // Continue to next source - don't fail the job
          }
          // Other errors - throw to be caught by outer catch
          throw new Error(outcome.error ?? "Unknown crawl error");
        }

        const result = outcome.result!;
        const { id, isNew, needsParse, metadata } = await upsertSourceDocument({
          sourceId: source.id,
          canonicalUrl: result.url,
          title: result.title,
          contentHash: result.contentHash,
          rawText: result.rawText,
          publishedAt: result.publishedAt,
          metadata: result.metadata,
        });

        if (isNew) totalNewDocs++;
        if (needsParse) {
          const parsed = await extractFreerolls(id, source.id, result.url, result.rawText, sourceType);
          await markSourceDocumentParsed(id, metadata);
          extractions = parsed.extractions;
          validPasswords = parsed.validPasswords;
        }

        if (isNew) {
          for (const link of result.links) {
            await insertSourceLink({
              sourceDocumentId: id,
              discoveredUrl: link.url,
              classification: link.classification,
            });
          }
        }

        const relevanceDelta = isNew ? Math.min(2, 10) : -2;
        await updateSourceCheck(source.id, true, relevanceDelta);
        await recordSourceFeedback({
          sourceId: source.id,
          httpStatus: 200,
          success: true,
          newDocuments: isNew ? 1 : 0,
          extractions,
          validPasswords,
          pattern: "password",
        });
        await applySourceScore(source.id, {
          success: true,
          httpStatus: 200,
          newDocuments: isNew ? 1 : 0,
          extractions,
          validPasswords,
        });
        if (validPasswords > 0) {
          await applyTemporalScheduling(source.id, "password");
        }
        sourceMetrics.push({
          sourceId: source.id,
          url: source.url,
          selector,
          success: true,
          httpStatus: 200,
          extractions,
          validPasswords,
          latencyMs: Date.now() - sourceStartTime,
        });
      } catch (error) {
        failedCount++;
        const httpStatus = httpStatusFromError(error);
        mainLogger.warn(
          { sourceId: source.id, url: source.url, httpStatus, error: error instanceof Error ? error.message : error },
          "Crawl failed"
        );
        await updateSourceCheck(source.id, false, -10);
        await recordSourceFeedback({
          sourceId: source.id,
          httpStatus,
          success: false,
          notes: error instanceof Error ? error.message : String(error),
        });
        await applySourceScore(source.id, { success: false, httpStatus });
        sourceMetrics.push({
          sourceId: source.id,
          url: source.url,
          selector: getSelectorForSource(source),
          success: false,
          httpStatus,
          extractions: 0,
          validPasswords: 0,
          latencyMs: Date.now() - sourceStartTime,
        });
      }
    }
    
    // Log diagnostic summary
    const selectorStats = new Map<string, { total: number; success: number; blocked: number; failed: number; extractions: number; validPasswords: number; avgLatency: number }>();
    for (const m of sourceMetrics) {
      const s = selectorStats.get(m.selector) ?? { total: 0, success: 0, blocked: 0, failed: 0, extractions: 0, validPasswords: 0, avgLatency: 0 };
      s.total++;
      if (m.success) s.success++;
      else if (m.httpStatus === 403 || m.httpStatus === 429) s.blocked++;
      else s.failed++;
      s.extractions += m.extractions;
      s.validPasswords += m.validPasswords;
      s.avgLatency = (s.avgLatency * (s.total - 1) + m.latencyMs) / s.total;
      selectorStats.set(m.selector, s);
    }
    
    mainLogger.info(
      { 
        totalNewDocs, 
        blockedCount, 
        failedCount,
        selectorStats: Object.fromEntries(selectorStats),
      }, 
      "Crawling completed with diagnostics"
    );

    // 3b. Expand the source graph for free from links found in crawled pages.
    try {
      if (config.discovery.sourceExpansionEnabled) await runSourceExpansion();
    } catch (error) {
      mainLogger.warn({ err: error instanceof Error ? error.message : error }, "Source expansion failed");
    }

    // 3c. Learn which hours actually yield passwords (feedback memory).
    try {
      const best = await getBestHours(10);
      if (best.length) {
        mainLogger.info({ bestHours: best.slice(0, 5) }, "Learned best password hours");
      }
    } catch {
      // best-effort learning; never block publishing
    }

    // 4. Publish freerolls to main site
    mainLogger.info("Publishing freerolls...");
    await publishFreerolls();
    mainLogger.info("Publishing completed");

    if (discovery.searched > 0 && discovery.searched === discovery.failed) {
      throw new Error("Every discovery search failed during this cycle");
    }

    // 5. Log diagnostic report for observability
    try {
      await logDiagnosticReport();
    } catch (error) {
      mainLogger.debug({ err: error instanceof Error ? error.message : error }, "Diagnostic report failed");
    }

    mainLogger.info("One-shot execution completed successfully");
    await shutdownSearch();
    await closeQueues();
    process.exit(0);
  } catch (error) {
    mainLogger.fatal(
      { err: error instanceof Error ? { message: error.message, stack: error.stack } : error },
      "One-shot execution failed"
    );
    try { await shutdownSearch(); } catch {}
    try { await closeQueues(); } catch {}
    process.exit(1);
  }
}

runOnce();
