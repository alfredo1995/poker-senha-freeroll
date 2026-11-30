import "dotenv/config";
import { z } from "zod";

const RoomConfigSchema = z.object({
  enabled: z.boolean().default(true),
  pollingIntervalSeconds: z.number().int().positive().default(120),
  feedUrl: z.string().url().optional().nullable(),
  minGuaranteedUsd: z.number().nonnegative().default(25),
  collectionMode: z.enum(["HttpFeed", "McpDesktop"]).default("HttpFeed"),
  mcpWindowTitlePattern: z.string().optional().nullable(),
});

const ConfigSchema = z.object({
  supabase: z.object({
    url: z.string().url(),
    serviceRoleKey: z.string().min(1),
  }),
  telegram: z.object({
    botToken: z.string().min(1),
    chatId: z.string().min(1),
  }),
  timezone: z.string().default("America/Sao_Paulo"),
  alertLeadMinutes: z.array(z.number().int().positive()).default([30, 5]),
  defaultMinGuaranteedUsd: z.number().nonnegative().default(25),
  includePasswordProtected: z.boolean().default(true),
  quietHours: z.object({
    enabled: z.boolean().default(true),
    start: z.string().regex(/^\d{2}:\d{2}$/).default("02:00"),
    end: z.string().regex(/^\d{2}:\d{2}$/).default("07:00"),
  }),
  defaultPollingInterval: z.number().int().positive().default(120),
  minPollingInterval: z.number().int().positive().default(30),
  mcp: z.object({
    enabled: z.boolean().default(false),
    transport: z.string().default("HttpSse"),
    endpoint: z.string().url().default("http://127.0.0.1:3100/mcp"),
    captureIntervalSeconds: z.number().int().positive().default(180),
  }),
  rooms: z.record(RoomConfigSchema).default({}),
  logLevel: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
});

type RoomConfig = z.infer<typeof RoomConfigSchema>;
type Config = z.infer<typeof ConfigSchema>;

function parseRoomsConfig(): Record<string, RoomConfig> {
  const raw = process.env.ROOMS_CONFIG?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    const result: Record<string, RoomConfig> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const validated = RoomConfigSchema.safeParse(value);
      if (validated.success) {
        result[key] = validated.data;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function loadConfig(): Config {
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
    logLevel: (process.env.LOG_LEVEL as Config["logLevel"]) ?? "info",
  });

  if (!result.success) {
    console.error("Configuration validation failed:");
    console.error(result.error.flatten().fieldErrors);
    process.exit(1);
  }

  return result.data;
}

export const config = loadConfig();
export type { Config, RoomConfig };