import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
      url,
      domain,
      source_type,
      discovery_origin,
      relevance_score,
      check_interval_minutes,
      metadata,
    } = body;

    if (!url || !domain || !discovery_origin) {
      return NextResponse.json(
        { error: "Missing required fields: url, domain, discovery_origin" },
        { status: 400 },
      );
    }

    const supabase = getSupabase();

    const now = new Date().toISOString();
    const nextCheck = new Date(
      Date.now() + (check_interval_minutes ?? 60) * 60 * 1000,
    ).toISOString();

    const { data, error } = await supabase
      .from("discovered_sources")
      .upsert(
        {
          url,
          domain,
          source_type: source_type ?? "web",
          discovery_origin,
          relevance_score: relevance_score ?? 0,
          status: "active",
          last_checked_at: null,
          next_check_at: nextCheck,
          check_interval_minutes: check_interval_minutes ?? 60,
          failure_count: 0,
          metadata: metadata ?? {},
          updated_at: now,
        },
        { onConflict: "url" },
      )
      .select()
      .single();

    if (error) {
      console.error("Failed to upsert discovered source:", error);
      return NextResponse.json(
        { success: false, error: "Armazenamento de fontes temporariamente indisponível." },
        { status: 503 },
      );
    }

    return NextResponse.json({
      success: true,
      id: data.id,
      url: data.url,
      status: data.status,
    });
  } catch (error) {
    console.error("POST /api/discovered-sources falhou:", error);
    return NextResponse.json(
      { success: false, error: "Armazenamento de fontes temporariamente indisponível." },
      { status: 503 },
    );
  }
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const expectedKey = process.env.PUBLISHER_API_KEY;
    if (!expectedKey || authHeader !== `Bearer ${expectedKey}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from("discovered_sources")
      .select("*")
      .eq("status", "active")
      .lte("next_check_at", now)
      .order("relevance_score", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Failed to get discovered sources:", error);
      return NextResponse.json({ sources: [], persistenceEnabled: false });
    }

    return NextResponse.json({ sources: data ?? [], persistenceEnabled: true });
  } catch (error) {
    console.error("GET /api/discovered-sources falhou:", error);
    return NextResponse.json({ sources: [], persistenceEnabled: false });
  }
}
