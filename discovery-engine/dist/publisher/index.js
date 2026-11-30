"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishFreerolls = publishFreerolls;
exports.expireOldFreerolls = expireOldFreerolls;
const axios_1 = __importDefault(require("axios"));
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const supabase_js_1 = require("../db/supabase.js");
const publisherLogger = logger_js_1.logger.child({ component: "publisher" });
const apiClient = axios_1.default.create({
    baseURL: config_js_1.config.publisher.apiUrl,
    timeout: 30000,
    headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config_js_1.config.publisher.apiKey}`,
    },
});
async function publishFreerolls() {
    publisherLogger.info("Starting publication cycle");
    const freerolls = await (0, supabase_js_1.getFreerollsForPublishing)(config_js_1.config.publisher.batchSize);
    publisherLogger.info({ count: freerolls.length }, "Freerolls to publish");
    if (freerolls.length === 0) {
        publisherLogger.info("No freerolls to publish");
        return;
    }
    for (const freeroll of freerolls) {
        try {
            await publishSingleFreeroll(freeroll);
        }
        catch (error) {
            publisherLogger.error({ error, freerollId: freeroll.id }, "Failed to publish freeroll");
            await (0, supabase_js_1.logPublication)({
                freerollId: freeroll.id,
                destination: config_js_1.config.publisher.apiUrl,
                result: "failed",
                error: error instanceof Error ? error.message : "Unknown error",
            });
        }
    }
    publisherLogger.info("Publication cycle completed");
}
async function publishSingleFreeroll(freeroll) {
    // Transform to main site format
    const payload = {
        room: freeroll.room_id, // Will need room name lookup
        name: freeroll.tournament_name,
        start_at: freeroll.starts_at,
        guaranteed_usd: freeroll.prize_pool,
        password: freeroll.password,
        password_status: freeroll.password ? "available" : "none",
        password_available_at: freeroll.starts_at ? new Date(new Date(freeroll.starts_at).getTime() - 2 * 60 * 60 * 1000).toISOString() : null,
        source_name: "Auto Discovery",
        source_url: freeroll.registration_url ?? "",
    };
    try {
        // Try to get room name from rooms table
        // For now, use a placeholder - in production, join with rooms table
        const response = await apiClient.post("/api/tournaments", payload);
        if (response.status >= 200 && response.status < 300) {
            await (0, supabase_js_1.updateFreerollStatus)(freeroll.id, "published");
            await (0, supabase_js_1.logPublication)({
                freerollId: freeroll.id,
                destination: config_js_1.config.publisher.apiUrl,
                result: "success",
                error: null,
            });
            publisherLogger.info({ freerollId: freeroll.id }, "Freeroll published successfully");
        }
        else {
            throw new Error(`API returned ${response.status}`);
        }
    }
    catch (error) {
        if (axios_1.default.isAxiosError(error) && error.response?.status === 409) {
            // Conflict - already exists, update status
            await (0, supabase_js_1.updateFreerollStatus)(freeroll.id, "published");
            await (0, supabase_js_1.logPublication)({
                freerollId: freeroll.id,
                destination: config_js_1.config.publisher.apiUrl,
                result: "skipped",
                error: "Already exists",
            });
            publisherLogger.info({ freerollId: freeroll.id }, "Freeroll already exists, skipped");
        }
        else {
            throw error;
        }
    }
}
async function expireOldFreerolls(olderThanHours = 48) {
    publisherLogger.info({ olderThanHours }, "Starting expiration cycle");
    // This would be implemented with a direct database query
    // For now, return 0
    return 0;
}
//# sourceMappingURL=index.js.map