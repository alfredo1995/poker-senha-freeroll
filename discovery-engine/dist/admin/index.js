"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fastify = void 0;
exports.startAdminServer = startAdminServer;
const fastify_1 = __importDefault(require("fastify"));
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const queues_js_1 = require("../orchestrator/queues.js");
const supabase_js_1 = require("../db/supabase.js");
const adminLogger = logger_js_1.logger.child({ component: "admin" });
const fastify = (0, fastify_1.default)({
    logger: false,
});
exports.fastify = fastify;
fastify.register(import("@fastify/cors"), {
    origin: true,
});
fastify.register(import("@fastify/swagger"), {
    openapi: {
        info: {
            title: "FreeRoll Discovery Engine Admin API",
            version: "1.0.0",
        },
    },
});
fastify.register(import("@fastify/swagger-ui"), {
    routePrefix: "/docs",
});
// Auth middleware
if (config_js_1.config.admin.apiKey) {
    fastify.addHook("preHandler", async (request, reply) => {
        const authHeader = request.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return reply.code(401).send({ error: "Unauthorized" });
        }
        const token = authHeader.slice(7);
        if (token !== config_js_1.config.admin.apiKey) {
            return reply.code(403).send({ error: "Forbidden" });
        }
    });
}
// Health check
fastify.get("/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
});
// Queue stats
fastify.get("/api/queues/stats", async () => {
    const stats = await (0, queues_js_1.getQueueStats)();
    return { queues: stats };
});
// Discovery queries stats
fastify.get("/api/discovery/queries", async () => {
    const client = (0, supabase_js_1.getSupabase)();
    const { data, error } = await client
        .from("discovery_queries")
        .select("*")
        .order("next_run_at", { ascending: true })
        .limit(100);
    if (error)
        throw error;
    return { queries: data };
});
// Sources stats
fastify.get("/api/sources", async (request) => {
    const client = (0, supabase_js_1.getSupabase)();
    const { status, limit = 50, offset = 0 } = request.query;
    let query = client.from("sources").select("*", { count: "exact" });
    if (status) {
        query = query.eq("status", status);
    }
    const { data, error, count } = await query
        .order("relevance_score", { ascending: false })
        .range(offset, offset + limit - 1);
    if (error)
        throw error;
    return { sources: data, total: count };
});
// Source details
fastify.get("/api/sources/:id", async (request) => {
    const client = (0, supabase_js_1.getSupabase)();
    const { id } = request.params;
    const { data, error } = await client
        .from("sources")
        .select("*")
        .eq("id", id)
        .single();
    if (error)
        throw error;
    return { source: data };
});
// Freerolls stats
fastify.get("/api/freerolls", async (request) => {
    const client = (0, supabase_js_1.getSupabase)();
    const { status, limit = 50, offset = 0 } = request.query;
    let query = client.from("freerolls").select("*, rooms(name)", { count: "exact" });
    if (status) {
        query = query.eq("status", status);
    }
    const { data, error, count } = await query
        .order("starts_at", { ascending: true })
        .range(offset, offset + limit - 1);
    if (error)
        throw error;
    return { freerolls: data, total: count };
});
// Freeroll details
fastify.get("/api/freerolls/:id", async (request) => {
    const client = (0, supabase_js_1.getSupabase)();
    const { id } = request.params;
    const { data, error } = await client
        .from("freerolls")
        .select("*, rooms(name), tournament_passwords(*)")
        .eq("id", id)
        .single();
    if (error)
        throw error;
    return { freeroll: data };
});
// Publication logs
fastify.get("/api/publication-logs", async (request) => {
    const client = (0, supabase_js_1.getSupabase)();
    const { limit = 50, offset = 0 } = request.query;
    const { data, error, count } = await client
        .from("publication_logs")
        .select("*, freerolls(tournament_name, room_id)", { count: "exact" })
        .order("timestamp", { ascending: false })
        .range(offset, offset + limit - 1);
    if (error)
        throw error;
    return { logs: data, total: count };
});
// Discovery stats overview
fastify.get("/api/stats/overview", async () => {
    const client = (0, supabase_js_1.getSupabase)();
    const [{ count: sourcesCount }, { count: freerollsCount }, { count: queriesCount }, { count: documentsCount }, { count: passwordsCount }, { data: recentFreerolls }, { data: topSources },] = await Promise.all([
        client.from("sources").select("*", { count: "exact", head: true }).eq("status", "active"),
        client.from("freerolls").select("*", { count: "exact", head: true }).eq("status", "upcoming"),
        client.from("discovery_queries").select("*", { count: "exact", head: true }).eq("is_active", true),
        client.from("source_documents").select("*", { count: "exact", head: true }),
        client.from("tournament_passwords").select("*", { count: "exact", head: true }).eq("is_current", true),
        client.from("freerolls").select("id, tournament_name, starts_at, rooms(name)").eq("status", "upcoming").order("starts_at").limit(10),
        client.from("sources").select("id, url, domain, relevance_score, last_checked_at").eq("status", "active").order("relevance_score", { ascending: false }).limit(10),
    ]);
    return {
        sources: sourcesCount ?? 0,
        freerolls: freerollsCount ?? 0,
        discoveryQueries: queriesCount ?? 0,
        documents: documentsCount ?? 0,
        passwords: passwordsCount ?? 0,
        recentFreerolls: recentFreerolls ?? [],
        topSources: topSources ?? [],
    };
});
// Discovery queries stats by category
fastify.get("/api/stats/discovery", async () => {
    const client = (0, supabase_js_1.getSupabase)();
    const { data, error } = await client
        .from("discovery_queries")
        .select("category, language, success_rate, consecutive_failures, last_run_at, next_run_at")
        .eq("is_active", true);
    if (error)
        throw error;
    const byCategory = data?.reduce((acc, q) => {
        const cat = q.category;
        if (!acc[cat])
            acc[cat] = { count: 0, avgSuccessRate: 0, totalRuns: 0 };
        acc[cat].count++;
        acc[cat].avgSuccessRate += q.success_rate;
        acc[cat].totalRuns++;
        return acc;
    }, {}) ?? {};
    Object.values(byCategory).forEach(v => {
        v.avgSuccessRate = Math.round(v.avgSuccessRate / v.totalRuns * 100) / 100;
    });
    return { byCategory };
});
// Source performance
fastify.get("/api/stats/sources", async () => {
    const client = (0, supabase_js_1.getSupabase)();
    const { data, error } = await client
        .from("sources")
        .select("domain, source_type, relevance_score, status, last_checked_at, failure_count")
        .eq("status", "active")
        .order("relevance_score", { ascending: false })
        .limit(50);
    if (error)
        throw error;
    const byType = data?.reduce((acc, s) => {
        const type = s.source_type;
        if (!acc[type])
            acc[type] = { count: 0, avgRelevance: 0, total: 0 };
        acc[type].count++;
        acc[type].avgRelevance += s.relevance_score;
        acc[type].total++;
        return acc;
    }, {}) ?? {};
    Object.values(byType).forEach(v => {
        v.avgRelevance = Math.round(v.avgRelevance / v.total * 100) / 100;
    });
    return { sources: data ?? [], byType };
});
// Manual triggers
fastify.post("/api/admin/trigger/discovery", async () => {
    const { triggerDiscoveryNow } = await import("../orchestrator/scheduler.js");
    await triggerDiscoveryNow();
    return { triggered: true };
});
fastify.post("/api/admin/trigger/monitoring", async () => {
    const { triggerMonitoringNow } = await import("../orchestrator/scheduler.js");
    await triggerMonitoringNow();
    return { triggered: true };
});
fastify.post("/api/admin/trigger/publish", async () => {
    const { triggerPublishingNow } = await import("../orchestrator/scheduler.js");
    await triggerPublishingNow();
    return { triggered: true };
});
// Start server
async function startAdminServer() {
    try {
        await fastify.listen({ port: config_js_1.config.admin.port, host: config_js_1.config.admin.host });
        adminLogger.info({ port: config_js_1.config.admin.port }, "Admin server started");
    }
    catch (error) {
        adminLogger.error({ error }, "Failed to start admin server");
        process.exit(1);
    }
}
//# sourceMappingURL=index.js.map