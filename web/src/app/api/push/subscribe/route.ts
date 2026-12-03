import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PushSubscriptionInput {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
  rooms?: string[];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PushSubscriptionInput;
    if (!body.endpoint || typeof body.endpoint !== "string") {
      return NextResponse.json({ error: "endpoint ausente." }, { status: 400 });
    }

    const supabase = getSupabase();
    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        endpoint: body.endpoint,
        p256dh: body.keys?.p256dh ?? null,
        auth: body.keys?.auth ?? null,
        rooms: Array.isArray(body.rooms) ? body.rooms : [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );

    if (error) {
      // Table may not be migrated yet — fail soft so the UI never breaks.
      console.error("push_subscriptions upsert failed:", error.message);
      return NextResponse.json({ ok: true, stored: false });
    }
    return NextResponse.json({ ok: true, stored: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}