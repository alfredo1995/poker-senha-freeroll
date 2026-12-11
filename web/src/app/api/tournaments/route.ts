import { NextResponse } from "next/server";
import { getSupabase, upsertTournamentsResilient } from "@/lib/supabase";
import { brazilDay, LATE_REG_WINDOW_MS } from "@/lib/tournament-status";
import { isPublicTournament, sortAgenda, tournamentDay } from "@/lib/agenda";
import {
  isScheduleDate,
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
  const unique = new Map<string, FreerollTournament>();
  const now = new Date();
  const eligible = tournaments.filter((tournament) => isPublicTournament(tournament, now));
  const dayIdentity = (tournament: FreerollTournament) =>
    JSON.stringify([tournament.room, tournament.name.trim().toLowerCase(), tournamentDay(tournament)]);
  const confirmedDays = new Set(eligible.filter((tournament) => tournament.startAt).map(dayIdentity));

  for (const tournament of eligible) {
    if (!tournament.startAt && confirmedDays.has(dayIdentity(tournament))) continue;
    const key = JSON.stringify([dayIdentity(tournament), tournament.startAt && Date.parse(tournament.startAt)]);
    const existing = unique.get(key);
    if (!existing || (tournament.password && !existing.password) ||
        (Boolean(tournament.password) === Boolean(existing.password) && Date.parse(tournament.updatedAt) > Date.parse(existing.updatedAt))) {
      unique.set(key, tournament);
    }
  }
  const filteredTournaments = sortAgenda([...unique.values()]);

  return NextResponse.json(
    {
      tournaments: filteredTournaments,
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
    const params = new URL(request.url).searchParams;
    const refresh = params.get("refresh") === "1";
    const room = params.get("room");
    let fallbackResult: Awaited<ReturnType<typeof collectTournamentsFallback>> | null = null;
    const collectFallbackOnce = async () => {
      if (!fallbackResult) {
        const collected = await collectTournamentsFallback();
        fallbackResult = { ...collected, tournaments: collected.tournaments.filter((row) => !room || row.room === room) };
      }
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
    const horizon = new Date(now.getTime() + 30 * 86_400_000);
    const earliest = new Date(now.getTime() - LATE_REG_WINDOW_MS).toISOString();
    async function loadSavedTournaments() {
      const data: TournamentRow[] = [];
      const batchSize = 500;
      for (let offset = 0; ; offset += batchSize) {
        let query = supabase.from("tournaments")
          .select("id, room, name, start_at, schedule_date, open_entry_confirmed, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url, updated_at")
          .or(`and(start_at.gte.${earliest},start_at.lte.${horizon.toISOString()}),and(start_at.is.null,schedule_date.gte.${brazilDay(now)},schedule_date.lte.${brazilDay(horizon)})`)
          .order("start_at", { ascending: true, nullsFirst: false })
          .order("id")
          .range(offset, offset + batchSize - 1);
        if (room) query = query.eq("room", room);
        const result = await query;
        if (result.error) return { data: null, error: result.error };
        const rows = result.data as TournamentRow[];
        data.push(...rows);
        if (rows.length < batchSize) return { data, error: null };
      }
    }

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
    const expectedKey = process.env.TOURNAMENT_PUBLISHER_API_KEY || process.env.PUBLISHER_API_KEY;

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
      schedule_date,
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
    const hasTimestamp = typeof start_at === "string"
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(start_at)
      && isScheduleDate(start_at.slice(0, 10)) && Number.isFinite(Date.parse(start_at));
    if (!hasTimestamp && !(start_at == null && isScheduleDate(schedule_date))) {
      return NextResponse.json({ error: "Informe start_at com fuso ou schedule_date com o dia anunciado." }, { status: 400 });
    }

    for (const amount of [buy_in_usd, guaranteed_usd]) {
      if (amount != null && (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)) {
        return NextResponse.json({ error: "Valor monetário inválido." }, { status: 400 });
      }
    }
    if (buy_in_usd > 0) return NextResponse.json({ error: "Entrada paga." }, { status: 422 });

    if (password !== undefined && password !== null && typeof password !== "string") {
      return NextResponse.json({ error: "Senha inválida." }, { status: 400 });
    }
    const validPassword = validateTournamentPassword(password);
    if (password && !validPassword) {
      return NextResponse.json({ error: "Senha inválida." }, { status: 400 });
    }

    const entryTypes: EntryType[] = ["password", "none", "ticket", "invite"];
    const resolvedEntryType = entry_type ?? "password";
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
      start_at: hasTimestamp ? new Date(start_at).toISOString() : null,
      schedule_date: hasTimestamp ? null : schedule_date,
      open_entry_confirmed: resolvedEntryType === "none" && resolvedPasswordStatus === "none" && !validPassword,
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
