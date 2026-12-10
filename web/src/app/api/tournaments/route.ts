import { NextResponse } from "next/server";
import { getSupabase, upsertTournamentsResilient } from "@/lib/supabase";
import { isRegionRestricted, isTournamentActiveOrUpcoming, LATE_REG_WINDOW_MS } from "@/lib/tournament-status";
import {
  toTournament,
  POKER_ROOMS,
  validateTournamentPassword,
  type EntryType,
  type FreerollTournament,
  type TournamentRow,
} from "@/lib/types";
import type { SourceOutcome } from "@/lib/scraper";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

function diagnosticMessage(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : error &&
          typeof error === "object" &&
          "message" in error &&
          typeof error.message === "string"
        ? error.message
        : String(error);
  return message.slice(0, 200);
}

export function buildResponse(
  tournaments: FreerollTournament[],
  outcomes: SourceOutcome[],
  persistenceEnabled: boolean,
  warning?: string,
) {
  // PartyPoker: nunca exibir torneios com entrada via bilhete/ticket.
  const unique = new Map<string, FreerollTournament>();
  const now = new Date();
  for (const tournament of tournaments) {
    if (!POKER_ROOMS.some((room) => room === tournament.room) || isRegionRestricted(tournament) ||
        !isTournamentActiveOrUpcoming(tournament.startAt, now) ||
        (tournament.room === "PartyPoker" && tournament.entryType === "ticket")) continue;
    const key = JSON.stringify([tournament.room, tournament.name.trim().toLowerCase(), Date.parse(tournament.startAt)]);
    const existing = unique.get(key);
    if (!existing || (tournament.password && !existing.password) ||
        (Boolean(tournament.password) === Boolean(existing.password) && Date.parse(tournament.updatedAt) > Date.parse(existing.updatedAt))) {
      unique.set(key, tournament);
    }
  }
  const filteredTournaments = [...unique.values()];

  return NextResponse.json(
    {
      tournaments: filteredTournaments.map((tournament) => ({
        id: tournament.id,
        room: tournament.room,
        name: tournament.name,
        startAt: tournament.startAt,
        guaranteedUsd: tournament.guaranteedUsd,
        buyInUsd: tournament.buyInUsd,
        password: tournament.password,
        passwordStatus: tournament.passwordStatus,
        passwordAvailableAt: tournament.passwordAvailableAt,
        entryType: tournament.entryType,
        sourceName: tournament.sourceName,
        sourceUrl: tournament.sourceUrl,
        updatedAt: tournament.updatedAt,
      })),
      sourceOutcomes: outcomes,
      persistenceEnabled,
      queriedCount: tournaments.length,
      filteredCount: filteredTournaments.length,
      ...(warning ? { warning } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function collectTournamentsFallback() {
  try {
    const { collectTournaments } = await import("@/lib/scraper");
    const result = await collectTournaments();
    return {
      tournaments: result.tournaments.map(toTournament),
      outcomes: result.outcomes,
    };
  } catch (error) {
    console.error("Fallback de scraping indisponível:", error);
    return { tournaments: [], outcomes: [] };
  }
}

export async function GET(request: Request) {
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
    const hasSupabaseKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

    // Sem Supabase configurado: usa apenas fontes públicas.
    if (!hasSupabaseUrl || !hasSupabaseKey) {
      const { tournaments, outcomes } = await collectTournamentsFallback();
      return buildResponse(tournaments, outcomes, false);
    }

    let fallbackResult: Awaited<ReturnType<typeof collectTournamentsFallback>> | null = null;
    const collectFallbackOnce = async () => {
      fallbackResult ??= await collectTournamentsFallback();
      return fallbackResult;
    };

    // Com Supabase: tenta ler do banco primeiro.
    let supabase: ReturnType<typeof getSupabase>;
    try {
      supabase = getSupabase();
    } catch (supabaseError) {
      console.error("getSupabase falhou:", supabaseError);
      // Fallback para fontes públicas se Supabase não puder ser inicializado.
      const { tournaments, outcomes } = await collectFallbackOnce();
      return buildResponse(
        tournaments,
        outcomes,
        false,
        `Supabase initialization failed: ${diagnosticMessage(supabaseError)}`,
      );
    }

    if (refresh) {
      try {
        const result = await collectFallbackOnce();
        if (result.tournaments.length > 0) {
          await upsertTournamentsResilient(result.tournaments);
        }
      } catch (refreshError) {
        console.error("Falha ao refrescar torneios:", refreshError);
        // Continua com dados salvos no banco mesmo se refresh falhar.
      }
    }

    const now = new Date();
    const loadSavedTournaments = () =>
      supabase
        .from("tournaments")
        .select(
          "id, room, name, start_at, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url, updated_at",
        )
        .gte("start_at", new Date(now.getTime() - LATE_REG_WINDOW_MS).toISOString())
        .lte("start_at", new Date(now.getTime() + 30 * 86_400_000).toISOString())
        .order("start_at", { ascending: true });

    let { data, error } = await loadSavedTournaments();
    if (error) {
      console.error("Supabase query error:", error.message);
      // Se o banco falhar, tenta fontes públicas como fallback.
      const { tournaments, outcomes } = await collectFallbackOnce();
      return buildResponse(
        tournaments,
        outcomes,
        false,
        `Supabase query failed: ${diagnosticMessage(error)}`,
      );
    }

    // Seed vazio do banco a partir de fontes públicas na primeira visita.
    let warning: string | undefined;
    let persistenceEnabled = true;
    if (!refresh && (!data || data.length === 0)) {
      console.warn("Supabase returned empty data, falling back to public sources");
      try {
        const result = await collectFallbackOnce();
        if (result.tournaments.length > 0) {
          await upsertTournamentsResilient(result.tournaments);
        }
        ({ data, error } = await loadSavedTournaments());
        if (error) {
          console.error("Supabase query error after seed:", error.message);
          warning = `Supabase query failed after fallback seeding: ${diagnosticMessage(error)}`;
          persistenceEnabled = false;
        }
      } catch (seedError) {
        console.error("Falha ao seedar do banco:", seedError);
        warning = `Fallback seeding failed: ${diagnosticMessage(seedError)}`;
        persistenceEnabled = false;
      }
    }

    if (!data || data.length === 0) {
      const emptyResult = await collectFallbackOnce();
      return buildResponse(
        emptyResult.tournaments,
        emptyResult.outcomes,
        false,
        warning ?? "Supabase query returned no tournament rows; serving public-source results.",
      );
    }

    let tournaments: FreerollTournament[];
    try {
      tournaments = ((data ?? []) as TournamentRow[]).map(toTournament);
    } catch (mappingError) {
      console.error("Falha ao mapear torneios do Supabase:", mappingError);
      const { tournaments: fallbackTournaments, outcomes } = await collectFallbackOnce();
      return buildResponse(
        fallbackTournaments,
        outcomes,
        false,
        `Supabase tournament mapping failed: ${diagnosticMessage(mappingError)}`,
      );
    }
    if (tournaments.length === 0 && !warning) {
      warning = "Supabase query returned no tournament rows.";
    }

    console.info("Tournaments loaded from Supabase", {
      queriedCount: tournaments.length,
      refresh,
    });

    return buildResponse(tournaments, [], persistenceEnabled, warning);
  } catch (error) {
    console.error("GET /api/tournaments erro inesperado:", error);
    return buildResponse(
      [],
      [],
      false,
      `Tournament request failed: ${diagnosticMessage(error)}`,
    );
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const expectedKey = process.env.PUBLISHER_API_KEY;

    if (!expectedKey || authHeader !== `Bearer ${expectedKey}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
    }
    const {
      room,
      name,
      start_at,
      guaranteed_usd,
      buy_in_usd,
      password,
      password_status,
      password_available_at,
      entry_type,
      source_name,
      source_url,
    } = body;

    if (!POKER_ROOMS.some((supported) => supported === room) || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Sala ou nome do torneio inválido." }, { status: 400 });
    }
    if (typeof start_at !== "string" || !/(Z|[+-]\d{2}:\d{2})$/i.test(start_at) || !Number.isFinite(Date.parse(start_at))) {
      return NextResponse.json({ error: "Informe o início com fuso horário em start_at." }, { status: 400 });
    }

    if (password !== undefined && password !== null && typeof password !== "string") {
      return NextResponse.json({ error: "Senha inválida." }, { status: 400 });
    }
    const validPassword = validateTournamentPassword(password);
    if (password && !validPassword) {
      return NextResponse.json({ error: "Senha inválida." }, { status: 400 });
    }

    const entryTypes: EntryType[] = ["password", "none", "ticket", "invite"];
    const resolvedEntryType = entry_type ?? (validPassword ? "password" : "none");
    if (!entryTypes.includes(resolvedEntryType)) {
      return NextResponse.json({ error: "Tipo de entrada inválido." }, { status: 400 });
    }

    const passwordStatuses = ["available", "pending", "none", "unknown"] as const;
    const resolvedPasswordStatus =
      password_status ??
      (validPassword
        ? "available"
        : resolvedEntryType === "password"
          ? "unknown"
          : "none");
    if (
      !passwordStatuses.includes(resolvedPasswordStatus) ||
      (resolvedPasswordStatus === "available" && !validPassword)
    ) {
      return NextResponse.json({ error: "Status da senha inválido." }, { status: 400 });
    }

    const tournament = {
      id: randomUUID(),
      room,
      name: name.trim(),
      start_at: new Date(start_at).toISOString(),
      guaranteed_usd: guaranteed_usd ?? null,
      buy_in_usd: buy_in_usd ?? null,
      password: validPassword,
      password_status: resolvedPasswordStatus,
      password_available_at: password_available_at || null,
      entry_type: resolvedEntryType,
      source_name: source_name || "Auto Discovery",
      source_url: source_url || "",
      updated_at: new Date().toISOString(),
    };

    const { saved, skipped, ids } = await upsertTournamentsResilient([tournament]);
    if (skipped > 0) {
      return NextResponse.json(
        { error: `Torneio ignorado: sala "${room}" não permitida pelo banco.` },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true, id: ids[0], saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    console.error("POST /api/tournaments falhou:", error);
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
