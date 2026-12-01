import { Queue, Worker, QueueEvents } from "bullmq";
import Redis from "ioredis";
import { config } from "../../shared/config";
import { logger } from "../../shared/logger";

const queueLogger = logger.child({ component: "bullmq" });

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

const redisConnection = new Redis({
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

const queues: Record<QueueName, Queue> = {} as Record<QueueName, Queue>;

function createQueue(name: QueueName): Queue {
  const queue = new Queue(name, {
    connection: redisConnection,
    defaultJobOptions: {
      removeOnComplete: 100,
      removeOnFail: 50,
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
    },
  });

  queue.on("error", (err) => {
    queueLogger.error({ queue: name, error: err.message }, "Queue error");
  });

  return queue;
}

for (const name of Object.values(QUEUE_NAMES)) {
  queues[name] = createQueue(name);
}

export const connection = redisConnection;
export const discoveryQueue = queues.discovery;
export const crawlQueue = queues.crawl;
export const parseQueue = queues.parse;
export const deduplicateQueue = queues.deduplicate;
export const publishQueue = queues.publish;
export const expireQueue = queues.expire;
export const recheckQueue = queues.recheck;
export const sourceExpansionQueue = queues.source_expansion;

const queueEvents: Record<QueueName, QueueEvents> = {} as Record<QueueName, QueueEvents>;

for (const name of Object.values(QUEUE_NAMES)) {
  const qe = new QueueEvents(name, { connection: redisConnection });
  qe.on("completed", ({ jobId }) => {
    queueLogger.debug({ queue: name, jobId }, "Job completed");
  });
  qe.on("failed", ({ jobId, failedReason }) => {
    queueLogger.warn({ queue: name, jobId, reason: failedReason }, "Job failed");
  });
  queueEvents[name] = qe;
}

export interface CrawlJobData {
  sourceId: string;
  url: string;
  sourceType: string;
  depth?: number;
}

export async function addCrawlJob(data: CrawlJobData, delayMs?: number): Promise<void> {
  // Validação: URL não pode ser undefined (bug fix: repeatable jobs com URL undefined)
  if (!data.url || typeof data.url !== "string") {
    throw new Error(`Crawl job requires a valid URL. Received: ${data.url}`);
  }

  await crawlQueue.add("fetch", data, {
    delay: delayMs,
    jobId: `crawl:${data.sourceId}:${Date.now()}`,
  });
}

export async function closeQueues(): Promise<void> {
  queueLogger.info("Closing queues...");
  await Promise.all(Object.values(queues).map((q) => q.close()));
  await Promise.all(Object.values(queueEvents).map((qe) => qe.close()));
  await redisConnection.quit();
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
