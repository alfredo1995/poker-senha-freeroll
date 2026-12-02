import { Queue } from "bullmq";
import { getConnection, QUEUE_NAMES, addDiscoveryJob, addCrawlJob, addPublishJob, addExpireJob, addSourceExpansionJob, getQueue } from "./queues.js";
import { logger } from "../shared/logger.js";
import { getSourcesForMonitoring, getActiveDiscoveryQueries } from "../db/supabase.js";
import { config } from "../shared/config.js";

const schedulerLogger = logger.child({ component: "scheduler" });

// Scheduler queues - lazy to avoid Redis connection on import
const schedulerQueues: Partial<Record<string, Queue>> = {};

function getSchedulerQueue(name: string): Queue {
  if (!schedulerQueues[name]) {
    schedulerQueues[name] = getQueue(name as any);
  }
  return schedulerQueues[name]!;
}

// Discovery scheduler - runs discovery queries
export async function scheduleDiscoveryQueries(): Promise<void> {
  schedulerLogger.debug("Scheduling discovery queries");

  const queries = await getActiveDiscoveryQueries(config.discovery.maxQueriesPerRun);

  for (const query of queries) {
    await addDiscoveryJob({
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
export async function scheduleSourceMonitoring(): Promise<void> {
  schedulerLogger.debug("Scheduling source monitoring");

  const sources = await getSourcesForMonitoring(200);

  for (const source of sources) {
    await addCrawlJob({
      sourceId: source.id,
      url: source.url,
      sourceType: source.source_type,
    });
  }

  schedulerLogger.info({ scheduled: sources.length }, "Sources scheduled for monitoring");
}

// Publish scheduler
export async function schedulePublishing(): Promise<void> {
  schedulerLogger.debug("Scheduling publication");
  await addPublishJob({ freerollIds: [] }); // Will fetch from DB
}

// Expire scheduler
export async function scheduleExpiration(): Promise<void> {
  schedulerLogger.debug("Scheduling expiration");
  await addExpireJob({ olderThanHours: 48 });
}

// Source expansion scheduler
export async function scheduleSourceExpansion(): Promise<void> {
  schedulerLogger.debug("Scheduling source expansion");
  await addSourceExpansionJob({
    sourceDocumentId: "",
    discoveredUrls: [],
  });
}

// Start all schedulers with repeatable jobs
export async function startSchedulers(): Promise<void> {
  schedulerLogger.info("Starting schedulers");

  // Discovery: every N minutes
  await getSchedulerQueue(QUEUE_NAMES.DISCOVERY).add(
    "scheduled-discovery",
    {},
    {
      repeat: { pattern: `*/${config.discovery.searchIntervalMinutes} * * * *` },
      jobId: "scheduled-discovery",
    }
  );

  // Source monitoring: every 5 minutes
  await getSchedulerQueue(QUEUE_NAMES.CRAWL).add(
    "scheduled-monitoring",
    {},
    {
      repeat: { pattern: "*/5 * * * *" },
      jobId: "scheduled-monitoring",
    }
  );

  // Publishing: every 10 minutes
  await getSchedulerQueue(QUEUE_NAMES.PUBLISH).add(
    "scheduled-publish",
    {},
    {
      repeat: { pattern: "*/10 * * * *" },
      jobId: "scheduled-publish",
    }
  );

  // Expiration: every 5 minutes
  await getSchedulerQueue(QUEUE_NAMES.EXPIRE).add(
    "scheduled-expire",
    {},
    {
      repeat: { pattern: "*/5 * * * *" },
      jobId: "scheduled-expire",
    }
  );

  // Source expansion: every hour
  await getSchedulerQueue(QUEUE_NAMES.SOURCE_EXPANSION).add(
    "scheduled-expansion",
    {},
    {
      repeat: { pattern: "0 * * * *" },
      jobId: "scheduled-expansion",
    }
  );

  schedulerLogger.info("All schedulers started");
}

// Stop schedulers
export async function stopSchedulers(): Promise<void> {
  schedulerLogger.info("Stopping schedulers");
  await Promise.all(
    Object.values(schedulerQueues).map(q => q?.close())
  );
  schedulerLogger.info("Schedulers stopped");
}

// Manual trigger functions
export async function triggerDiscoveryNow(): Promise<void> {
  schedulerLogger.info("Manual discovery trigger");
  await runDiscoveryCycleOnce();
}

export async function triggerMonitoringNow(): Promise<void> {
  schedulerLogger.info("Manual monitoring trigger");
  await scheduleSourceMonitoring();
}

export async function triggerPublishingNow(): Promise<void> {
  schedulerLogger.info("Manual publishing trigger");
  await schedulePublishing();
}

// One-time run functions
async function runDiscoveryCycleOnce(): Promise<void> {
  const { runDiscoveryCycle } = await import("../discovery/index.js");
  await runDiscoveryCycle();
}