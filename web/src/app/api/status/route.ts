import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lightweight observability endpoint: counts + recent failures.
export async function GET() {
  const now = new Date().toISOString();
  try {
    const supabase = getSupabase();

    const [tournaments, upcoming, sources, quarantined] = await Promise.all([
      supabase.from("tournaments").select("id", { count: "exact", head: true }),
      supabase.from("tournaments").select("id", { count: "exact", head: true }).gte("start_at", now),
      supabase.from("sources").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase
        .from("sources")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .gt("quarantine_until", now),
    ]);

    const queryError = [tournaments, upcoming, sources, quarantined].find(
      (result) => result.error,
    )?.error;
    if (queryError) {
      throw new Error(queryError.message);
    }

    return NextResponse.json({
      ok: true,
      tournaments: tournaments.count ?? 0,
      upcoming: upcoming.count ?? 0,
      activeSources: sources.count ?? 0,
      quarantinedSources: quarantined.count ?? 0,
      time: now,
    });
  } catch (error) {
    console.error("GET /api/status falhou:", error);
    return NextResponse.json({
      ok: false,
      tournaments: 0,
      upcoming: 0,
      activeSources: 0,
      quarantinedSources: 0,
      time: now,
      error: "Status temporariamente indisponível.",
    });
  }
}