import { NextResponse } from "next/server";
import { collectTournaments } from "@/lib/scraper";
import { getSupabase } from "@/lib/supabase";
import { toTournament, type TournamentRow } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const supabase = getSupabase();
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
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
    const { data, error } = await supabase
      .from("tournaments")
      .select(
        "id, room, name, start_at, guaranteed_usd, password, password_status, source_name, source_url, updated_at",
      )
      .gte("start_at", new Date(now.getTime() - 10 * 60_000).toISOString())
      .lte("start_at", new Date(now.getTime() + 14 * 86_400_000).toISOString())
      .order("start_at", { ascending: true });

    if (error) throw new Error(`Falha ao consultar torneios: ${error.message}`);
    const tournaments = (data as TournamentRow[]).map(toTournament);

    return NextResponse.json(
      { tournaments, sourceOutcomes },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    console.error("GET /api/tournaments falhou:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
