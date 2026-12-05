import { NextResponse } from "next/server";
import { collectTournaments } from "@/lib/scraper";
import { getSupabase, upsertTournamentsResilient } from "@/lib/supabase";
import { hasPasswordBeforeStart, LATE_REG_WINDOW_MS } from "@/lib/tournament-status";
import { toTournament, type TournamentRow } from "@/lib/types";
import { randomUUID } from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
    const hasSupabaseKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

    if (!hasSupabaseUrl && !hasSupabaseKey) {
      const { tournaments, outcomes } = await collectTournaments();
      return NextResponse.json(
        {
          tournaments: tournaments.filter((tournament) => hasPasswordBeforeStart({
            startAt: tournament.start_at,
            password: tournament.password,
            passwordStatus: tournament.password_status,
            passwordAvailableAt: tournament.password_available_at,
          })).map((tournament) => ({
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
          persistenceEnabled: false,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const supabase = getSupabase();
    let sourceOutcomes:
      | Awaited<ReturnType<typeof collectTournaments>>["outcomes"]
      | undefined;

    if (refresh) {
      const result = await collectTournaments();
      sourceOutcomes = result.outcomes;

      if (result.tournaments.length > 0) {
        await upsertTournamentsResilient(result.tournaments);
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
      console.error("Supabase query error:", { message: error.message, code: error.code, details: error.details, hint: error.hint });
      throw new Error(`Falha ao consultar torneios: ${error.message}`);
    }

    // Seed an empty database from public sources on the first page visit.
    if (!refresh && (!data || data.length === 0)) {
      console.warn("Supabase returned empty data, falling back to public sources");
      const result = await collectTournaments();
      sourceOutcomes = result.outcomes;
      if (result.tournaments.length > 0) {
        await upsertTournamentsResilient(result.tournaments);
      }
      ({ data, error } = await loadSavedTournaments());
      if (error) {
        console.error("Supabase query error after seed:", { message: error.message, code: error.code, details: error.details, hint: error.hint });
        throw new Error(`Falha ao consultar torneios após seed: ${error.message}`);
      }
    }

    const tournaments = (data as TournamentRow[])
      .map(toTournament)
      .filter(hasPasswordBeforeStart);

    console.info("Tournaments loaded from Supabase", { count: tournaments.length, refresh });

    return NextResponse.json(
      { tournaments, sourceOutcomes, persistenceEnabled: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    console.error("GET /api/tournaments falhou:", error);
    return NextResponse.json({ error: message }, { status: 500 });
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
