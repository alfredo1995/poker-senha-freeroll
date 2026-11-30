"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sourceExpansionQueue = exports.recheckQueue = exports.expireQueue = exports.publishQueue = exports.deduplicateQueue = exports.parseQueue = exports.crawlQueue = exports.discoveryQueue = exports.QUEUE_NAMES = exports.connection = void 0;
exports.addDiscoveryJob = addDiscoveryJob;
exports.addCrawlJob = addCrawlJob;
exports.addParseJob = addParseJob;
exports.addDeduplicateJob = addDeduplicateJob;
exports.addPublishJob = addPublishJob;
exports.addExpireJob = addExpireJob;
exports.addSourceExpansionJob = addSourceExpansionJob;
exports.getQueueStats = getQueueStats;
exports.closeQueues = closeQueues;
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const queueLogger = logger_js_1.logger.child({ component: "queues" });
const redisConnection = new ioredis_1.default({
    host: config_js_1.config.redis.host,
    port: config_js_1.config.redis.port,
    password: config_js_1.config.redis.password,
    db: config_js_1.config.redis.db,
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 100, 3000),
    enableReadyCheck: true,
    lazyConnect: true,
});
redisConnection.on("error", (err) => {
    queueLogger.error({ error: err.message }, "Redis connection error");
});
redisConnection.on("connect", () => {
    queueLogger.info("Redis connected");
});
exports.connection = redisConnection;
// Queue names
exports.QUEUE_NAMES = {
    DISCOVERY: "discovery",
    CRAWL: "crawl",
    PARSE: "parse",
    DEDUPLICATE: "deduplicate",
    PUBLISH: "publish",
    EXPIRE: "expire",
    RECHECK: "recheck",
    SOURCE_EXPANSION: "source_expansion",
};
// Create queues
const queues = {};
function createQueue(name) {
    const queue = new bullmq_1.Queue(name, {
        connection: exports.connection,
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
    return queue;
}
for (const name of Object.values(exports.QUEUE_NAMES)) {
    queues[name] = createQueue(name);
}
exports.discoveryQueue = queues.discovery;
exports.crawlQueue = queues.crawl;
exports.parseQueue = queues.parse;
exports.deduplicateQueue = queues.deduplicate;
exports.publishQueue = queues.publish;
exports.expireQueue = queues.expire;
exports.recheckQueue = queues.recheck;
exports.sourceExpansionQueue = queues.source_expansion;
// Queue events for monitoring
const queueEvents = {};
for (const name of Object.values(exports.QUEUE_NAMES)) {
    const qe = new bullmq_1.QueueEvents(name, { connection: exports.connection });
    qe.on("completed", ({ jobId }) => {
        queueLogger.debug({ queue: name, jobId }, "Job completed");
    });
    qe.on("failed", ({ jobId, failedReason }) => {
        queueLogger.warn({ queue: name, jobId, reason: failedReason }, "Job failed");
    });
    queueEvents[name] = qe;
}
// Helper functions to add jobs
async function addDiscoveryJob(data, delayMs) {
    await exports.discoveryQueue.add("search", data, {
        delay: delayMs,
        jobId: `discovery:${data.queryId}:${Date.now()}`,
    });
}
async function addCrawlJob(data, delayMs) {
    await exports.crawlQueue.add("fetch", data, {
        delay: delayMs,
        jobId: `crawl:${data.sourceId}:${Date.now()}`,
    });
}
async function addParseJob(data, delayMs) {
    await exports.parseQueue.add("extract", data, {
        delay: delayMs,
        jobId: `parse:${data.documentId}:${Date.now()}`,
    });
}
async function addDeduplicateJob(data, delayMs) {
    await exports.deduplicateQueue.add("dedupe", data, {
        delay: delayMs,
        jobId: `dedupe:${data.freerollId}:${Date.now()}`,
    });
}
async function addPublishJob(data, delayMs) {
    await exports.publishQueue.add("publish", data, {
        delay: delayMs,
        jobId: `publish:${Date.now()}`,
    });
}
async function addExpireJob(data = {}, delayMs) {
    await exports.expireQueue.add("expire", data, {
        delay: delayMs,
        jobId: `expire:${Date.now()}`,
        repeat: { pattern: "*/5 * * * *" }, // Every 5 minutes
    });
}
async function addSourceExpansionJob(data, delayMs) {
    await exports.sourceExpansionQueue.add("expand", data, {
        delay: delayMs,
        jobId: `expand:${data.sourceDocumentId}:${Date.now()}`,
    });
}
// Get queue stats
async function getQueueStats() {
    const stats = {};
    for (const [name, queue] of Object.entries(queues)) {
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
async function closeQueues() {
    queueLogger.info("Closing queues...");
    await Promise.all(Object.values(queues).map(q => q.close()));
    await Promise.all(Object.values(queueEvents).map(qe => qe.close()));
    await exports.connection.quit();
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
//# sourceMappingURL=queues.js.map