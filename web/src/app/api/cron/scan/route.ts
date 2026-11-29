import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { collectTournaments } from "@/lib/scraper";
import { sendTournamentAlert } from "@/lib/telegram";
import { getSupabase } from "@/lib/supabase";
import { toTournament, type TournamentRow } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasValidSecret(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!secret || !provided) return false;
  const expectedBuffer = Buffer.from(secret);
  const providedBuffer = Buffer.from(provided);
  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function alertLeadMinutes() {
  const parsed = Number(process.env.ALERT_LEAD_MINUTES ?? "10");
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 180) {
    throw new Error("ALERT_LEAD_MINUTES precisa ser um número inteiro entre 1 e 180.");
  }
  return parsed;
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET não está configurado." },
      { status: 503 },
    );
  }
  if (!hasValidSecret(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const lead = alertLeadMinutes();
    const supabase = getSupabase();
    const { tournaments: scraped, outcomes } = await collectTournaments();

    if (scraped.length > 0) {
      const { error } = await supabase
        .from("tournaments")
        .upsert(scraped, { onConflict: "id" });
      if (error) throw new Error(`Falha ao salvar torneios: ${error.message}`);
    }

    const now = Date.now();
    // GitHub Actions scans every five minutes, so use an eight-minute window
    // around the target lead time to avoid missing starts between runs.
    const from = new Date(now + Math.max(1, lead - 4) * 60_000).toISOString();
    const until = new Date(now + (lead + 4) * 60_000).toISOString();
    const { data, error } = await supabase
      .from("tournaments")
      .select(
        "id, room, name, start_at, guaranteed_usd, password, password_status, password_available_at, source_name, source_url, updated_at",
      )
      .gte("start_at", from)
      .lte("start_at", until)
      .order("start_at", { ascending: true });
    if (error) throw new Error(`Falha ao procurar torneios próximos: ${error.message}`);

    let sent = 0;
    let failed = 0;
    for (const row of (data as TournamentRow[])) {
      const tournament = toTournament(row);
      const { data: claim, error: claimError } = await supabase
        .from("alert_deliveries")
        .insert({
          tournament_id: tournament.id,
          lead_minutes: lead,
          status: "pending",
        })
        .select("id")
        .maybeSingle();

      if (claimError?.code === "23505") continue;
      if (claimError || !claim) {
        failed += 1;
        console.error("Não foi possível reservar o alerta:", claimError);
        continue;
      }

      try {
        const messageId = await sendTournamentAlert(tournament, lead);
        const { error: updateError } = await supabase
          .from("alert_deliveries")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            telegram_message_id: messageId,
          })
          .eq("id", claim.id);
        if (updateError) {
          throw new Error(`Alerta enviado, mas não foi possível salvar o status: ${updateError.message}`);
        }
        sent += 1;
      } catch (error) {
        failed += 1;
        const { error: deleteError } = await supabase
          .from("alert_deliveries")
          .delete()
          .eq("id", claim.id);
        if (deleteError) {
          console.error("Falha ao liberar a reserva do alerta:", deleteError);
        }
        console.error(`Falha ao enviar alerta para ${tournament.id}:`, error);
      }
    }

    const sourceFailures = outcomes.filter((outcome) => outcome.error);
    if (sourceFailures.length > 0) {
      console.warn("Algumas fontes de freeroll falharam:", sourceFailures);
    }

    return NextResponse.json({
      collected: scraped.length,
      sourcesFailed: sourceFailures.length,
      alertsSent: sent,
      alertsFailed: failed,
    });
  } catch (error) {
    console.error("GET /api/cron/scan falhou:", error);
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
