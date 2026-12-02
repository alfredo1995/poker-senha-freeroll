import "dotenv/config";
import { logger } from "../shared/logger.js";
import { config } from "../shared/config.js";
import { initializeDiscoveryQueries, runDiscoveryCycle } from "../discovery/index.js";
import { crawlStaticPage, crawlRSSFeed } from "../crawler/index.js";
import { extractFreerolls } from "../parser/index.js";
import { publishFreerolls } from "../publisher/index.js";
import {
  getSourcesForMonitoring,
  upsertSourceDocument,
  insertSourceLink,
  updateSourceCheck,
} from "../db/supabase.js";
import { SourceType } from "../shared/types.js";

const mainLogger = logger.child({ component: "main-once" });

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
        let rawText = "";
        let title: string | null = null;
        let publishedAt: Date | null = null;
        let links: Array<{ url: string; classification: string | null }> = [];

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
              await extractFreerolls(id, source.id, r.url, r.rawText, sourceType);
            }
          }
          await updateSourceCheck(source.id, true, 5);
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
          await extractFreerolls(id, source.id, result.url, result.rawText, sourceType);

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
      } catch (error) {
        mainLogger.warn({ sourceId: source.id, url: source.url, error: error instanceof Error ? error.message : error }, "Crawl failed");
        await updateSourceCheck(source.id, false, -10);
      }
    }
    mainLogger.info({ totalNewDocs }, "Crawling completed");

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