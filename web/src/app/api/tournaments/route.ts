import { NextResponse } from "next/server";
import { collectTournaments } from "@/lib/scraper";
import { getSupabase } from "@/lib/supabase";
import { hasPasswordBeforeStart, LATE_REG_WINDOW_MS } from "@/lib/tournament-status";
import { toTournament, type TournamentRow } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
        const { error } = await supabase
          .from("tournaments")
          .upsert(result.tournaments, { onConflict: "id" });
        if (error) throw new Error(`Falha ao salvar torneios: ${error.message}`);
      }
    }

    const now = new Date();
    const loadSavedTournaments = () =>
      supabase
        .from("tournaments")
        .select(
          "id, room, name, start_at, guaranteed_usd, password, password_status, password_available_at, source_name, source_url, updated_at",
        )
        .gte("start_at", new Date(now.getTime() - LATE_REG_WINDOW_MS).toISOString())
        .gte("guaranteed_usd", 50)
        .or("password_status.eq.available,and(password_status.eq.pending,password_available_at.not.is.null)")
        .lte("start_at", new Date(now.getTime() + 14 * 86_400_000).toISOString())
        .order("start_at", { ascending: true });

    let { data, error } = await loadSavedTournaments();
    if (error) throw new Error(`Falha ao consultar torneios: ${error.message}`);

    // Seed an empty database from public sources on the first page visit.
    if (!refresh && (!data || data.length === 0)) {
      const result = await collectTournaments();
      sourceOutcomes = result.outcomes;
      if (result.tournaments.length > 0) {
        const { error: saveError } = await supabase
          .from("tournaments")
          .upsert(result.tournaments, { onConflict: "id" });
        if (saveError) throw new Error(`Falha ao salvar torneios: ${saveError.message}`);
      }
      ({ data, error } = await loadSavedTournaments());
    }

    if (error) throw new Error(`Falha ao consultar torneios: ${error.message}`);
    const tournaments = (data as TournamentRow[])
      .map(toTournament)
      .filter(hasPasswordBeforeStart);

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
