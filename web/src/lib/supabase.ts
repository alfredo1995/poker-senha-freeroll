import { createClient } from "@supabase/supabase-js";
import { validateTournamentPassword } from "./types";

export function getSupabase() {
  const url = process.env.SUPABASE_DATA_API_URL?.trim() || process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_DATA_API_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente.",
    );
  }

  let supabaseHost: string;
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:") {
      throw new Error("SUPABASE_URL precisa usar HTTPS.");
    }
    supabaseHost = parsedUrl.host;
  } catch {
    throw new Error(
      "SUPABASE_URL inválida. Use a URL HTTP API do projeto (https://<project-ref>.supabase.co), não a URL de conexão PostgreSQL.",
    );
  }

  return createClient(url, serviceRoleKey, {
    global: {
      fetch: async (input, init) => {
        try {
          return await fetch(input, { ...init, cache: "no-store" });
        } catch (error) {
          const cause =
            error && typeof error === "object" && "cause" in error
              ? error.cause
              : undefined;
          const causeRecord =
            cause && typeof cause === "object"
              ? (cause as { name?: unknown; message?: unknown; code?: unknown })
              : undefined;
          console.error("Falha de rede ao acessar Supabase", {
            supabaseHost,
            errorName: error instanceof Error ? error.name : "UnknownError",
            errorMessage: error instanceof Error ? error.message : String(error),
            causeName: causeRecord?.name,
            causeMessage: causeRecord?.message,
            causeCode: causeRecord?.code,
          });
          throw error;
        }
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Upsert tournaments tolerating rows that violate DB constraints (e.g. a room
 * not yet allowed by tournaments_room_check). A single bad row must not fail
 * the whole batch and block every other tournament from being saved.
 *
 * Idempotency: a new scrape of the same tournament (same id) that arrives
 * without a password must NOT erase a valid password already stored from a
 * previous run. Existing password/password_status are preserved when the
 * incoming row carries no password.
 */
export async function upsertTournamentsResilient(
  rows: Record<string, unknown>[],
): Promise<{ saved: number; skipped: number; ids: string[] }> {
  if (rows.length === 0) return { saved: 0, skipped: 0, ids: [] };
  const supabase = getSupabase();

  // PartyPoker: torneios com entrada via bilhete/ticket nunca são salvos.
  const rowsToSave = rows.filter(
    (row) => !(row.room === "PartyPoker" && row.entry_type === "ticket") && !(Number(row.buy_in_usd) > 0),
  );
  const skippedEntries = rows.length - rowsToSave.length;
  if (rowsToSave.length === 0) {
    return { saved: 0, skipped: skippedEntries, ids: [] };
  }

  const columns = "id, room, name, start_at, schedule_date, open_entry_confirmed, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url";
  const identity = (row: Record<string, unknown>) =>
    JSON.stringify([row.room, String(row.name).trim().toLowerCase(), row.start_at ? new Date(String(row.start_at)).toISOString() : row.schedule_date]);
  const mergedByIdentity = new Map<string, Record<string, unknown>>();
  const merge = (row: Record<string, unknown>, existing?: Record<string, unknown>): Record<string, unknown> => {
    const incomingPassword = validateTournamentPassword(row.password as string | null);
    const existingPassword = validateTournamentPassword(existing?.password as string | null);
    const password = incomingPassword ?? existingPassword;
    const previousSource = existingPassword && !incomingPassword ? existing : row;
    return {
      ...row,
      id: existing?.id ?? row.id,
      name: existing?.name ?? row.name,
      guaranteed_usd: row.guaranteed_usd ?? existing?.guaranteed_usd ?? null,
      buy_in_usd: row.buy_in_usd ?? existing?.buy_in_usd ?? null,
      schedule_date: row.schedule_date ?? null,
      open_entry_confirmed: password ? false : row.open_entry_confirmed ?? existing?.open_entry_confirmed ?? null,
      password,
      password_status: password ? "available" : row.password_status === "available" ? "unknown" : row.password_status,
      password_available_at: row.password_available_at ?? existing?.password_available_at ?? null,
      entry_type: password ? "password" : row.entry_type,
      source_name: previousSource?.source_name ?? row.source_name,
      source_url: previousSource?.source_url ?? row.source_url,
    };
  };
  for (const row of rowsToSave) {
    const key = identity(row);
    mergedByIdentity.set(key, merge(row, mergedByIdentity.get(key)));
  }

  const existingByIdentity = new Map<string, Record<string, unknown>>();
  for (const column of ["start_at", "schedule_date"] as const) {
    const values = [...new Set(rowsToSave.flatMap((row) => column === "start_at"
      ? row.start_at ? [new Date(String(row.start_at)).toISOString()] : []
      : row.start_at ? [] : [row.schedule_date]))];
    for (let offset = 0; offset < values.length; offset += 40) {
      let query = supabase.from("tournaments").select(columns).in(column, values.slice(offset, offset + 40));
      if (column === "schedule_date") query = query.is("start_at", null);
      const { data, error } = await query;
      if (error) throw error;
      for (const row of data ?? []) {
        const key = identity(row);
        if (!existingByIdentity.has(key) || validateTournamentPassword(row.password)) existingByIdentity.set(key, row);
      }
    }
  }

  const normalizedRows = [...mergedByIdentity].map(([key, row]) => merge(row, existingByIdentity.get(key)));
  const ids: string[] = [];
  let skipped = skippedEntries;
  for (let offset = 0; offset < normalizedRows.length; offset += 100) {
    const batch = normalizedRows.slice(offset, offset + 100);
    const { error } = await supabase.from("tournaments").upsert(batch, { onConflict: "id" });
    if (!error) {
      ids.push(...batch.map((row) => String(row.id)));
      continue;
    }
    if (!/^(22|23)/.test(error.code)) throw error;
    for (const row of batch) {
      let storedId = String(row.id);
      let { error: rowError } = await supabase.from("tournaments").upsert(row, { onConflict: "id" });
      if (rowError?.code === "23505") {
        const lookup = supabase.from("tournaments").select(columns).eq("room", row.room).eq("name", row.name);
        const { data: existing, error: lookupError } = await (row.start_at
          ? lookup.eq("start_at", row.start_at)
          : lookup.is("start_at", null).eq("schedule_date", row.schedule_date)).maybeSingle();
        if (lookupError) throw lookupError;
        if (existing) {
          storedId = existing.id;
          ({ error: rowError } = await supabase.from("tournaments").upsert(merge(row, existing), { onConflict: "id" }));
        }
      }
      if (rowError) {
        if (!/^(22|23)/.test(rowError.code)) throw rowError;
        skipped += 1;
        console.error("Torneio ignorado (constraint/validação):", {
          room: row.room,
          name: row.name,
          code: rowError.code,
        });
      } else {
        ids.push(storedId);
      }
    }
  }
  return { saved: ids.length, skipped, ids };
}
