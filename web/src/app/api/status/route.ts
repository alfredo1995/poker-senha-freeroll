import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lightweight observability endpoint: counts + recent failures.
export async function GET() {
  try {
    const supabase = getSupabase();
    const now = new Date().toISOString();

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

    return NextResponse.json({
      ok: true,
      tournaments: tournaments.count ?? 0,
      upcoming: upcoming.count ?? 0,
      activeSources: sources.count ?? 0,
      quarantinedSources: quarantined.count ?? 0,
      time: now,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "status failed" },
      { status: 500 },
    );
  }
}