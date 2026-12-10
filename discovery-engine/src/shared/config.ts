import "dotenv/config";
import { z } from "zod";

const ConfigSchema = z.object({
  // Database (Supabase)
  supabase: z.object({
    url: z.string().url(),
    serviceRoleKey: z.string().min(1),
  }),

  // Redis
  redis: z.object({
    host: z.string().default("localhost"),
    port: z.number().int().default(6379),
    password: z.string().optional(),
    db: z.number().int().default(0),
  }),

  // Brave Search API (optional — only needed for the legacy provider or as
  // fallback; the FREE SEARCH HUB works without it via free providers)
  brave: z.object({
    apiKey: z.string().optional(),
    baseUrl: z.string().url().default("https://api.search.brave.com"),
    rateLimitPerSecond: z.number().default(1),
    rateLimitPerMonth: z.number().default(2000),
  }),

  // YouTube Data API
  youtube: z.object({
    apiKey: z.string().optional(),
    baseUrl: z.string().url().default("https://www.googleapis.com/youtube/v3"),
    rateLimitPerDay: z.number().default(10000),
  }),

  // LLM API (OpenAI or compatible)
  llm: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().default("https://api.openai.com/v1"),
    model: z.string().default("gpt-4o-mini"),
    temperature: z.number().min(0).max(2).default(0.1),
    maxTokens: z.number().default(2000),
  }),

  // Crawler settings
  crawler: z.object({
    userAgent: z.string().default("FreerollDiscoveryBot/1.0 (+https://github.com/freeroll-discovery)"),
    timeoutMs: z.number().default(30000),
    maxConcurrent: z.number().default(5),
    maxRetries: z.number().default(3),
    retryDelayMs: z.number().default(1000),
    respectRobotsTxt: z.boolean().default(true),
    maxDepth: z.number().default(2),
    maxPagesPerDomain: z.number().default(50),
  }),

  // Search provider selection
  // "hub"   → FREE SEARCH HUB (DuckDuckGo/Jina/Brave fallback, free-first)
  // "brave" → legacy Brave Search API only (requires BRAVE_API_KEY)
  search: z.object({
    provider: z.enum(["hub", "brave"]).default("hub"),
    fallbackToBrave: z.boolean().default(true),
    hubDatabaseUrl: z.string().optional(),
  }),

  // Discovery settings
  discovery: z.object({
    searchIntervalMinutes: z.number().default(60),
    maxQueriesPerRun: z.number().default(20),
    maxResultsPerQuery: z.number().default(50),
    minRelevanceScore: z.number().default(30),
    sourceExpansionEnabled: z.boolean().default(true),
    maxNewSourcesPerRun: z.number().default(10),
    monitoredSourcesPerRun: z.number().int().positive().default(5),
  }),

  // Monitoring intervals (minutes)
  monitoring: z.object({
    highRelevanceInterval: z.number().default(15),
    mediumRelevanceInterval: z.number().default(120),
    lowRelevanceInterval: z.number().default(720),
    expirationCheckInterval: z.number().default(5),
    errorReprocessInterval: z.number().default(30),
  }),

  // Publisher settings
  publisher: z.object({
    apiUrl: z.string().url(),
    apiKey: z.string().min(1),
    batchSize: z.number().default(10),
    retryAttempts: z.number().default(3),
  }),

  // Admin API
  admin: z.object({
    port: z.number().default(3001),
    host: z.string().default("0.0.0.0"),
    apiKey: z.string().optional(),
  }),

  // Logging
  logging: z.object({
    level: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
    pretty: z.boolean().default(false),
  }),

  // Timezone
  timezone: z.string().default("America/Sao_Paulo"),
});

type Config = z.infer<typeof ConfigSchema>;

function loadConfig(): Config {
  const result = ConfigSchema.safeParse({
    supabase: {
      url: process.env.SUPABASE_URL,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    },
    redis: {
      host: process.env.REDIS_HOST,
      port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : undefined,
      password: process.env.REDIS_PASSWORD,
      db: process.env.REDIS_DB ? parseInt(process.env.REDIS_DB, 10) : undefined,
    },
    brave: {
      // Empty strings (e.g. unset GitHub secrets expand to "") must behave as
      // unset, otherwise zod rejects "" for url/enum fields below.
      apiKey: process.env.BRAVE_API_KEY || undefined,
      baseUrl: process.env.BRAVE_BASE_URL || undefined,
      rateLimitPerSecond: process.env.BRAVE_RATE_LIMIT_PER_SECOND ? parseInt(process.env.BRAVE_RATE_LIMIT_PER_SECOND, 10) : undefined,
      rateLimitPerMonth: process.env.BRAVE_RATE_LIMIT_PER_MONTH ? parseInt(process.env.BRAVE_RATE_LIMIT_PER_MONTH, 10) : undefined,
    },
    youtube: {
      apiKey: process.env.YOUTUBE_API_KEY,
      baseUrl: process.env.YOUTUBE_BASE_URL,
      rateLimitPerDay: process.env.YOUTUBE_RATE_LIMIT_PER_DAY ? parseInt(process.env.YOUTUBE_RATE_LIMIT_PER_DAY, 10) : undefined,
    },
    llm: {
      apiKey: process.env.LLM_API_KEY,
      baseUrl: process.env.LLM_BASE_URL,
      model: process.env.LLM_MODEL,
      temperature: process.env.LLM_TEMPERATURE ? parseFloat(process.env.LLM_TEMPERATURE) : undefined,
      maxTokens: process.env.LLM_MAX_TOKENS ? parseInt(process.env.LLM_MAX_TOKENS, 10) : undefined,
    },
    crawler: {
      userAgent: process.env.CRAWLER_USER_AGENT,
      timeoutMs: process.env.CRAWLER_TIMEOUT_MS ? parseInt(process.env.CRAWLER_TIMEOUT_MS, 10) : undefined,
      maxConcurrent: process.env.CRAWLER_MAX_CONCURRENT ? parseInt(process.env.CRAWLER_MAX_CONCURRENT, 10) : undefined,
      maxRetries: process.env.CRAWLER_MAX_RETRIES ? parseInt(process.env.CRAWLER_MAX_RETRIES, 10) : undefined,
      retryDelayMs: process.env.CRAWLER_RETRY_DELAY_MS ? parseInt(process.env.CRAWLER_RETRY_DELAY_MS, 10) : undefined,
      respectRobotsTxt: process.env.CRAWLER_RESPECT_ROBOTS_TXT === "false" ? false : undefined,
      maxDepth: process.env.CRAWLER_MAX_DEPTH ? parseInt(process.env.CRAWLER_MAX_DEPTH, 10) : undefined,
      maxPagesPerDomain: process.env.CRAWLER_MAX_PAGES_PER_DOMAIN ? parseInt(process.env.CRAWLER_MAX_PAGES_PER_DOMAIN, 10) : undefined,
    },
    search: {
      provider: (process.env.SEARCH_PROVIDER || undefined) as Config["search"]["provider"] | undefined,
      fallbackToBrave: process.env.SEARCH_FALLBACK_TO_BRAVE === "false" ? false : undefined,
      hubDatabaseUrl: process.env.SEARCH_HUB_DATABASE_URL || undefined,
    },
    discovery: {
      searchIntervalMinutes: process.env.DISCOVERY_SEARCH_INTERVAL_MINUTES ? parseInt(process.env.DISCOVERY_SEARCH_INTERVAL_MINUTES, 10) : undefined,
      maxQueriesPerRun: process.env.DISCOVERY_MAX_QUERIES_PER_RUN ? parseInt(process.env.DISCOVERY_MAX_QUERIES_PER_RUN, 10) : undefined,
      maxResultsPerQuery: process.env.DISCOVERY_MAX_RESULTS_PER_QUERY ? parseInt(process.env.DISCOVERY_MAX_RESULTS_PER_QUERY, 10) : undefined,
      minRelevanceScore: process.env.DISCOVERY_MIN_RELEVANCE_SCORE ? parseFloat(process.env.DISCOVERY_MIN_RELEVANCE_SCORE) : undefined,
      sourceExpansionEnabled: process.env.DISCOVERY_SOURCE_EXPANSION_ENABLED === "false" ? false : undefined,
      maxNewSourcesPerRun: process.env.DISCOVERY_MAX_NEW_SOURCES_PER_RUN ? parseInt(process.env.DISCOVERY_MAX_NEW_SOURCES_PER_RUN, 10) : undefined,
      monitoredSourcesPerRun: process.env.MONITORED_SOURCES_PER_RUN ? parseInt(process.env.MONITORED_SOURCES_PER_RUN, 10) : undefined,
    },
    monitoring: {
      highRelevanceInterval: process.env.MONITORING_HIGH_RELEVANCE_INTERVAL ? parseInt(process.env.MONITORING_HIGH_RELEVANCE_INTERVAL, 10) : undefined,
      mediumRelevanceInterval: process.env.MONITORING_MEDIUM_RELEVANCE_INTERVAL ? parseInt(process.env.MONITORING_MEDIUM_RELEVANCE_INTERVAL, 10) : undefined,
      lowRelevanceInterval: process.env.MONITORING_LOW_RELEVANCE_INTERVAL ? parseInt(process.env.MONITORING_LOW_RELEVANCE_INTERVAL, 10) : undefined,
      expirationCheckInterval: process.env.MONITORING_EXPIRATION_CHECK_INTERVAL ? parseInt(process.env.MONITORING_EXPIRATION_CHECK_INTERVAL, 10) : undefined,
      errorReprocessInterval: process.env.MONITORING_ERROR_REPROCESS_INTERVAL ? parseInt(process.env.MONITORING_ERROR_REPROCESS_INTERVAL, 10) : undefined,
    },
    publisher: {
      apiUrl: process.env.PUBLISHER_API_URL,
      apiKey: process.env.PUBLISHER_API_KEY,
      batchSize: process.env.PUBLISHER_BATCH_SIZE ? parseInt(process.env.PUBLISHER_BATCH_SIZE, 10) : undefined,
      retryAttempts: process.env.PUBLISHER_RETRY_ATTEMPTS ? parseInt(process.env.PUBLISHER_RETRY_ATTEMPTS, 10) : undefined,
    },
    admin: {
      port: process.env.ADMIN_PORT ? parseInt(process.env.ADMIN_PORT, 10) : undefined,
      host: process.env.ADMIN_HOST,
      apiKey: process.env.ADMIN_API_KEY,
    },
    logging: {
      level: process.env.LOG_LEVEL as Config["logging"]["level"],
      pretty: process.env.LOG_PRETTY === "true",
    },
    timezone: process.env.TIMEZONE,
  });

  if (!result.success) {
    console.error("Configuration validation failed:");
    console.error(JSON.stringify(result.error.flatten().fieldErrors, null, 2));
    process.exit(1);
  }

  return result.data;
}

export const config = loadConfig();
export type { Config };
