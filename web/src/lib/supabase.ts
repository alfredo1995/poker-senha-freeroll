import "server-only";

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
 */
export async function upsertTournamentsResilient(
  rows: Record<string, unknown>[],
): Promise<{ saved: number; skipped: number }> {
  const supabase = getSupabase();
  if (rows.length === 0) return { saved: 0, skipped: 0 };

  const { error } = await supabase
    .from("tournaments")
    .upsert(rows, { onConflict: "id" });
  if (!error) return { saved: rows.length, skipped: 0 };

  // Bulk failed (likely a check constraint). Retry row-by-row, skipping bad rows.
  let saved = 0;
  let skipped = 0;
  for (const row of rows) {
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
