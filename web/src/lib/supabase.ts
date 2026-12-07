import { createClient } from "@supabase/supabase-js";

export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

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
): Promise<{ saved: number; skipped: number }> {
  const supabase = getSupabase();
  if (rows.length === 0) return { saved: 0, skipped: 0 };

  // PartyPoker: torneios com entrada via bilhete/ticket nunca são salvos.
  const rowsToSave = rows.filter(
    (row) => !(row.room === "PartyPoker" && row.entry_type === "ticket"),
  );
  const skippedTickets = rows.length - rowsToSave.length;
  if (rowsToSave.length === 0) {
    return { saved: 0, skipped: skippedTickets };
  }

  // Preserve existing valid passwords so password-less re-scrapes don't wipe them.
  const ids = rowsToSave.map((row) => row.id).filter(Boolean) as string[];
  const existingById = new Map<string, { password: string | null; password_status: string | null }>();
  if (ids.length > 0) {
    const { data: existing } = await supabase
      .from("tournaments")
      .select("id, password, password_status")
      .in("id", ids);
    for (const row of existing ?? []) {
      existingById.set(row.id, {
        password: row.password ?? null,
        password_status: row.password_status ?? null,
      });
    }
  }

  const normalizedRows = rowsToSave.map((row) => {
    const id = String(row.id ?? "");
    const existing = existingById.get(id);
    const incomingPassword = row.password as string | null;
    const hasIncomingPassword = Boolean(incomingPassword?.trim());
    const merged: Record<string, unknown> = { ...row };
    if (!hasIncomingPassword && existing?.password) {
      merged.password = existing.password;
      if (existing.password_status === "available") {
        merged.password_status = "available";
      }
    }
    return merged;
  });

  const { error } = await supabase
    .from("tournaments")
    .upsert(normalizedRows, { onConflict: "id" });
  if (!error) return { saved: normalizedRows.length, skipped: skippedTickets };

  // Bulk failed (likely a check constraint). Retry row-by-row, skipping bad rows.
  let saved = 0;
  let skipped = skippedTickets;
  for (const row of normalizedRows) {
    const { error: rowError } = await supabase
      .from("tournaments")
      .upsert(row, { onConflict: "id" });
    if (rowError) {
      skipped += 1;
      console.error("Torneio ignorado (constraint/validação):", {
        room: row.room,
        name: row.name,
        message: rowError.message,
      });
    } else {
      saved += 1;
    }
  }
  return { saved, skipped };
}
