import { NextResponse } from "next/server";
import { collectTournaments } from "@/lib/scraper";
import { getSupabase, upsertTournamentsResilient } from "@/lib/supabase";
import { hasPasswordBeforeStart, LATE_REG_WINDOW_MS } from "@/lib/tournament-status";
import { toTournament, type TournamentRow } from "@/lib/types";
import { randomUUID } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

function buildResponse(tournaments: any[], outcomes: any[], persistenceEnabled: boolean) {
  return NextResponse.json(
    {
      tournaments: tournaments
        .filter((tournament) => hasPasswordBeforeStart({
          startAt: tournament.start_at,
          password: tournament.password,
          passwordStatus: tournament.password_status,
          passwordAvailableAt: tournament.password_available_at,
        }))
        .map((tournament) => ({
          id: tournament.id,
          room: tournament.room,
          name: tournament.name,
          startAt: tournament.start_at,
          guaranteedUsd: tournament.guaranteed_usd,
          password: tournament.password,
          passwordStatus: tournament.password_status,
          passwordAvailableAt: tournament.password_available_at,
          sourceName: tournament.source_name,
          sourceUrl: tournament.source_url,
          updatedAt: tournament.updated_at,
        })),
      sourceOutcomes: outcomes,
      persistenceEnabled,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request) {
  // Versão 2026-12-06-08:15 - API resiliente: nunca retorna 500/HTML.
  // Sempre retorna JSON válido, mesmo em caso de falha total.
  const emergencyFallback = () =>
    buildResponse([], [], false);

  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
    const hasSupabaseKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

    // Sem Supabase configurado: usa apenas fontes públicas.
    if (!hasSupabaseUrl || !hasSupabaseKey) {
      let tournaments: any[] = [];
      let outcomes: any[] = [];
      try {
        const result = await collectTournaments();
        tournaments = result.tournaments;
        outcomes = result.outcomes;
      } catch {
        // Ignora erro de scraping; retorna vazio sem quebrar o site.
      }
      return buildResponse(tournaments, outcomes, false);
    }

    // Com Supabase: tenta ler do banco primeiro.
    let supabase: ReturnType<typeof getSupabase>;
    try {
      supabase = getSupabase();
    } catch (supabaseError) {
      console.error("getSupabase falhou:", supabaseError);
      // Fallback para fontes públicas se Supabase não puder ser inicializado.
      let tournaments: any[] = [];
      let outcomes: any[] = [];
      try {
        const result = await collectTournaments();
        tournaments = result.tournaments;
        outcomes = result.outcomes;
      } catch {
        // Ignora.
      }
      return buildResponse(tournaments, outcomes, false);
    }

    if (refresh) {
      try {
        const result = await collectTournaments();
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
        .or("password_status.eq.available,and(password_status.eq.pending,password_available_at.not.is.null),password_status.eq.none,password_status.eq.unknown")
        .order("start_at", { ascending: true });

    let { data, error } = await loadSavedTournaments();
    if (error) {
      console.error("Supabase query error:", error.message);
      // Se o banco falhar, tenta fontes públicas como fallback.
      let tournaments: any[] = [];
      let outcomes: any[] = [];
      try {
        const result = await collectTournaments();
        tournaments = result.tournaments;
        outcomes = result.outcomes;
      } catch {
        // Ignora.
      }
      return buildResponse(tournaments, outcomes, false);
    }

    // Seed vazio do banco a partir de fontes públicas na primeira visita.
    if (!refresh && (!data || data.length === 0)) {
      console.warn("Supabase returned empty data, falling back to public sources");
      try {
        const result = await collectTournaments();
        if (result.tournaments.length > 0) {
          await upsertTournamentsResilient(result.tournaments);
        }
        ({ data, error } = await loadSavedTournaments());
        if (error) {
          console.error("Supabase query error after seed:", error.message);
          return emergencyFallback();
        }
      } catch (seedError) {
        console.error("Falha ao seedar do banco:", seedError);
        return emergencyFallback();
      }
    }

    const tournaments = (data as TournamentRow[])
      .map(toTournament)
      .filter(hasPasswordBeforeStart);

    console.info("Tournaments loaded from Supabase", { count: tournaments.length, refresh });

    return buildResponse(tournaments, [], true);
  } catch (error) {
    console.error("GET /api/tournaments erro inesperado:", error);
    return emergencyFallback();
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const expectedKey = process.env.PUBLISHER_API_KEY;

    if (!expectedKey || authHeader !== `Bearer ${expectedKey}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const {
      room,
      name,
      start_at,
      guaranteed_usd,
      buy_in_usd,
      password,
      password_status,
      password_available_at,
      source_name,
      source_url,
    } = body;

    if (!room || !name) {
      return NextResponse.json({ error: "Missing required fields: room, name" }, { status: 400 });
    }

    const tournament = {
      id: randomUUID(),
      room,
      name,
      start_at: start_at || new Date().toISOString(),
      guaranteed_usd: guaranteed_usd || 0,
      buy_in_usd: buy_in_usd ?? null,
      password: password || null,
      password_status: password_status || (password ? "available" : "none"),
      password_available_at: password_available_at || null,
      entry_type: "password",
      source_name: source_name || "Auto Discovery",
      source_url: source_url || "",
      updated_at: new Date().toISOString(),
    };

    const { saved, skipped } = await upsertTournamentsResilient([tournament]);
    if (skipped > 0) {
      return NextResponse.json(
        { error: `Torneio ignorado: sala "${room}" não permitida pelo banco.` },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true, id: tournament.id, saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    console.error("POST /api/tournaments falhou:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
