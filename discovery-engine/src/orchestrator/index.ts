import "dotenv/config";
import { logger } from "../shared/logger.js";
import { config } from "../shared/config.js";
import { initializeDiscoveryQueries } from "../discovery/index.js";
import { startSchedulers, stopSchedulers } from "./scheduler.js";
import { closeWorkers } from "./workers.js";
import { shutdownSearch } from "../infrastructure/external/free-search-hub.provider.js";
import { closeQueues } from "./queues.js";
import { startAdminServer } from "../admin/index.js";

const mainLogger = logger.child({ component: "main" });

async function main(): Promise<void> {
  mainLogger.info("Starting FreeRoll Discovery Engine");

  try {
    // Initialize discovery queries
    await initializeDiscoveryQueries();
    mainLogger.info("Discovery queries initialized");

    // Start schedulers
    await startSchedulers();
    mainLogger.info("Schedulers started");

    // Start admin server
    await startAdminServer();
    mainLogger.info("Admin server started");

    // Keep process alive
    mainLogger.info("Discovery engine running. Press Ctrl+C to stop.");

    // Handle graceful shutdown
    const shutdown = async (signal: string) => {
      mainLogger.info({ signal }, "Shutting down...");
      await shutdownSearch();
      await stopSchedulers();
      await closeWorkers();
      await closeQueues();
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