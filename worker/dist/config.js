"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
require("dotenv/config");
const zod_1 = require("zod");
const RoomConfigSchema = zod_1.z.object({
    enabled: zod_1.z.boolean().default(true),
    pollingIntervalSeconds: zod_1.z.number().int().positive().default(120),
    feedUrl: zod_1.z.string().url().optional().nullable(),
    minGuaranteedUsd: zod_1.z.number().nonnegative().default(25),
    collectionMode: zod_1.z.enum(["HttpFeed", "McpDesktop"]).default("HttpFeed"),
    mcpWindowTitlePattern: zod_1.z.string().optional().nullable(),
});
const ConfigSchema = zod_1.z.object({
    supabase: zod_1.z.object({
        url: zod_1.z.string().url(),
        serviceRoleKey: zod_1.z.string().min(1),
    }),
    telegram: zod_1.z.object({
        botToken: zod_1.z.string().min(1),
        chatId: zod_1.z.string().min(1),
    }),
    timezone: zod_1.z.string().default("America/Sao_Paulo"),
    alertLeadMinutes: zod_1.z.array(zod_1.z.number().int().positive()).default([30, 5]),
    defaultMinGuaranteedUsd: zod_1.z.number().nonnegative().default(25),
    includePasswordProtected: zod_1.z.boolean().default(true),
    quietHours: zod_1.z.object({
        enabled: zod_1.z.boolean().default(true),
        start: zod_1.z.string().regex(/^\d{2}:\d{2}$/).default("02:00"),
        end: zod_1.z.string().regex(/^\d{2}:\d{2}$/).default("07:00"),
    }),
    defaultPollingInterval: zod_1.z.number().int().positive().default(120),
    minPollingInterval: zod_1.z.number().int().positive().default(30),
    mcp: zod_1.z.object({
        enabled: zod_1.z.boolean().default(false),
        transport: zod_1.z.string().default("HttpSse"),
        endpoint: zod_1.z.string().url().default("http://127.0.0.1:3100/mcp"),
        captureIntervalSeconds: zod_1.z.number().int().positive().default(180),
    }),
    rooms: zod_1.z.record(RoomConfigSchema).default({}),
    logLevel: zod_1.z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
});
function parseRoomsConfig() {
    const raw = process.env.ROOMS_CONFIG?.trim();
    if (!raw)
        return {};
    try {
        const parsed = JSON.parse(raw);
        const result = {};
        for (const [key, value] of Object.entries(parsed)) {
            const validated = RoomConfigSchema.safeParse(value);
            if (validated.success) {
                result[key] = validated.data;
            }
        }
        return result;
    }
    catch {
        return {};
    }
}
function loadConfig() {
    const rooms = parseRoomsConfig();
    const result = ConfigSchema.safeParse({
        supabase: {
            url: process.env.SUPABASE_URL,
            serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        },
        telegram: {
            botToken: process.env.TELEGRAM_BOT_TOKEN,
            chatId: process.env.TELEGRAM_CHAT_ID,
        },
        timezone: process.env.TIMEZONE,
        alertLeadMinutes: process.env.ALERT_LEAD_MINUTES?.split(",").map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n)) ?? [30, 5],
        defaultMinGuaranteedUsd: process.env.DEFAULT_MIN_GUARANTEED_USD ? parseFloat(process.env.DEFAULT_MIN_GUARANTEED_USD) : 25,
        includePasswordProtected: process.env.INCLUDE_PASSWORD_PROTECTED !== "false",
        quietHours: {
            enabled: process.env.QUIET_HOURS_ENABLED !== "false",
            start: process.env.QUIET_HOURS_START ?? "02:00",
            end: process.env.QUIET_HOURS_END ?? "07:00",
        },
        defaultPollingInterval: process.env.DEFAULT_POLLING_INTERVAL ? parseInt(process.env.DEFAULT_POLLING_INTERVAL, 10) : 120,
        minPollingInterval: process.env.MIN_POLLING_INTERVAL ? parseInt(process.env.MIN_POLLING_INTERVAL, 10) : 30,
        mcp: {
            enabled: process.env.MCP_ENABLED === "true",
            transport: process.env.MCP_TRANSPORT ?? "HttpSse",
            endpoint: process.env.MCP_ENDPOINT ?? "http://127.0.0.1:3100/mcp",
            captureIntervalSeconds: process.env.MCP_CAPTURE_INTERVAL_SECONDS ? parseInt(process.env.MCP_CAPTURE_INTERVAL_SECONDS, 10) : 180,
        },
        rooms,
        logLevel: process.env.LOG_LEVEL ?? "info",
    });
    if (!result.success) {
        console.error("Configuration validation failed:");
        console.error(result.error.flatten().fieldErrors);
        process.exit(1);
    }
    return result.data;
}
exports.config = loadConfig();
//# sourceMappingURL=config.js.map