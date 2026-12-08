import Fastify from "fastify";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { getQueueStats } from "../orchestrator/queues.js";
import { getSupabase } from "../db/supabase.js";

const adminLogger = logger.child({ component: "admin" });

const fastify = Fastify({
  logger: false,
});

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
if (config.admin.apiKey) {
  fastify.addHook("preHandler", async (request, reply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
    const token = authHeader.slice(7);
    if (token !== config.admin.apiKey) {
      return reply.code(403).send({ error: "Forbidden" });
    }
  });
}

// Health check
fastify.get("/health", async () => {
  const checks: Record<string, { status: "ok" | "degraded"; latencyMs?: number; error?: string }> = {};

  // Supabase connectivity check
  const supabaseStart = Date.now();
  try {
    const client = getSupabase();
    await client.from("sources").select("id").limit(1);
    checks.supabase = { status: "ok", latencyMs: Date.now() - supabaseStart };
  } catch (error) {
    checks.supabase = {
      status: "degraded",
      latencyMs: Date.now() - supabaseStart,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const allOk = Object.values(checks).every((c) => c.status === "ok");
  return {
    status: allOk ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    checks,
  };
});

// Queue stats
fastify.get("/api/queues/stats", async () => {
  const stats = await getQueueStats();
  return { queues: stats };
});

// Discovery queries stats
fastify.get("/api/discovery/queries", async () => {
  const client = getSupabase();
  const { data, error } = await client
    .from("discovery_queries")
    .select("*")
    .order("next_run_at", { ascending: true })
    .limit(100);

  if (error) throw error;
  return { queries: data };
});

// Sources stats
fastify.get("/api/sources", async (request) => {
  const client = getSupabase();
  const { status, limit = 50, offset = 0 } = request.query as { status?: string; limit?: number; offset?: number };

  let query = client.from("sources").select("*", { count: "exact" });

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error, count } = await query
    .order("relevance_score", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return { sources: data, total: count };
});

// Source details
fastify.get("/api/sources/:id", async (request) => {
  const client = getSupabase();
  const { id } = request.params as { id: string };

  const { data, error } = await client
    .from("sources")
    .select("*")
    .eq("id", id)
    .single();

  if (error) throw error;
  return { source: data };
});

// Freerolls stats
fastify.get("/api/freerolls", async (request) => {
  const client = getSupabase();
  const { status, limit = 50, offset = 0 } = request.query as { status?: string; limit?: number; offset?: number };

  let query = client.from("freerolls").select("*, rooms(name)", { count: "exact" });

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error, count } = await query
    .order("starts_at", { ascending: true })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return { freerolls: data, total: count };
});

// Freeroll details
fastify.get("/api/freerolls/:id", async (request) => {
  const client = getSupabase();
  const { id } = request.params as { id: string };

  const { data, error } = await client
    .from("freerolls")
    .select("*, rooms(name), tournament_passwords(*)")
    .eq("id", id)
    .single();

  if (error) throw error;
  return { freeroll: data };
});

// Publication logs
fastify.get("/api/publication-logs", async (request) => {
  const client = getSupabase();
  const { limit = 50, offset = 0 } = request.query as { limit?: number; offset?: number };

  const { data, error, count } = await client
    .from("publication_logs")
    .select("*, freerolls(tournament_name, room_id)", { count: "exact" })
    .order("timestamp", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return { logs: data, total: count };
});

// Discovery stats overview
fastify.get("/api/stats/overview", async () => {
  const client = getSupabase();

  const [
    { count: sourcesCount },
    { count: freerollsCount },
    { count: queriesCount },
    { count: documentsCount },
    { count: passwordsCount },
    { data: recentFreerolls },
    { data: topSources },
  ] = await Promise.all([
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
  const client = getSupabase();

  const { data, error } = await client
    .from("discovery_queries")
    .select("category, language, success_rate, consecutive_failures, last_run_at, next_run_at")
    .eq("is_active", true);

  if (error) throw error;

  const byCategory = data?.reduce((acc, q) => {
    const cat = q.category;
    if (!acc[cat]) acc[cat] = { count: 0, avgSuccessRate: 0, totalRuns: 0 };
    acc[cat].count++;
    acc[cat].avgSuccessRate += q.success_rate;
    acc[cat].totalRuns++;
    return acc;
  }, {} as Record<string, { count: number; avgSuccessRate: number; totalRuns: number }>) ?? {};

  Object.values(byCategory).forEach(v => {
    v.avgSuccessRate = Math.round(v.avgSuccessRate / v.totalRuns * 100) / 100;
  });

  return { byCategory };
});

// Source performance
fastify.get("/api/stats/sources", async () => {
  const client = getSupabase();

  const { data, error } = await client
    .from("sources")
    .select("domain, source_type, relevance_score, status, last_checked_at, failure_count")
    .eq("status", "active")
    .order("relevance_score", { ascending: false })
    .limit(50);

  if (error) throw error;

  const byType = data?.reduce((acc, s) => {
    const type = s.source_type;
    if (!acc[type]) acc[type] = { count: 0, avgRelevance: 0, total: 0 };
    acc[type].count++;
    acc[type].avgRelevance += s.relevance_score;
    acc[type].total++;
    return acc;
  }, {} as Record<string, { count: number; avgRelevance: number; total: number }>) ?? {};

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
export async function startAdminServer(): Promise<void> {
  try {
    await fastify.listen({ port: config.admin.port, host: config.admin.host });
    adminLogger.info({ port: config.admin.port }, "Admin server started");
  } catch (error) {
    adminLogger.error({ error }, "Failed to start admin server");
    process.exit(1);
  }
}

export { fastify };