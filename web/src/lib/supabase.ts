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
          return await fetch(input, init);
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
