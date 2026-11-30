"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scheduleDiscoveryQueries = scheduleDiscoveryQueries;
exports.scheduleSourceMonitoring = scheduleSourceMonitoring;
exports.schedulePublishing = schedulePublishing;
exports.scheduleExpiration = scheduleExpiration;
exports.scheduleSourceExpansion = scheduleSourceExpansion;
exports.startSchedulers = startSchedulers;
exports.stopSchedulers = stopSchedulers;
exports.triggerDiscoveryNow = triggerDiscoveryNow;
exports.triggerMonitoringNow = triggerMonitoringNow;
exports.triggerPublishingNow = triggerPublishingNow;
const bullmq_1 = require("bullmq");
const queues_js_1 = require("./queues.js");
const logger_js_1 = require("../shared/logger.js");
const supabase_js_1 = require("../db/supabase.js");
const config_js_1 = require("../shared/config.js");
const schedulerLogger = logger_js_1.logger.child({ component: "scheduler" });
// Scheduler queues
const schedulerQueues = {};
// Initialize scheduler queues
for (const name of Object.values(queues_js_1.QUEUE_NAMES)) {
    schedulerQueues[name] = new bullmq_1.Queue(name, { connection: queues_js_1.connection });
}
// Discovery scheduler - runs discovery queries
async function scheduleDiscoveryQueries() {
    schedulerLogger.debug("Scheduling discovery queries");
    const queries = await (0, supabase_js_1.getActiveDiscoveryQueries)(config_js_1.config.discovery.maxQueriesPerRun);
    for (const query of queries) {
        await (0, queues_js_1.addDiscoveryJob)({
            queryId: query.id,
            query: query.query,
            language: query.language,
            category: query.category,
            room: query.room ?? undefined,
        });
    }
    schedulerLogger.info({ scheduled: queries.length }, "Discovery queries scheduled");
}
// Crawl scheduler - schedules source monitoring
async function scheduleSourceMonitoring() {
    schedulerLogger.debug("Scheduling source monitoring");
    const sources = await (0, supabase_js_1.getSourcesForMonitoring)(200);
    for (const source of sources) {
        await (0, queues_js_1.addCrawlJob)({
            sourceId: source.id,
            url: source.url,
            sourceType: source.source_type,
        });
    }
    schedulerLogger.info({ scheduled: sources.length }, "Sources scheduled for monitoring");
}
// Publish scheduler
async function schedulePublishing() {
    schedulerLogger.debug("Scheduling publication");
    await (0, queues_js_1.addPublishJob)({ freerollIds: [] }); // Will fetch from DB
}
// Expire scheduler
async function scheduleExpiration() {
    schedulerLogger.debug("Scheduling expiration");
    await (0, queues_js_1.addExpireJob)({ olderThanHours: 48 });
}
// Source expansion scheduler
async function scheduleSourceExpansion() {
    schedulerLogger.debug("Scheduling source expansion");
    await (0, queues_js_1.addSourceExpansionJob)({
        sourceDocumentId: "",
        discoveredUrls: [],
    });
}
// Start all schedulers with repeatable jobs
async function startSchedulers() {
    schedulerLogger.info("Starting schedulers");
    // Discovery: every N minutes
    await schedulerQueues[queues_js_1.QUEUE_NAMES.DISCOVERY].add("scheduled-discovery", {}, {
        repeat: { pattern: `*/${config_js_1.config.discovery.searchIntervalMinutes} * * * *` },
        jobId: "scheduled-discovery",
    });
    // Source monitoring: every 5 minutes
    await schedulerQueues[queues_js_1.QUEUE_NAMES.CRAWL].add("scheduled-monitoring", {}, {
        repeat: { pattern: "*/5 * * * *" },
        jobId: "scheduled-monitoring",
    });
    // Publishing: every 10 minutes
    await schedulerQueues[queues_js_1.QUEUE_NAMES.PUBLISH].add("scheduled-publish", {}, {
        repeat: { pattern: "*/10 * * * *" },
        jobId: "scheduled-publish",
    });
    // Expiration: every 5 minutes
    await schedulerQueues[queues_js_1.QUEUE_NAMES.EXPIRE].add("scheduled-expire", {}, {
        repeat: { pattern: "*/5 * * * *" },
        jobId: "scheduled-expire",
    });
    // Source expansion: every hour
    await schedulerQueues[queues_js_1.QUEUE_NAMES.SOURCE_EXPANSION].add("scheduled-expansion", {}, {
        repeat: { pattern: "0 * * * *" },
        jobId: "scheduled-expansion",
    });
    schedulerLogger.info("All schedulers started");
}
// Stop schedulers
async function stopSchedulers() {
    schedulerLogger.info("Stopping schedulers");
    await Promise.all(Object.values(schedulerQueues).map(q => q.close()));
    schedulerLogger.info("Schedulers stopped");
}
// Manual trigger functions
async function triggerDiscoveryNow() {
    schedulerLogger.info("Manual discovery trigger");
    await runDiscoveryCycleOnce();
}
async function triggerMonitoringNow() {
    schedulerLogger.info("Manual monitoring trigger");
    await scheduleSourceMonitoring();
}
async function triggerPublishingNow() {
    schedulerLogger.info("Manual publishing trigger");
    await schedulePublishing();
}
// One-time run functions
async function runDiscoveryCycleOnce() {
    const { runDiscoveryCycle } = await import("../discovery/index.js");
    await runDiscoveryCycle();
}
//# sourceMappingURL=scheduler.js.map