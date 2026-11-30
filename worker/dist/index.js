"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("./config.js");
const logger_js_1 = require("./logger.js");
const database_js_1 = require("./database.js");
const index_js_1 = require("./providers/index.js");
const telegram_js_1 = require("./telegram.js");
const types_js_1 = require("./types.js");
const workerLogger = logger_js_1.logger.child({ component: "worker" });
function getRoomConfig(room) {
    const roomKey = room.toUpperCase();
    const defaultConfig = {
        enabled: true,
        pollingIntervalSeconds: config_js_1.config.defaultPollingInterval,
        feedUrl: null,
        minGuaranteedUsd: config_js_1.config.defaultMinGuaranteedUsd,
        collectionMode: types_js_1.CollectionMode.HttpFeed,
        mcpWindowTitlePattern: null,
    };
    const override = config_js_1.config.rooms[roomKey];
    if (!override)
        return defaultConfig;
    return {
        enabled: override.enabled,
        pollingIntervalSeconds: override.pollingIntervalSeconds,
        feedUrl: override.feedUrl ?? null,
        minGuaranteedUsd: override.minGuaranteedUsd,
        collectionMode: override.collectionMode === "McpDesktop" ? types_js_1.CollectionMode.McpDesktop : types_js_1.CollectionMode.HttpFeed,
        mcpWindowTitlePattern: override.mcpWindowTitlePattern ?? null,
    };
}
async function runCycle(providers, abortSignal) {
    const now = Date.now();
    const maxLead = Math.max(...config_js_1.config.alertLeadMinutes);
    const horizonMinutes = maxLead + 5;
    // Poll each provider
    for (const state of providers) {
        if (!state.roomConfig.enabled)
            continue;
        const intervalMs = Math.max(config_js_1.config.minPollingInterval * 1000, state.roomConfig.pollingIntervalSeconds * 1000);
        if (now - state.lastPoll < intervalMs)
            continue;
        state.lastPoll = now;
        try {
            const tournaments = await state.provider.fetchUpcomingFreerolls(state.roomConfig, abortSignal);
            if (tournaments.length > 0) {
                const dbTournaments = tournaments.map(t => ({
                    id: t.id,
                    room: t.room,
                    name: t.name,
                    start_at: t.startUtc.toISOString(),
                    guaranteed_usd: t.guaranteedUsd,
                    password: t.passwordProtected ? "protected" : null,
                    password_status: t.passwordProtected ? "pending" : "none",
                    password_available_at: null,
                    source_name: state.provider.room,
                    source_url: state.roomConfig.feedUrl ?? "mcp-desktop",
                }));
                await (0, database_js_1.upsertTournaments)(dbTournaments);
                workerLogger.debug({ room: state.provider.room, count: tournaments.length }, "Discovered tournaments");
            }
        }
        catch (error) {
            if (abortSignal.aborted)
                throw error;
            workerLogger.error({ room: state.provider.room, error }, "Error polling provider");
        }
    }
    // Dispatch alerts
    try {
        const upcoming = await (0, database_js_1.getUpcomingTournaments)(horizonMinutes);
        for (const tournament of upcoming) {
            const roomKey = tournament.room.toUpperCase();
            const roomCfg = config_js_1.config.rooms[roomKey];
            const minGtd = roomCfg?.minGuaranteedUsd ?? config_js_1.config.defaultMinGuaranteedUsd;
            if (tournament.guaranteed_usd !== null && tournament.guaranteed_usd < minGtd)
                continue;
            if (tournament.password_status === "pending" && !config_js_1.config.includePasswordProtected)
                continue;
            const minutesUntilStart = (new Date(tournament.start_at).getTime() - Date.now()) / 60000;
            for (const lead of config_js_1.config.alertLeadMinutes.sort((a, b) => b - a)) {
                if (minutesUntilStart > lead || minutesUntilStart < -1)
                    continue;
                const alreadySent = await (0, database_js_1.hasAlertBeenSent)(tournament.id, lead);
                if (alreadySent)
                    continue;
                const ft = {
                    id: tournament.id,
                    room: tournament.room,
                    name: tournament.name,
                    startUtc: new Date(tournament.start_at),
                    guaranteedUsd: tournament.guaranteed_usd ?? 0,
                    passwordProtected: tournament.password_status === "pending",
                    passwordHint: tournament.password,
                    lobbyUrl: tournament.source_url,
                    sourceMode: tournament.source_url === "mcp-desktop" ? types_js_1.CollectionMode.McpDesktop : types_js_1.CollectionMode.HttpFeed,
                    lateRegMinutes: 30,
                };
                try {
                    const messageId = await (0, telegram_js_1.sendFreerollAlert)(ft, lead, abortSignal);
                    await (0, database_js_1.recordAlertSent)(tournament.id, lead, messageId);
                    workerLogger.info({ tournamentId: tournament.id, room: tournament.room, lead, messageId }, "Alert dispatched");
                }
                catch (error) {
                    workerLogger.error({ tournamentId: tournament.id, lead, error }, "Failed to dispatch alert");
                }
            }
        }
    }
    catch (error) {
        workerLogger.error({ error }, "Error dispatching alerts");
    }
    // Cleanup old tournaments (run occasionally)
    if (Math.random() < 0.01) {
        const cleaned = await (0, database_js_1.cleanupOldTournaments)(48);
        if (cleaned > 0) {
            workerLogger.info({ count: cleaned }, "Cleaned up old tournaments");
        }
    }
}
async function main() {
    workerLogger.info("Starting Freeroll Monitor Worker (Node.js)");
    const providers = (0, index_js_1.createAllProviders)().map(p => ({
        provider: p,
        roomConfig: getRoomConfig(p.room),
        lastPoll: 0,
    }));
    workerLogger.info({ count: providers.length, rooms: providers.map(p => p.provider.room) }, "Providers initialized");
    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    process.on("SIGINT", () => {
        workerLogger.info("Received SIGINT, shutting down...");
        abortController.abort();
    });
    process.on("SIGTERM", () => {
        workerLogger.info("Received SIGTERM, shutting down...");
        abortController.abort();
    });
    // Initial run
    await runCycle(providers, abortSignal);
    // Periodic timer (30 seconds base interval)
    const baseIntervalMs = 30 * 1000;
    const timer = setInterval(async () => {
        if (abortSignal.aborted) {
            clearInterval(timer);
            return;
        }
        try {
            await runCycle(providers, abortSignal);
        }
        catch (error) {
            if (!abortSignal.aborted) {
                workerLogger.error({ error }, "Cycle error");
            }
        }
    }, baseIntervalMs);
    // Keep process alive
    await new Promise(resolve => {
        abortSignal.addEventListener("abort", () => {
            clearInterval(timer);
            resolve();
        });
    });
    workerLogger.info("Worker stopped");
}
main().catch(error => {
    logger_js_1.logger.fatal({ error }, "Worker fatal error");
    process.exit(1);
});
//# sourceMappingURL=index.js.map