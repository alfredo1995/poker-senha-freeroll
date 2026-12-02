import { Queue, Worker, QueueEvents } from "bullmq";
import Redis from "ioredis";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";

const queueLogger = logger.child({ component: "queues" });

let redisConnection: Redis | null = null;

export function getConnection(): Redis {
  if (!redisConnection) {
    redisConnection = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
      db: config.redis.db,
      maxRetriesPerRequest: null,
      retryStrategy: (times: number) => Math.min(times * 100, 3000),
      enableReadyCheck: true,
      lazyConnect: true,
      tls: {},
    });

    redisConnection.on("error", (err: Error) => {
      queueLogger.error({ error: err.message }, "Redis connection error");
    });

    redisConnection.on("connect", () => {
      queueLogger.info("Redis connected");
    });

    redisConnection.on("close", () => {
      queueLogger.warn("Redis connection closed");
    });
  }
  return redisConnection;
}

// Queue names
export const QUEUE_NAMES = {
  DISCOVERY: "discovery",
  CRAWL: "crawl",
  PARSE: "parse",
  DEDUPLICATE: "deduplicate",
  PUBLISH: "publish",
  EXPIRE: "expire",
  RECHECK: "recheck",
  SOURCE_EXPANSION: "source_expansion",
} as const;

type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// Create queues lazily to avoid Redis connection when not needed
const queues: Partial<Record<QueueName, Queue>> = {};

export function getQueue(name: QueueName): Queue {
  if (!queues[name]) {
    const connection = getConnection();
    const queue = new Queue(name, {
      connection,
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 50,
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
      },
    });

    queue.on("error", (err) => {
      queueLogger.error({ queue: name, error: err.message }, "Queue error");
    });

    queues[name] = queue;
  }
  return queues[name]!;
}

export function getDiscoveryQueue(): Queue { return getQueue(QUEUE_NAMES.DISCOVERY); }
export function getCrawlQueue(): Queue { return getQueue(QUEUE_NAMES.CRAWL); }
export function getParseQueue(): Queue { return getQueue(QUEUE_NAMES.PARSE); }
export function getDeduplicateQueue(): Queue { return getQueue(QUEUE_NAMES.DEDUPLICATE); }
export function getPublishQueue(): Queue { return getQueue(QUEUE_NAMES.PUBLISH); }
export function getExpireQueue(): Queue { return getQueue(QUEUE_NAMES.EXPIRE); }
export function getRecheckQueue(): Queue { return getQueue(QUEUE_NAMES.RECHECK); }
export function getSourceExpansionQueue(): Queue { return getQueue(QUEUE_NAMES.SOURCE_EXPANSION); }

// Queue events for monitoring - lazy
const queueEvents: Partial<Record<QueueName, QueueEvents>> = {};

function getQueueEvents(name: QueueName): QueueEvents {
  if (!queueEvents[name]) {
    const connection = getConnection();
    const qe = new QueueEvents(name, { connection });
    qe.on("completed", ({ jobId }) => {
      queueLogger.debug({ queue: name, jobId }, "Job completed");
    });
    qe.on("failed", ({ jobId, failedReason }) => {
      queueLogger.warn({ queue: name, jobId, reason: failedReason }, "Job failed");
    });
    queueEvents[name] = qe;
  }
  return queueEvents[name]!;
}

// Job data types
export interface DiscoveryJobData {
  queryId: string;
  query: string;
  language: string;
  category: string;
  room?: string;
}

export interface CrawlJobData {
  sourceId: string;
  url: string;
  sourceType: string;
  depth?: number;
}

export interface ParseJobData {
  documentId: string;
  sourceId: string;
  url: string;
  rawText: string;
  sourceType: string;
}

export interface DeduplicateJobData {
  freerollId: string;
}

export interface PublishJobData {
  freerollIds: string[];
}

export interface ExpireJobData {
  olderThanHours?: number;
}

export interface SourceExpansionJobData {
  sourceDocumentId: string;
  discoveredUrls: string[];
}

// Helper functions to add jobs
export async function addDiscoveryJob(data: DiscoveryJobData, delayMs?: number): Promise<void> {
  await getDiscoveryQueue().add("search", data, {
    delay: delayMs,
    jobId: `discovery-${data.queryId}-${Date.now()}`,
  });
}

export async function addCrawlJob(data: CrawlJobData, delayMs?: number): Promise<void> {
  await getCrawlQueue().add("fetch", data, {
    delay: delayMs,
    jobId: `crawl-${data.sourceId}-${Date.now()}`,
  });
}

export async function addParseJob(data: ParseJobData, delayMs?: number): Promise<void> {
  await getParseQueue().add("extract", data, {
    delay: delayMs,
    jobId: `parse-${data.documentId}-${Date.now()}`,
  });
}

export async function addDeduplicateJob(data: DeduplicateJobData, delayMs?: number): Promise<void> {
  await getDeduplicateQueue().add("dedupe", data, {
    delay: delayMs,
    jobId: `dedupe-${data.freerollId}-${Date.now()}`,
  });
}

export async function addPublishJob(data: PublishJobData, delayMs?: number): Promise<void> {
  await getPublishQueue().add("publish", data, {
    delay: delayMs,
    jobId: `publish-${Date.now()}`,
  });
}

export async function addExpireJob(data: ExpireJobData = {}, delayMs?: number): Promise<void> {
  await getExpireQueue().add("expire", data, {
    delay: delayMs,
    jobId: `expire-${Date.now()}`,
    repeat: { pattern: "*/5 * * * *" }, // Every 5 minutes
  });
}

export async function addSourceExpansionJob(data: SourceExpansionJobData, delayMs?: number): Promise<void> {
  await getSourceExpansionQueue().add("expand", data, {
    delay: delayMs,
    jobId: `expand-${data.sourceDocumentId}-${Date.now()}`,
  });
}

// Get queue stats
export async function getQueueStats(): Promise<Record<string, { waiting: number; active: number; completed: number; failed: number }>> {
  const stats: Record<string, { waiting: number; active: number; completed: number; failed: number }> = {};

  for (const name of Object.values(QUEUE_NAMES)) {
    const queue = getQueue(name);
    const [waiting, active, completed, failed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getCompletedCount(),
      queue.getFailedCount(),
    ]);
    stats[name] = { waiting, active, completed, failed };
  }

  return stats;
}

// Graceful shutdown
export async function closeQueues(): Promise<void> {
  queueLogger.info("Closing queues...");
  await Promise.all(Object.values(queues).map(q => q?.close()));
  await Promise.all(Object.values(queueEvents).map(qe => qe?.close()));
  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = null;
  }
  queueLogger.info("Queues closed");
}

process.on("SIGINT", async () => {
  await closeQueues();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await closeQueues();
  process.exit(0);
});