import "dotenv/config";
import { logger } from "../../shared/logger";
import { config } from "../../shared/config";
import {
  SupabaseFreerollRepository,
  SupabaseSourceRepository,
  SupabaseDiscoveryQueryRepository,
  SupabaseSourceDocumentRepository,
  SupabaseSourceLinkRepository,
} from "../../infrastructure/persistence";
import {
  CheerioCrawler,
  OpenAIParser,
  HttpPublisher,
} from "../../infrastructure/external";
import { createSearchProvider, shutdownSearch } from "../../infrastructure/external/free-search-hub.provider";
import {
  CrawlSourceUseCase,
  DiscoverFreerollsUseCase,
  ParseDocumentUseCase,
  PublishFreerollsUseCase,
} from "../../application/use-cases";
import { Worker } from "bullmq";
import {
  QUEUE_NAMES,
  connection,
  addCrawlJob,
  crawlQueue,
  discoveryQueue,
} from "../../infrastructure/queue/bullmq-queues";
import { startAdminServer } from "../admin";

const mainLogger = logger.child({ component: "orchestrator" });

async function main(): Promise<void> {
  mainLogger.info("Starting FreeRoll Discovery Engine (Clean Architecture)");

  try {
    // --- Infraestrutura (adaptadores) ---
    const freerollRepository = new SupabaseFreerollRepository(
      config.supabase.url,
      config.supabase.serviceRoleKey,
    );
    const sourceRepository = new SupabaseSourceRepository(
      config.supabase.url,
      config.supabase.serviceRoleKey,
    );
    const discoveryQueryRepository = new SupabaseDiscoveryQueryRepository(
      config.supabase.url,
      config.supabase.serviceRoleKey,
    );
    const sourceDocumentRepository = new SupabaseSourceDocumentRepository(
      config.supabase.url,
      config.supabase.serviceRoleKey,
    );
    const sourceLinkRepository = new SupabaseSourceLinkRepository(
      config.supabase.url,
      config.supabase.serviceRoleKey,
    );

    const crawler = new CheerioCrawler();
    const searchProvider = createSearchProvider();
    const parser = new OpenAIParser();
    const publisher = new HttpPublisher();

    // --- Casos de uso ---
    const crawlUseCase = new CrawlSourceUseCase(
      crawler,
      sourceRepository,
      sourceDocumentRepository,
      sourceLinkRepository,
    );
    const discoverUseCase = new DiscoverFreerollsUseCase(
      searchProvider,
      discoveryQueryRepository,
      sourceRepository,
    );
    const parseUseCase = new ParseDocumentUseCase(parser);
    const publishUseCase = new PublishFreerollsUseCase(publisher);

    // --- Workers BullMQ ---
    const crawlWorker = new Worker(
      QUEUE_NAMES.CRAWL,
      async (job) => {
        // Trata job de monitoramento agendado (sem dados de crawl)
        if (job.name === "scheduled-monitoring") {
          mainLogger.debug({ jobId: job.id }, "Running scheduled source monitoring");
          const sources = await sourceRepository.getForMonitoring(200);
          for (const source of sources) {
            if (!source.url) {
              mainLogger.warn({ sourceId: source.id }, "Source has no URL, skipping");
              continue;
            }
            await addCrawlJob({
              sourceId: source.id,
              url: source.url,
              sourceType: source.sourceType,
            });
          }
          return;
        }

        const { sourceId, url, sourceType, depth } = job.data as {
          sourceId: string;
          url: string;
          sourceType: string;
          depth?: number;
        };

        if (!url) {
          throw new Error(`Crawl job ${job.id} has undefined URL`);
        }

        mainLogger.debug({ jobId: job.id, sourceId, url }, "Processing crawl job");
        await crawlUseCase.execute({ sourceId, url, sourceType: sourceType || "web" });
      },
      { connection, concurrency: config.crawler.maxConcurrent },
    );

    crawlWorker.on("failed", (job, err) => {
      mainLogger.error({ jobId: job?.id, error: err.message }, "Crawl job failed");
    });

    // --- Scheduler de jobs repetíveis ---
    await discoveryQueue.add(
      "scheduled-discovery",
      {},
      {
        repeat: { pattern: `*/${config.discovery.searchIntervalMinutes} * * * *` },
        jobId: "scheduled-discovery",
      },
    );

    await crawlQueue.add(
      "scheduled-monitoring",
      {},
      {
        repeat: { pattern: "*/5 * * * *" },
        jobId: "scheduled-monitoring",
      },
    );

    // --- Admin API ---
    await startAdminServer();

    mainLogger.info("Discovery engine running. Press Ctrl+C to stop.");

    const shutdown = async (signal: string) => {
      mainLogger.info({ signal }, "Shutting down...");
      await shutdownSearch();
      await crawlWorker.close();
      mainLogger.info("Shutdown complete");
      process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    mainLogger.fatal({ error }, "Failed to start discovery engine");
    process.exit(1);
  }
}

main();
