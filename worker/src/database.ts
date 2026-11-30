import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { config } from "./config.js";
import { logger } from "./logger.js";

const dbLogger = logger.child({ component: "database" });

let supabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!supabase) {
    supabase = createClient(config.supabase.url, config.supabase.serviceRoleKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }
  return supabase;
}

export type TournamentRow = {
  id: string;
  room: string;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  password: string | null;
  password_status: "available" | "pending" | "none" | "unknown";
  password_available_at: string | null;
  source_name: string;
  source_url: string;
  updated_at: string;
};

export type AlertDeliveryRow = {
  id: string;
  tournament_id: string;
  lead_minutes: number;
  status: "pending" | "sent";
  sent_at: string | null;
  telegram_message_id: number | null;
  created_at: string;
};

export interface UpsertTournamentInput {
  id: string;
  room: string;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  password: string | null;
  password_status: "available" | "pending" | "none" | "unknown";
  password_available_at: string | null;
  source_name: string;
  source_url: string;
}

export async function upsertTournaments(tournaments: UpsertTournamentInput[]): Promise<number> {
  if (tournaments.length === 0) return 0;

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

export async function getUpcomingTournaments(
  horizonMinutes: number,
  now: Date = new Date()
): Promise<TournamentRow[]> {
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

export async function hasAlertBeenSent(
  tournamentId: string,
  leadMinutes: number
): Promise<boolean> {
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

export async function recordAlertSent(
  tournamentId: string,
  leadMinutes: number,
  messageId: number | null
): Promise<void> {
  const client = getSupabase();

  const { error } = await client.from("alert_deliveries").upsert(
    {
      tournament_id: tournamentId,
      lead_minutes: leadMinutes,
      status: "sent",
      sent_at: new Date().toISOString(),
      telegram_message_id: messageId,
    },
    { onConflict: "tournament_id,lead_minutes", ignoreDuplicates: false }
  );

  if (error) {
    dbLogger.error({ error: error.message, tournamentId, leadMinutes }, "Failed to record alert delivery");
    throw new Error(`Record alert failed: ${error.message}`);
  }
}

export async function cleanupOldTournaments(maxAgeHours: number = 48): Promise<number> {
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