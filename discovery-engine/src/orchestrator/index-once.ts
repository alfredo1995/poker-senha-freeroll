import "dotenv/config";
import { logger } from "../shared/logger.js";
import { config } from "../shared/config.js";
import { initializeDiscoveryQueries, runDiscoveryCycle, runSourceExpansion } from "../discovery/index.js";
import { crawlStaticPage, crawlRSSFeed } from "../crawler/index.js";
import { extractFreerolls } from "../parser/index.js";
import { publishFreerolls } from "../publisher/index.js";
import {
  getSourcesForMonitoring,
  upsertSourceDocument,
  insertSourceLink,
  updateSourceCheck,
} from "../db/supabase.js";
import { recordSourceFeedback, applySourceScore, getBestHours, applyTemporalScheduling } from "../db/feedback.js";
import { SourceType } from "../shared/types.js";

const mainLogger = logger.child({ component: "main-once" });

function httpStatusFromError(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/HTTP (\d{3})/);
  return match ? Number(match[1]) : null;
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

    // 2. Run discovery cycle (Brave Search → new sources in Supabase)
    mainLogger.info("Running discovery cycle...");
    await runDiscoveryCycle();
    mainLogger.info("Discovery cycle completed");

    // 3. Crawl sources synchronously
    mainLogger.info("Fetching sources for monitoring...");
    const sources = await getSourcesForMonitoring(50);
    mainLogger.info({ count: sources.length }, "Sources to crawl");

    let totalNewDocs = 0;
    for (const source of sources) {
      try {
        const sourceType = (source.source_type as SourceType) ?? SourceType.Web;
        let extractions = 0;
        let validPasswords = 0;

        if (sourceType === SourceType.RSS) {
          const results = await crawlRSSFeed(source.url);
          for (const r of results) {
            const { id, isNew } = await upsertSourceDocument({
              sourceId: source.id,
              canonicalUrl: r.url,
              title: r.title,
              contentHash: r.contentHash,
              rawText: r.rawText,
              publishedAt: r.publishedAt,
              metadata: r.metadata,
            });
            if (isNew) {
              totalNewDocs++;
              const parsed = await extractFreerolls(id, source.id, r.url, r.rawText, sourceType);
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
          continue;
        }

        const result = await crawlStaticPage(source.url);
        const { id, isNew } = await upsertSourceDocument({
          sourceId: source.id,
          canonicalUrl: result.url,
          title: result.title,
          contentHash: result.contentHash,
          rawText: result.rawText,
          publishedAt: result.publishedAt,
          metadata: result.metadata,
        });

        if (isNew) {
          totalNewDocs++;
          mainLogger.debug({ sourceId: source.id, url: source.url }, "New document, parsing...");
          const parsed = await extractFreerolls(id, source.id, result.url, result.rawText, sourceType);
          extractions = parsed.extractions;
          validPasswords = parsed.validPasswords;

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
      } catch (error) {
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
      }
    }
    mainLogger.info({ totalNewDocs }, "Crawling completed");

    // 3b. Expand the source graph for free from links found in crawled pages.
    try {
      await runSourceExpansion();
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
    try {
      await publishFreerolls();
      mainLogger.info("Publishing completed");
    } catch (error) {
      mainLogger.error({ err: error instanceof Error ? error.message : error }, "Publishing failed");
    }

    mainLogger.info("One-shot execution completed successfully");
    process.exit(0);
  } catch (error) {
    mainLogger.fatal(
      { err: error instanceof Error ? { message: error.message, stack: error.stack } : error },
      "One-shot execution failed"
    );
    process.exit(1);
  }
}

runOnce();