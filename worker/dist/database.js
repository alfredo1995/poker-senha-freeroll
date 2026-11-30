"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSupabase = getSupabase;
exports.upsertTournaments = upsertTournaments;
exports.getUpcomingTournaments = getUpcomingTournaments;
exports.hasAlertBeenSent = hasAlertBeenSent;
exports.recordAlertSent = recordAlertSent;
exports.cleanupOldTournaments = cleanupOldTournaments;
const supabase_js_1 = require("@supabase/supabase-js");
const config_js_1 = require("./config.js");
const logger_js_1 = require("./logger.js");
const dbLogger = logger_js_1.logger.child({ component: "database" });
let supabase = null;
function getSupabase() {
    if (!supabase) {
        supabase = (0, supabase_js_1.createClient)(config_js_1.config.supabase.url, config_js_1.config.supabase.serviceRoleKey, {
            auth: { persistSession: false },
            db: { schema: "public" },
        });
    }
    return supabase;
}
async function upsertTournaments(tournaments) {
    if (tournaments.length === 0)
        return 0;
    const client = getSupabase();
    const now = new Date().toISOString();
    const rows = tournaments.map(t => ({
        ...t,
        updated_at: now,
    }));
    const { data, error } = await client
        .from("tournaments")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: false })
        .select("id");
    if (error) {
        dbLogger.error({ error: error.message, count: tournaments.length }, "Failed to upsert tournaments");
        throw new Error(`Upsert failed: ${error.message}`);
    }
    dbLogger.debug({ count: data?.length ?? 0 }, "Upserted tournaments");
    return data?.length ?? 0;
}
async function getUpcomingTournaments(horizonMinutes, now = new Date()) {
    const client = getSupabase();
    const horizon = new Date(now.getTime() + horizonMinutes * 60 * 1000).toISOString();
    const since = new Date(now.getTime() - 2 * 60 * 1000).toISOString();
    const { data, error } = await client
        .from("tournaments")
        .select("*")
        .gte("start_at", since)
        .lte("start_at", horizon)
        .order("start_at", { ascending: true });
    if (error) {
        dbLogger.error({ error: error.message }, "Failed to fetch upcoming tournaments");
        throw new Error(`Fetch failed: ${error.message}`);
    }
    return data ?? [];
}
async function hasAlertBeenSent(tournamentId, leadMinutes) {
    const client = getSupabase();
    const { data, error } = await client
        .from("alert_deliveries")
        .select("id")
        .eq("tournament_id", tournamentId)
        .eq("lead_minutes", leadMinutes)
        .eq("status", "sent")
        .maybeSingle();
    if (error) {
        dbLogger.error({ error: error.message, tournamentId, leadMinutes }, "Failed to check alert delivery");
        return false;
    }
    return !!data;
}
async function recordAlertSent(tournamentId, leadMinutes, messageId) {
    const client = getSupabase();
    const { error } = await client.from("alert_deliveries").upsert({
        tournament_id: tournamentId,
        lead_minutes: leadMinutes,
        status: "sent",
        sent_at: new Date().toISOString(),
        telegram_message_id: messageId,
    }, { onConflict: "tournament_id,lead_minutes", ignoreDuplicates: false });
    if (error) {
        dbLogger.error({ error: error.message, tournamentId, leadMinutes }, "Failed to record alert delivery");
        throw new Error(`Record alert failed: ${error.message}`);
    }
}
async function cleanupOldTournaments(maxAgeHours = 48) {
    const client = getSupabase();
    const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000).toISOString();
    const { data, error } = await client
        .from("tournaments")
        .delete()
        .lt("start_at", cutoff)
        .select("id");
    if (error) {
        dbLogger.error({ error: error.message }, "Failed to cleanup old tournaments");
        return 0;
    }
    return data?.length ?? 0;
}
//# sourceMappingURL=database.js.map