import Fastify from "fastify";
import { config } from "../../shared/config";
import { logger } from "../../shared/logger";
import {
  SupabaseFreerollRepository,
  SupabaseSourceRepository,
  SupabaseDiscoveryQueryRepository,
} from "../../infrastructure/persistence";

const adminLogger = logger.child({ component: "admin" });

const fastify = Fastify({ logger: false });

fastify.register(import("@fastify/cors"), { origin: true });
fastify.register(import("@fastify/swagger"), {
  openapi: {
    info: { title: "FreeRoll Discovery Engine Admin API", version: "1.0.0" },
  },
});
fastify.register(import("@fastify/swagger-ui"), { routePrefix: "/docs" });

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

// Repositórios
const freerollRepo = new SupabaseFreerollRepository(
  config.supabase.url,
  config.supabase.serviceRoleKey,
);
const sourceRepo = new SupabaseSourceRepository(
  config.supabase.url,
  config.supabase.serviceRoleKey,
);
const queryRepo = new SupabaseDiscoveryQueryRepository(
  config.supabase.url,
  config.supabase.serviceRoleKey,
);

// Health check
fastify.get("/health", async () => ({
  status: "ok",
  timestamp: new Date().toISOString(),
}));

// Freerolls
fastify.get("/api/freerolls", async (request) => {
  const { status, limit = 50, offset = 0 } = request.query as {
    status?: string;
    limit?: number;
    offset?: number;
  };
  const freerolls = await freerollRepo.getForPublishing(limit);
  return { freerolls, total: freerolls.length };
});

// Sources
fastify.get("/api/sources", async (request) => {
  const { status, limit = 50, offset = 0 } = request.query as {
    status?: string;
    limit?: number;
    offset?: number;
  };
  const sources = await sourceRepo.getForMonitoring(limit);
  return { sources, total: sources.length };
});

// Discovery queries
fastify.get("/api/discovery/queries", async () => {
  const queries = await queryRepo.getActive(100);
  return { queries };
});

// Stats overview
fastify.get("/api/stats/overview", async () => {
  const [sources, freerolls, queries] = await Promise.all([
    sourceRepo.getForMonitoring(1000),
    freerollRepo.getForPublishing(1000),
    queryRepo.getActive(1000),
  ]);
  return {
    sources: sources.length,
    freerolls: freerolls.length,
    discoveryQueries: queries.length,
  };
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

if (require.main === module) {
  startAdminServer();
}
