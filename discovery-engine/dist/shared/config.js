"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
require("dotenv/config");
const zod_1 = require("zod");
const ConfigSchema = zod_1.z.object({
    // Database (Supabase)
    supabase: zod_1.z.object({
        url: zod_1.z.string().url(),
        serviceRoleKey: zod_1.z.string().min(1),
    }),
    // Redis
    redis: zod_1.z.object({
        host: zod_1.z.string().default("localhost"),
        port: zod_1.z.number().int().default(6379),
        password: zod_1.z.string().optional(),
        db: zod_1.z.number().int().default(0),
    }),
    // Brave Search API
    brave: zod_1.z.object({
        apiKey: zod_1.z.string().min(1),
        baseUrl: zod_1.z.string().url().default("https://api.search.brave.com"),
        rateLimitPerSecond: zod_1.z.number().default(1),
        rateLimitPerMonth: zod_1.z.number().default(2000),
    }),
    // YouTube Data API
    youtube: zod_1.z.object({
        apiKey: zod_1.z.string().optional(),
        baseUrl: zod_1.z.string().url().default("https://www.googleapis.com/youtube/v3"),
        rateLimitPerDay: zod_1.z.number().default(10000),
    }),
    // LLM API (OpenAI or compatible)
    llm: zod_1.z.object({
        apiKey: zod_1.z.string().min(1),
        baseUrl: zod_1.z.string().url().default("https://api.openai.com/v1"),
        model: zod_1.z.string().default("gpt-4o-mini"),
        temperature: zod_1.z.number().min(0).max(2).default(0.1),
        maxTokens: zod_1.z.number().default(2000),
    }),
    // Crawler settings
    crawler: zod_1.z.object({
        userAgent: zod_1.z.string().default("FreerollDiscoveryBot/1.0 (+https://github.com/freeroll-discovery)"),
        timeoutMs: zod_1.z.number().default(30000),
        maxConcurrent: zod_1.z.number().default(5),
        maxRetries: zod_1.z.number().default(3),
        retryDelayMs: zod_1.z.number().default(1000),
        respectRobotsTxt: zod_1.z.boolean().default(true),
        maxDepth: zod_1.z.number().default(2),
        maxPagesPerDomain: zod_1.z.number().default(50),
    }),
    // Discovery settings
    discovery: zod_1.z.object({
        searchIntervalMinutes: zod_1.z.number().default(60),
        maxQueriesPerRun: zod_1.z.number().default(20),
        maxResultsPerQuery: zod_1.z.number().default(50),
        minRelevanceScore: zod_1.z.number().default(30),
        sourceExpansionEnabled: zod_1.z.boolean().default(true),
        maxNewSourcesPerRun: zod_1.z.number().default(10),
    }),
    // Monitoring intervals (minutes)
    monitoring: zod_1.z.object({
        highRelevanceInterval: zod_1.z.number().default(15),
        mediumRelevanceInterval: zod_1.z.number().default(120),
        lowRelevanceInterval: zod_1.z.number().default(720),
        expirationCheckInterval: zod_1.z.number().default(5),
        errorReprocessInterval: zod_1.z.number().default(30),
    }),
    // Publisher settings
    publisher: zod_1.z.object({
        apiUrl: zod_1.z.string().url(),
        apiKey: zod_1.z.string().min(1),
        batchSize: zod_1.z.number().default(10),
        retryAttempts: zod_1.z.number().default(3),
    }),
    // Admin API
    admin: zod_1.z.object({
        port: zod_1.z.number().default(3001),
        host: zod_1.z.string().default("0.0.0.0"),
        apiKey: zod_1.z.string().optional(),
    }),
    // Logging
    logging: zod_1.z.object({
        level: zod_1.z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
        pretty: zod_1.z.boolean().default(false),
    }),
    // Timezone
    timezone: zod_1.z.string().default("America/Sao_Paulo"),
});
function loadConfig() {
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
            apiKey: process.env.BRAVE_API_KEY,
            baseUrl: process.env.BRAVE_BASE_URL,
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
        discovery: {
            searchIntervalMinutes: process.env.DISCOVERY_SEARCH_INTERVAL_MINUTES ? parseInt(process.env.DISCOVERY_SEARCH_INTERVAL_MINUTES, 10) : undefined,
            maxQueriesPerRun: process.env.DISCOVERY_MAX_QUERIES_PER_RUN ? parseInt(process.env.DISCOVERY_MAX_QUERIES_PER_RUN, 10) : undefined,
            maxResultsPerQuery: process.env.DISCOVERY_MAX_RESULTS_PER_QUERY ? parseInt(process.env.DISCOVERY_MAX_RESULTS_PER_QUERY, 10) : undefined,
            minRelevanceScore: process.env.DISCOVERY_MIN_RELEVANCE_SCORE ? parseFloat(process.env.DISCOVERY_MIN_RELEVANCE_SCORE) : undefined,
            sourceExpansionEnabled: process.env.DISCOVERY_SOURCE_EXPANSION_ENABLED === "false" ? false : undefined,
            maxNewSourcesPerRun: process.env.DISCOVERY_MAX_NEW_SOURCES_PER_RUN ? parseInt(process.env.DISCOVERY_MAX_NEW_SOURCES_PER_RUN, 10) : undefined,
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
            level: process.env.LOG_LEVEL,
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
exports.config = loadConfig();
//# sourceMappingURL=config.js.map