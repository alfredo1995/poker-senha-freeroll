import "dotenv/config";
import { z } from "zod";
declare const ConfigSchema: z.ZodObject<{
    supabase: z.ZodObject<{
        url: z.ZodString;
        serviceRoleKey: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        url: string;
        serviceRoleKey: string;
    }, {
        url: string;
        serviceRoleKey: string;
    }>;
    redis: z.ZodObject<{
        host: z.ZodDefault<z.ZodString>;
        port: z.ZodDefault<z.ZodNumber>;
        password: z.ZodOptional<z.ZodString>;
        db: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        host: string;
        port: number;
        db: number;
        password?: string | undefined;
    }, {
        host?: string | undefined;
        port?: number | undefined;
        password?: string | undefined;
        db?: number | undefined;
    }>;
    brave: z.ZodObject<{
        apiKey: z.ZodString;
        baseUrl: z.ZodDefault<z.ZodString>;
        rateLimitPerSecond: z.ZodDefault<z.ZodNumber>;
        rateLimitPerMonth: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        apiKey: string;
        baseUrl: string;
        rateLimitPerSecond: number;
        rateLimitPerMonth: number;
    }, {
        apiKey: string;
        baseUrl?: string | undefined;
        rateLimitPerSecond?: number | undefined;
        rateLimitPerMonth?: number | undefined;
    }>;
    youtube: z.ZodObject<{
        apiKey: z.ZodOptional<z.ZodString>;
        baseUrl: z.ZodDefault<z.ZodString>;
        rateLimitPerDay: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        baseUrl: string;
        rateLimitPerDay: number;
        apiKey?: string | undefined;
    }, {
        apiKey?: string | undefined;
        baseUrl?: string | undefined;
        rateLimitPerDay?: number | undefined;
    }>;
    llm: z.ZodObject<{
        apiKey: z.ZodString;
        baseUrl: z.ZodDefault<z.ZodString>;
        model: z.ZodDefault<z.ZodString>;
        temperature: z.ZodDefault<z.ZodNumber>;
        maxTokens: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        apiKey: string;
        baseUrl: string;
        model: string;
        temperature: number;
        maxTokens: number;
    }, {
        apiKey: string;
        baseUrl?: string | undefined;
        model?: string | undefined;
        temperature?: number | undefined;
        maxTokens?: number | undefined;
    }>;
    crawler: z.ZodObject<{
        userAgent: z.ZodDefault<z.ZodString>;
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        maxConcurrent: z.ZodDefault<z.ZodNumber>;
        maxRetries: z.ZodDefault<z.ZodNumber>;
        retryDelayMs: z.ZodDefault<z.ZodNumber>;
        respectRobotsTxt: z.ZodDefault<z.ZodBoolean>;
        maxDepth: z.ZodDefault<z.ZodNumber>;
        maxPagesPerDomain: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        userAgent: string;
        timeoutMs: number;
        maxConcurrent: number;
        maxRetries: number;
        retryDelayMs: number;
        respectRobotsTxt: boolean;
        maxDepth: number;
        maxPagesPerDomain: number;
    }, {
        userAgent?: string | undefined;
        timeoutMs?: number | undefined;
        maxConcurrent?: number | undefined;
        maxRetries?: number | undefined;
        retryDelayMs?: number | undefined;
        respectRobotsTxt?: boolean | undefined;
        maxDepth?: number | undefined;
        maxPagesPerDomain?: number | undefined;
    }>;
    discovery: z.ZodObject<{
        searchIntervalMinutes: z.ZodDefault<z.ZodNumber>;
        maxQueriesPerRun: z.ZodDefault<z.ZodNumber>;
        maxResultsPerQuery: z.ZodDefault<z.ZodNumber>;
        minRelevanceScore: z.ZodDefault<z.ZodNumber>;
        sourceExpansionEnabled: z.ZodDefault<z.ZodBoolean>;
        maxNewSourcesPerRun: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        searchIntervalMinutes: number;
        maxQueriesPerRun: number;
        maxResultsPerQuery: number;
        minRelevanceScore: number;
        sourceExpansionEnabled: boolean;
        maxNewSourcesPerRun: number;
    }, {
        searchIntervalMinutes?: number | undefined;
        maxQueriesPerRun?: number | undefined;
        maxResultsPerQuery?: number | undefined;
        minRelevanceScore?: number | undefined;
        sourceExpansionEnabled?: boolean | undefined;
        maxNewSourcesPerRun?: number | undefined;
    }>;
    monitoring: z.ZodObject<{
        highRelevanceInterval: z.ZodDefault<z.ZodNumber>;
        mediumRelevanceInterval: z.ZodDefault<z.ZodNumber>;
        lowRelevanceInterval: z.ZodDefault<z.ZodNumber>;
        expirationCheckInterval: z.ZodDefault<z.ZodNumber>;
        errorReprocessInterval: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        highRelevanceInterval: number;
        mediumRelevanceInterval: number;
        lowRelevanceInterval: number;
        expirationCheckInterval: number;
        errorReprocessInterval: number;
    }, {
        highRelevanceInterval?: number | undefined;
        mediumRelevanceInterval?: number | undefined;
        lowRelevanceInterval?: number | undefined;
        expirationCheckInterval?: number | undefined;
        errorReprocessInterval?: number | undefined;
    }>;
    publisher: z.ZodObject<{
        apiUrl: z.ZodString;
        apiKey: z.ZodString;
        batchSize: z.ZodDefault<z.ZodNumber>;
        retryAttempts: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        apiKey: string;
        apiUrl: string;
        batchSize: number;
        retryAttempts: number;
    }, {
        apiKey: string;
        apiUrl: string;
        batchSize?: number | undefined;
        retryAttempts?: number | undefined;
    }>;
    admin: z.ZodObject<{
        port: z.ZodDefault<z.ZodNumber>;
        host: z.ZodDefault<z.ZodString>;
        apiKey: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        host: string;
        port: number;
        apiKey?: string | undefined;
    }, {
        host?: string | undefined;
        port?: number | undefined;
        apiKey?: string | undefined;
    }>;
    logging: z.ZodObject<{
        level: z.ZodDefault<z.ZodEnum<["trace", "debug", "info", "warn", "error", "fatal"]>>;
        pretty: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        level: "trace" | "debug" | "info" | "warn" | "error" | "fatal";
        pretty: boolean;
    }, {
        level?: "trace" | "debug" | "info" | "warn" | "error" | "fatal" | undefined;
        pretty?: boolean | undefined;
    }>;
    timezone: z.ZodDefault<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    redis: {
        host: string;
        port: number;
        db: number;
        password?: string | undefined;
    };
    brave: {
        apiKey: string;
        baseUrl: string;
        rateLimitPerSecond: number;
        rateLimitPerMonth: number;
    };
    youtube: {
        baseUrl: string;
        rateLimitPerDay: number;
        apiKey?: string | undefined;
    };
    llm: {
        apiKey: string;
        baseUrl: string;
        model: string;
        temperature: number;
        maxTokens: number;
    };
    crawler: {
        userAgent: string;
        timeoutMs: number;
        maxConcurrent: number;
        maxRetries: number;
        retryDelayMs: number;
        respectRobotsTxt: boolean;
        maxDepth: number;
        maxPagesPerDomain: number;
    };
    discovery: {
        searchIntervalMinutes: number;
        maxQueriesPerRun: number;
        maxResultsPerQuery: number;
        minRelevanceScore: number;
        sourceExpansionEnabled: boolean;
        maxNewSourcesPerRun: number;
    };
    monitoring: {
        highRelevanceInterval: number;
        mediumRelevanceInterval: number;
        lowRelevanceInterval: number;
        expirationCheckInterval: number;
        errorReprocessInterval: number;
    };
    publisher: {
        apiKey: string;
        apiUrl: string;
        batchSize: number;
        retryAttempts: number;
    };
    admin: {
        host: string;
        port: number;
        apiKey?: string | undefined;
    };
    logging: {
        level: "trace" | "debug" | "info" | "warn" | "error" | "fatal";
        pretty: boolean;
    };
    timezone: string;
}, {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    redis: {
        host?: string | undefined;
        port?: number | undefined;
        password?: string | undefined;
        db?: number | undefined;
    };
    brave: {
        apiKey: string;
        baseUrl?: string | undefined;
        rateLimitPerSecond?: number | undefined;
        rateLimitPerMonth?: number | undefined;
    };
    youtube: {
        apiKey?: string | undefined;
        baseUrl?: string | undefined;
        rateLimitPerDay?: number | undefined;
    };
    llm: {
        apiKey: string;
        baseUrl?: string | undefined;
        model?: string | undefined;
        temperature?: number | undefined;
        maxTokens?: number | undefined;
    };
    crawler: {
        userAgent?: string | undefined;
        timeoutMs?: number | undefined;
        maxConcurrent?: number | undefined;
        maxRetries?: number | undefined;
        retryDelayMs?: number | undefined;
        respectRobotsTxt?: boolean | undefined;
        maxDepth?: number | undefined;
        maxPagesPerDomain?: number | undefined;
    };
    discovery: {
        searchIntervalMinutes?: number | undefined;
        maxQueriesPerRun?: number | undefined;
        maxResultsPerQuery?: number | undefined;
        minRelevanceScore?: number | undefined;
        sourceExpansionEnabled?: boolean | undefined;
        maxNewSourcesPerRun?: number | undefined;
    };
    monitoring: {
        highRelevanceInterval?: number | undefined;
        mediumRelevanceInterval?: number | undefined;
        lowRelevanceInterval?: number | undefined;
        expirationCheckInterval?: number | undefined;
        errorReprocessInterval?: number | undefined;
    };
    publisher: {
        apiKey: string;
        apiUrl: string;
        batchSize?: number | undefined;
        retryAttempts?: number | undefined;
    };
    admin: {
        host?: string | undefined;
        port?: number | undefined;
        apiKey?: string | undefined;
    };
    logging: {
        level?: "trace" | "debug" | "info" | "warn" | "error" | "fatal" | undefined;
        pretty?: boolean | undefined;
    };
    timezone?: string | undefined;
}>;
type Config = z.infer<typeof ConfigSchema>;
export declare const config: {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    redis: {
        host: string;
        port: number;
        db: number;
        password?: string | undefined;
    };
    brave: {
        apiKey: string;
        baseUrl: string;
        rateLimitPerSecond: number;
        rateLimitPerMonth: number;
    };
    youtube: {
        baseUrl: string;
        rateLimitPerDay: number;
        apiKey?: string | undefined;
    };
    llm: {
        apiKey: string;
        baseUrl: string;
        model: string;
        temperature: number;
        maxTokens: number;
    };
    crawler: {
        userAgent: string;
        timeoutMs: number;
        maxConcurrent: number;
        maxRetries: number;
        retryDelayMs: number;
        respectRobotsTxt: boolean;
        maxDepth: number;
        maxPagesPerDomain: number;
    };
    discovery: {
        searchIntervalMinutes: number;
        maxQueriesPerRun: number;
        maxResultsPerQuery: number;
        minRelevanceScore: number;
        sourceExpansionEnabled: boolean;
        maxNewSourcesPerRun: number;
    };
    monitoring: {
        highRelevanceInterval: number;
        mediumRelevanceInterval: number;
        lowRelevanceInterval: number;
        expirationCheckInterval: number;
        errorReprocessInterval: number;
    };
    publisher: {
        apiKey: string;
        apiUrl: string;
        batchSize: number;
        retryAttempts: number;
    };
    admin: {
        host: string;
        port: number;
        apiKey?: string | undefined;
    };
    logging: {
        level: "trace" | "debug" | "info" | "warn" | "error" | "fatal";
        pretty: boolean;
    };
    timezone: string;
};
export type { Config };
//# sourceMappingURL=config.d.ts.map