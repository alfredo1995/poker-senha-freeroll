import "dotenv/config";
import { z } from "zod";
declare const RoomConfigSchema: z.ZodObject<{
    enabled: z.ZodDefault<z.ZodBoolean>;
    pollingIntervalSeconds: z.ZodDefault<z.ZodNumber>;
    feedUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    minGuaranteedUsd: z.ZodDefault<z.ZodNumber>;
    collectionMode: z.ZodDefault<z.ZodEnum<["HttpFeed", "McpDesktop"]>>;
    mcpWindowTitlePattern: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    enabled: boolean;
    pollingIntervalSeconds: number;
    minGuaranteedUsd: number;
    collectionMode: "HttpFeed" | "McpDesktop";
    feedUrl?: string | null | undefined;
    mcpWindowTitlePattern?: string | null | undefined;
}, {
    enabled?: boolean | undefined;
    pollingIntervalSeconds?: number | undefined;
    feedUrl?: string | null | undefined;
    minGuaranteedUsd?: number | undefined;
    collectionMode?: "HttpFeed" | "McpDesktop" | undefined;
    mcpWindowTitlePattern?: string | null | undefined;
}>;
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
    telegram: z.ZodObject<{
        botToken: z.ZodString;
        chatId: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        botToken: string;
        chatId: string;
    }, {
        botToken: string;
        chatId: string;
    }>;
    timezone: z.ZodDefault<z.ZodString>;
    alertLeadMinutes: z.ZodDefault<z.ZodArray<z.ZodNumber, "many">>;
    defaultMinGuaranteedUsd: z.ZodDefault<z.ZodNumber>;
    includePasswordProtected: z.ZodDefault<z.ZodBoolean>;
    quietHours: z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        start: z.ZodDefault<z.ZodString>;
        end: z.ZodDefault<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        enabled: boolean;
        start: string;
        end: string;
    }, {
        enabled?: boolean | undefined;
        start?: string | undefined;
        end?: string | undefined;
    }>;
    defaultPollingInterval: z.ZodDefault<z.ZodNumber>;
    minPollingInterval: z.ZodDefault<z.ZodNumber>;
    mcp: z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        transport: z.ZodDefault<z.ZodString>;
        endpoint: z.ZodDefault<z.ZodString>;
        captureIntervalSeconds: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        enabled: boolean;
        transport: string;
        endpoint: string;
        captureIntervalSeconds: number;
    }, {
        enabled?: boolean | undefined;
        transport?: string | undefined;
        endpoint?: string | undefined;
        captureIntervalSeconds?: number | undefined;
    }>;
    rooms: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        pollingIntervalSeconds: z.ZodDefault<z.ZodNumber>;
        feedUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        minGuaranteedUsd: z.ZodDefault<z.ZodNumber>;
        collectionMode: z.ZodDefault<z.ZodEnum<["HttpFeed", "McpDesktop"]>>;
        mcpWindowTitlePattern: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        enabled: boolean;
        pollingIntervalSeconds: number;
        minGuaranteedUsd: number;
        collectionMode: "HttpFeed" | "McpDesktop";
        feedUrl?: string | null | undefined;
        mcpWindowTitlePattern?: string | null | undefined;
    }, {
        enabled?: boolean | undefined;
        pollingIntervalSeconds?: number | undefined;
        feedUrl?: string | null | undefined;
        minGuaranteedUsd?: number | undefined;
        collectionMode?: "HttpFeed" | "McpDesktop" | undefined;
        mcpWindowTitlePattern?: string | null | undefined;
    }>>>;
    logLevel: z.ZodDefault<z.ZodEnum<["trace", "debug", "info", "warn", "error", "fatal"]>>;
}, "strip", z.ZodTypeAny, {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    telegram: {
        botToken: string;
        chatId: string;
    };
    timezone: string;
    alertLeadMinutes: number[];
    defaultMinGuaranteedUsd: number;
    includePasswordProtected: boolean;
    quietHours: {
        enabled: boolean;
        start: string;
        end: string;
    };
    defaultPollingInterval: number;
    minPollingInterval: number;
    mcp: {
        enabled: boolean;
        transport: string;
        endpoint: string;
        captureIntervalSeconds: number;
    };
    rooms: Record<string, {
        enabled: boolean;
        pollingIntervalSeconds: number;
        minGuaranteedUsd: number;
        collectionMode: "HttpFeed" | "McpDesktop";
        feedUrl?: string | null | undefined;
        mcpWindowTitlePattern?: string | null | undefined;
    }>;
    logLevel: "trace" | "debug" | "info" | "warn" | "error" | "fatal";
}, {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    telegram: {
        botToken: string;
        chatId: string;
    };
    quietHours: {
        enabled?: boolean | undefined;
        start?: string | undefined;
        end?: string | undefined;
    };
    mcp: {
        enabled?: boolean | undefined;
        transport?: string | undefined;
        endpoint?: string | undefined;
        captureIntervalSeconds?: number | undefined;
    };
    timezone?: string | undefined;
    alertLeadMinutes?: number[] | undefined;
    defaultMinGuaranteedUsd?: number | undefined;
    includePasswordProtected?: boolean | undefined;
    defaultPollingInterval?: number | undefined;
    minPollingInterval?: number | undefined;
    rooms?: Record<string, {
        enabled?: boolean | undefined;
        pollingIntervalSeconds?: number | undefined;
        feedUrl?: string | null | undefined;
        minGuaranteedUsd?: number | undefined;
        collectionMode?: "HttpFeed" | "McpDesktop" | undefined;
        mcpWindowTitlePattern?: string | null | undefined;
    }> | undefined;
    logLevel?: "trace" | "debug" | "info" | "warn" | "error" | "fatal" | undefined;
}>;
type RoomConfig = z.infer<typeof RoomConfigSchema>;
type Config = z.infer<typeof ConfigSchema>;
export declare const config: {
    supabase: {
        url: string;
        serviceRoleKey: string;
    };
    telegram: {
        botToken: string;
        chatId: string;
    };
    timezone: string;
    alertLeadMinutes: number[];
    defaultMinGuaranteedUsd: number;
    includePasswordProtected: boolean;
    quietHours: {
        enabled: boolean;
        start: string;
        end: string;
    };
    defaultPollingInterval: number;
    minPollingInterval: number;
    mcp: {
        enabled: boolean;
        transport: string;
        endpoint: string;
        captureIntervalSeconds: number;
    };
    rooms: Record<string, {
        enabled: boolean;
        pollingIntervalSeconds: number;
        minGuaranteedUsd: number;
        collectionMode: "HttpFeed" | "McpDesktop";
        feedUrl?: string | null | undefined;
        mcpWindowTitlePattern?: string | null | undefined;
    }>;
    logLevel: "trace" | "debug" | "info" | "warn" | "error" | "fatal";
};
export type { Config, RoomConfig };
//# sourceMappingURL=config.d.ts.map