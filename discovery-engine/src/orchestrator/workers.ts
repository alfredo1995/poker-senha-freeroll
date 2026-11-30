import { Worker } from "bullmq";
import { connection, QUEUE_NAMES } from "../orchestrator/queues.js";
import { logger } from "../shared/logger.js";
import { runDiscoveryCycle } from "../discovery/index.js";
import { crawlSource } from "../crawler/index.js";
import { extractFreerolls } from "../parser/index.js";
import { upsertSourceDocument, getUnprocessedSourceLinks, markSourceLinkProcessed } from "../db/supabase.js";
import { addCrawlJob, addParseJob, addSourceExpansionJob, addPublishJob, addExpireJob } from "../orchestrator/queues.js";
import { SourceType } from "../shared/types.js";
import { runSourceExpansion } from "../discovery/index.js";
import { publishFreerolls } from "../publisher/index.js";

const workerLogger = logger.child({ component: "workers" });

// Discovery Worker
export const discoveryWorker = new Worker(
  QUEUE_NAMES.DISCOVERY,
  async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing discovery job");
    await runDiscoveryCycle();
  },
  { connection, concurrency: 1 }
);

discoveryWorker.on("completed", (job) => {
  workerLogger.debug({ jobId: job.id }, "Discovery job completed");
});

discoveryWorker.on("failed", (job, err) => {
  workerLogger.error({ jobId: job?.id, error: err.message }, "Discovery job failed");
});

// Crawl Worker
export const crawlWorker = new Worker(
  QUEUE_NAMES.CRAWL,
  async (job) => {
    const { sourceId, url, sourceType, depth } = job.data;
    workerLogger.debug({ jobId: job.id, sourceId, url }, "Processing crawl job");
    await crawlSource(sourceId, url, sourceType);
  },
  { connection, concurrency: config.crawler.maxConcurrent }
);

crawlWorker.on("completed", (job) => {
  workerLogger.debug({ jobId: job.id }, "Crawl job completed");
});

crawlWorker.on("failed", (job, err) => {
  workerLogger.error({ jobId: job?.id, error: err.message }, "Crawl job failed");
});

// Parse Worker
export const parseWorker = new Worker(
  QUEUE_NAMES.PARSE,
  async (job) => {
    const { documentId, sourceId, url, rawText, sourceType } = job.data;
    workerLogger.debug({ jobId: job.id, documentId }, "Processing parse job");
    await extractFreerolls(documentId, sourceId, url, rawText, sourceType);
  },
  { connection, concurrency: 3 }
);

parseWorker.on("completed", (job) => {
  workerLogger.debug({ jobId: job.id }, "Parse job completed");
});

parseWorker.on("failed", (job, err) => {
  workerLogger.error({ jobId: job?.id, error: err.message }, "Parse job failed");
});

// Deduplicate Worker
export const deduplicateWorker = new Worker(
  QUEUE_NAMES.DEDUPLICATE,
  async (job) => {
    const { freerollId } = job.data;
    workerLogger.debug({ jobId: job.id, freerollId }, "Processing deduplicate job");
    // Deduplication is handled in upsertFreeroll via fingerprint
    // This worker can do additional cross-source deduplication if needed
  },
  { connection, concurrency: 5 }
);

// Publish Worker
export const publishWorker = new Worker(
  QUEUE_NAMES.PUBLISH,
  async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing publish job");
    await publishFreerolls();
  },
  { connection, concurrency: 1 }
);

publishWorker.on("completed", (job) => {
  workerLogger.debug({ jobId: job.id }, "Publish job completed");
});

publishWorker.on("failed", (job, err) => {
  workerLogger.error({ jobId: job?.id, error: err.message }, "Publish job failed");
});

// Expire Worker
export const expireWorker = new Worker(
  QUEUE_NAMES.EXPIRE,
  async (job) => {
    const { olderThanHours } = job.data;
    workerLogger.debug({ jobId: job.id }, "Processing expire job");
    // Implemented in publisher
  },
  { connection, concurrency: 1 }
);

// Source Expansion Worker
export const sourceExpansionWorker = new Worker(
  QUEUE_NAMES.SOURCE_EXPANSION,
  async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing source expansion job");
    await runSourceExpansion();
  },
  { connection, concurrency: 1 }
);

// Recheck Worker - reprocess failed sources
export const recheckWorker = new Worker(
  QUEUE_NAMES.RECHECK,
  async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing recheck job");
    // Could re-add failed sources to crawl queue
  },
  { connection, concurrency: 2 }
);

// Graceful shutdown
export async function closeWorkers(): Promise<void> {
  workerLogger.info("Closing workers...");
  await Promise.all([
    discoveryWorker.close(),
    crawlWorker.close(),
    parseWorker.close(),
    deduplicateWorker.close(),
    publishWorker.close(),
    expireWorker.close(),
    sourceExpansionWorker.close(),
    recheckWorker.close(),
  ]);
  workerLogger.info("Workers closed");
}

import { config } from "../shared/config.js";