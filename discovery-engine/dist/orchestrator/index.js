"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const logger_js_1 = require("../shared/logger.js");
const index_js_1 = require("../discovery/index.js");
const scheduler_js_1 = require("./scheduler.js");
const workers_js_1 = require("./workers.js");
const queues_js_1 = require("./queues.js");
const mainLogger = logger_js_1.logger.child({ component: "main" });
async function main() {
    mainLogger.info("Starting FreeRoll Discovery Engine");
    try {
        // Initialize discovery queries
        await (0, index_js_1.initializeDiscoveryQueries)();
        mainLogger.info("Discovery queries initialized");
        // Start schedulers
        await (0, scheduler_js_1.startSchedulers)();
        mainLogger.info("Schedulers started");
        // Keep process alive
        mainLogger.info("Discovery engine running. Press Ctrl+C to stop.");
        // Handle graceful shutdown
        const shutdown = async (signal) => {
            mainLogger.info({ signal }, "Shutting down...");
            await (0, scheduler_js_1.stopSchedulers)();
            await (0, workers_js_1.closeWorkers)();
            await (0, queues_js_1.closeQueues)();
            mainLogger.info("Shutdown complete");
            process.exit(0);
        };
        process.on("SIGINT", () => shutdown("SIGINT"));
        process.on("SIGTERM", () => shutdown("SIGTERM"));
    }
    catch (error) {
        mainLogger.fatal({ error }, "Failed to start discovery engine");
        process.exit(1);
    }
}
main();
//# sourceMappingURL=index.js.map