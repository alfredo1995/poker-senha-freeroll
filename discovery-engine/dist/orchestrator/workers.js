"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recheckWorker = exports.sourceExpansionWorker = exports.expireWorker = exports.publishWorker = exports.deduplicateWorker = exports.parseWorker = exports.crawlWorker = exports.discoveryWorker = void 0;
exports.closeWorkers = closeWorkers;
const bullmq_1 = require("bullmq");
const queues_js_1 = require("../orchestrator/queues.js");
const logger_js_1 = require("../shared/logger.js");
const index_js_1 = require("../discovery/index.js");
const index_js_2 = require("../crawler/index.js");
const index_js_3 = require("../parser/index.js");
const index_js_4 = require("../discovery/index.js");
const index_js_5 = require("../publisher/index.js");
const workerLogger = logger_js_1.logger.child({ component: "workers" });
// Discovery Worker
exports.discoveryWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.DISCOVERY, async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing discovery job");
    await (0, index_js_1.runDiscoveryCycle)();
}, { connection: queues_js_1.connection, concurrency: 1 });
exports.discoveryWorker.on("completed", (job) => {
    workerLogger.debug({ jobId: job.id }, "Discovery job completed");
});
exports.discoveryWorker.on("failed", (job, err) => {
    workerLogger.error({ jobId: job?.id, error: err.message }, "Discovery job failed");
});
// Crawl Worker
exports.crawlWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.CRAWL, async (job) => {
    const { sourceId, url, sourceType, depth } = job.data;
    workerLogger.debug({ jobId: job.id, sourceId, url }, "Processing crawl job");
    await (0, index_js_2.crawlSource)(sourceId, url, sourceType);
}, { connection: queues_js_1.connection, concurrency: config_js_1.config.crawler.maxConcurrent });
exports.crawlWorker.on("completed", (job) => {
    workerLogger.debug({ jobId: job.id }, "Crawl job completed");
});
exports.crawlWorker.on("failed", (job, err) => {
    workerLogger.error({ jobId: job?.id, error: err.message }, "Crawl job failed");
});
// Parse Worker
exports.parseWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.PARSE, async (job) => {
    const { documentId, sourceId, url, rawText, sourceType } = job.data;
    workerLogger.debug({ jobId: job.id, documentId }, "Processing parse job");
    await (0, index_js_3.extractFreerolls)(documentId, sourceId, url, rawText, sourceType);
}, { connection: queues_js_1.connection, concurrency: 3 });
exports.parseWorker.on("completed", (job) => {
    workerLogger.debug({ jobId: job.id }, "Parse job completed");
});
exports.parseWorker.on("failed", (job, err) => {
    workerLogger.error({ jobId: job?.id, error: err.message }, "Parse job failed");
});
// Deduplicate Worker
exports.deduplicateWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.DEDUPLICATE, async (job) => {
    const { freerollId } = job.data;
    workerLogger.debug({ jobId: job.id, freerollId }, "Processing deduplicate job");
    // Deduplication is handled in upsertFreeroll via fingerprint
    // This worker can do additional cross-source deduplication if needed
}, { connection: queues_js_1.connection, concurrency: 5 });
// Publish Worker
exports.publishWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.PUBLISH, async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing publish job");
    await (0, index_js_5.publishFreerolls)();
}, { connection: queues_js_1.connection, concurrency: 1 });
exports.publishWorker.on("completed", (job) => {
    workerLogger.debug({ jobId: job.id }, "Publish job completed");
});
exports.publishWorker.on("failed", (job, err) => {
    workerLogger.error({ jobId: job?.id, error: err.message }, "Publish job failed");
});
// Expire Worker
exports.expireWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.EXPIRE, async (job) => {
    const { olderThanHours } = job.data;
    workerLogger.debug({ jobId: job.id }, "Processing expire job");
    // Implemented in publisher
}, { connection: queues_js_1.connection, concurrency: 1 });
// Source Expansion Worker
exports.sourceExpansionWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.SOURCE_EXPANSION, async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing source expansion job");
    await (0, index_js_4.runSourceExpansion)();
}, { connection: queues_js_1.connection, concurrency: 1 });
// Recheck Worker - reprocess failed sources
exports.recheckWorker = new bullmq_1.Worker(queues_js_1.QUEUE_NAMES.RECHECK, async (job) => {
    workerLogger.debug({ jobId: job.id }, "Processing recheck job");
    // Could re-add failed sources to crawl queue
}, { connection: queues_js_1.connection, concurrency: 2 });
// Graceful shutdown
async function closeWorkers() {
    workerLogger.info("Closing workers...");
    await Promise.all([
        exports.discoveryWorker.close(),
        exports.crawlWorker.close(),
        exports.parseWorker.close(),
        exports.deduplicateWorker.close(),
        exports.publishWorker.close(),
        exports.expireWorker.close(),
        exports.sourceExpansionWorker.close(),
        exports.recheckWorker.close(),
    ]);
    workerLogger.info("Workers closed");
}
const config_js_1 = require("../shared/config.js");
//# sourceMappingURL=workers.js.map