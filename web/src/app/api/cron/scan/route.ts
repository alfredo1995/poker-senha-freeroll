import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { collectTournaments, parsePublicTournamentPages } from "@/lib/scraper";
import {
  buildDailyTournamentDigest,
  sendDonationRequest,
  sendTelegramMessage,
  sendTournamentAlert,
  sendPasswordReleaseAlert,
  shouldNotifyTournament,
} from "@/lib/telegram";
import { shouldSendDonationToday } from "@/lib/feedback";
import { getSupabase, upsertTournamentsResilient } from "@/lib/supabase";
import { toTournament, type TournamentRow } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasValidSecret(request: Request) {
  const secret = process.env.SCAN_AUTH_SECRET || process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  // Quando CRON_SECRET está configurado, exige Authorization: Bearer <secret>.
  // O cabeçalho x-vercel-cron: 1 isoladamente NÃO é suficiente para autenticar.
  if (secret) {
    if (!provided) return false;
    const expectedBuffer = Buffer.from(secret);
    const providedBuffer = Buffer.from(provided);
    return (
      expectedBuffer.length === providedBuffer.length &&
      timingSafeEqual(expectedBuffer, providedBuffer)
    );
  }

  return false;
}

function alertLeadMinutes() {
  const parsed = Number(process.env.ALERT_LEAD_MINUTES ?? "120");
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 180) {
    throw new Error("ALERT_LEAD_MINUTES precisa ser um número inteiro entre 1 e 180.");
  }
  return parsed;
}

export async function GET(request: Request) {
  if (!process.env.SCAN_AUTH_SECRET && !process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET não está configurado." },
      { status: 503 },
    );
  }
  if (!hasValidSecret(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const params = new URL(request.url).searchParams;
    if (params.get("telegramDiagnostic") === "1") {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return NextResponse.json({ error: "TELEGRAM_BOT_TOKEN ausente." }, { status: 503 });
      const base = `https://api.telegram.org/bot${token}`;
      const chatId = process.env.TELEGRAM_CHAT_ID;
      const [me, chat, webhook] = await Promise.all([
        fetch(`${base}/getMe`, { signal: AbortSignal.timeout(10_000) }).then((response) => response.json()),
        chatId ? fetch(`${base}/getChat?${new URLSearchParams({ chat_id: chatId })}`, { signal: AbortSignal.timeout(10_000) }).then((response) => response.json()) : null,
        fetch(`${base}/getWebhookInfo`, { signal: AbortSignal.timeout(10_000) }).then((response) => response.json()),
      ]);
      const ok = Boolean(me.ok && chat?.ok);
      return NextResponse.json({ ok, botConnected: Boolean(me.ok), channelConnected: Boolean(chat?.ok), webhookConfigured: Boolean(webhook.result?.url) }, { status: ok ? 200 : 503 });
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    const telegramConfigOk = Boolean(token && chatId);
    const alertsOnly = params.get("alertsOnly") === "1";

    const supabase = getSupabase();
    const { tournaments: scraped, outcomes } = alertsOnly
      ? { tournaments: [], outcomes: [] }
      : await collectTournaments();
    const { saved, skipped } = await upsertTournamentsResilient(scraped);
    if (!telegramConfigOk) return NextResponse.json({ collected: scraped.length, saved, skipped, telegramConfigOk }, { status: 503 });
    const lead = alertLeadMinutes();

    const now = Date.now();
    const from = new Date(now).toISOString();
    const until = new Date(now + lead * 60_000).toISOString();
    const todayParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(now));
    const today = Object.fromEntries(todayParts.map(({ type, value }) => [type, value]));
    const dayStart = new Date(`${today.year}-${today.month}-${today.day}T00:00:00-03:00`).toISOString();
    const dayEnd = new Date(Date.parse(dayStart) + 24 * 60 * 60_000).toISOString();
    const { data: todayRows, error: todayError } = alertsOnly ? { data: [], error: null } : await supabase
      .from("tournaments")
      .select(
        "id, room, name, start_at, open_entry_confirmed, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url, updated_at",
      )
      .gt("start_at", until)
      .gte("start_at", dayStart)
      .lt("start_at", dayEnd)
      .or("password_status.eq.available,and(password_status.eq.pending,password_available_at.not.is.null),password_status.eq.none")
      .order("start_at", { ascending: true });
    if (todayError) throw new Error(`Falha ao montar agenda diária: ${todayError.message}`);

    let dailySent = 0;
    let dailyFailed = 0;
    const dailyErrors: string[] = [];
    const dailyClaims: { row: TournamentRow; claimId: string }[] = [];
    for (const row of (todayRows as TournamentRow[]).filter((item) => shouldNotifyTournament(toTournament(item)))) {
      const { data: claim, error: claimError } = await supabase
        .from("alert_deliveries")
        .insert({ tournament_id: row.id, lead_minutes: 0, status: "pending", included_password: Boolean(toTournament(row).password) })
        .select("id")
        .maybeSingle();
      if (claimError?.code === "23505") continue;
      if (claimError || !claim) {
        dailyFailed += 1;
        console.error("NÃ£o foi possÃ­vel reservar item da agenda diária:", claimError);
        continue;
      }
      dailyClaims.push({ row, claimId: claim.id });
    }

    const dailyChunks = buildDailyTournamentDigest(dailyClaims.map(({ row }) => toTournament(row)));
    for (const chunk of dailyChunks) {
      const chunkClaims = dailyClaims.filter(({ row }) => chunk.tournamentIds.includes(row.id));
      const claimIds = chunkClaims.map(({ claimId }) => claimId);
      try {
        const messageId = await sendTelegramMessage(chunk.text);
        const { error: updateError } = await supabase
          .from("alert_deliveries")
          .update({ status: "sent", sent_at: new Date().toISOString(), telegram_message_id: messageId })
          .in("id", claimIds);
        if (updateError) {
          dailyFailed += chunkClaims.length;
          console.error("Agenda diária enviada, mas falhou ao gravar a entrega:", updateError);
          continue;
        }
        dailySent += chunkClaims.length;
      } catch (error) {
        dailyFailed += chunkClaims.length;
        dailyErrors.push(error instanceof Error ? error.message.slice(0, 300) : "Falha desconhecida ao enviar ao Telegram.");
        const { error: deleteError } = await supabase
          .from("alert_deliveries")
          .delete()
          .in("id", claimIds);
        if (deleteError) console.error("Falha ao liberar itens da agenda diária:", deleteError);
        console.error("Falha ao enviar agenda diária do Telegram:", error);
      }
    }

    const { data: passwordReleaseRows, error: passwordReleaseError } = await supabase
      .from("tournaments")
      .select(
        "id, room, name, start_at, open_entry_confirmed, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url, updated_at",
      )
      .gte("start_at", new Date(now).toISOString())
      .lte("start_at", new Date(now + 24 * 60 * 60_000).toISOString())
      .eq("password_status", "available")
      .order("start_at", { ascending: true });
    if (passwordReleaseError) throw new Error(`Falha ao procurar senhas liberadas: ${passwordReleaseError.message}`);

    let passwordAlertsSent = 0;
    let passwordAlertsFailed = 0;
    const releasedIds = (passwordReleaseRows as TournamentRow[]).map((row) => row.id);
    const missingPassword = new Set<string>();
    const sentWithPassword = new Set<string>();
    const sentReminder = new Set<string>();
    for (let offset = 0; offset < releasedIds.length; offset += 40) {
      const { data: deliveries, error } = await supabase.from("alert_deliveries")
        .select("tournament_id, included_password, lead_minutes").eq("status", "sent")
        .in("tournament_id", releasedIds.slice(offset, offset + 40));
      if (error) throw error;
      for (const delivery of deliveries ?? []) {
        if (delivery.included_password === false) missingPassword.add(delivery.tournament_id);
        if (delivery.included_password === true) sentWithPassword.add(delivery.tournament_id);
        if (delivery.lead_minutes === lead) sentReminder.add(delivery.tournament_id);
      }
    }
    for (const row of (passwordReleaseRows as TournamentRow[])) {
      const tournament = toTournament(row);
      if (!tournament.password || !shouldNotifyTournament(tournament) || !missingPassword.has(row.id) || sentWithPassword.has(row.id)) continue;
      // A reminder that is due will include the newly available password.
      if (Date.parse(row.start_at ?? "") <= Date.parse(until) && !sentReminder.has(row.id)) continue;
      
      const { data: claim, error: claimError } = await supabase
        .from("alert_deliveries")
        .insert({
          tournament_id: tournament.id,
          lead_minutes: -1,
          status: "pending",
          included_password: true,
        })
        .select("id")
        .maybeSingle();

      if (claimError?.code === "23505") continue;
      if (claimError || !claim) {
        passwordAlertsFailed += 1;
        console.error("Não foi possível reservar alerta de senha:", claimError);
        continue;
      }

      try {
        const messageId = await sendPasswordReleaseAlert(tournament);
        const { error: updateError } = await supabase
          .from("alert_deliveries")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            telegram_message_id: messageId,
          })
          .eq("id", claim.id);
        if (updateError) {
          passwordAlertsFailed += 1;
          console.error("Alerta de senha enviado, mas falhou ao gravar a entrega:", updateError);
          continue;
        }
        passwordAlertsSent += 1;
      } catch (error) {
        passwordAlertsFailed += 1;
        const { error: deleteError } = await supabase
          .from("alert_deliveries")
          .delete()
          .eq("id", claim.id);
        if (deleteError) {
          console.error("Falha ao liberar a reserva do alerta de senha:", deleteError);
        }
        console.error(`Falha ao enviar alerta de senha para ${tournament.id}:`, error);
      }
    }

    // Catch up on still-upcoming reminders after a late or missed run.
    const { data, error } = await supabase
      .from("tournaments")
      .select(
        "id, room, name, start_at, open_entry_confirmed, guaranteed_usd, buy_in_usd, password, password_status, password_available_at, entry_type, source_name, source_url, updated_at",
      )
      .gte("start_at", from)
      .lte("start_at", until)
      .or("password_status.eq.available,and(password_status.eq.pending,password_available_at.not.is.null),password_status.eq.none")
      .order("start_at", { ascending: true });
    if (error) throw new Error(`Falha ao procurar torneios próximos: ${error.message}`);

    let sent = 0;
    let failed = 0;
    for (const row of (data as TournamentRow[]).filter((item) => shouldNotifyTournament(toTournament(item)))) {
      const tournament = toTournament(row);
      const { data: claim, error: claimError } = await supabase
        .from("alert_deliveries")
        .insert({
          tournament_id: tournament.id,
          lead_minutes: lead,
          status: "pending",
          included_password: Boolean(tournament.password),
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
          failed += 1;
          console.error("Alerta enviado, mas falhou ao gravar a entrega:", updateError);
          continue;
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

    // Daily donation request to the Telegram channel (once per day, best-effort).
    let donationRequested = false;
    try {
      if (!alertsOnly && await shouldSendDonationToday()) {
        await sendDonationRequest();
        donationRequested = true;
      }
    } catch (error) {
      console.error("Falha ao enviar pedido de doação:", error);
    }

    return NextResponse.json({
      collected: scraped.length,
      saved,
      skipped,
      leadMinutes: lead,
      alertsOnly,
      sourcesFailed: sourceFailures.length,
      dailyTournamentsSent: dailySent,
      dailyTournamentsFailed: dailyFailed,
      dailyErrors,
      alertsSent: sent,
      alertsFailed: failed,
      passwordAlertsSent,
      passwordAlertsFailed,
      donationRequested,
      telegramConfigOk,
      telegramFailures: [...dailyErrors, ...(failed > 0 ? [`${failed} alerta(s) falharam (ver logs)`] : [])],
    }, { status: dailyFailed || failed || passwordAlertsFailed ? 502 : 200 });
  } catch (error) {
    console.error("GET /api/cron/scan falhou:", error);
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!hasValidSecret(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    if (new URL(request.url).searchParams.get("telegramTest") === "1") {
      const messageId = await sendTelegramMessage("[TESTE] SENHA FREEROLL POKER — verificação de entrega do Telegram.");
      return NextResponse.json({ ok: true, messageId });
    }
    const raw = await request.text();
    if (raw.length > 6_000_000) {
      return NextResponse.json({ error: "Carga de páginas acima do limite." }, { status: 413 });
    }
    const payload = JSON.parse(raw) as { pages?: unknown };
    if (!Array.isArray(payload.pages) || payload.pages.length > 20) {
      return NextResponse.json({ error: "Lista de páginas inválida." }, { status: 400 });
    }
    const pages = payload.pages.filter(
      (page): page is { url: string; html: string } =>
        Boolean(page) &&
        typeof page === "object" &&
        typeof (page as { url?: unknown }).url === "string" &&
        typeof (page as { html?: unknown }).html === "string" &&
        ((page as { url: string }).url.startsWith("https://freerollpass.com/pt") ||
          (page as { url: string }).url === "https://freerollpass.com/yapoker" ||
          (page as { url: string }).url === "https://freerollpass.com/betonlinepoker" ||
          (page as { url: string }).url === "https://freerollpass.com/tigergaming" ||
          (page as { url: string }).url === "https://freerollsdb.com/poker-freeroll-passwords" ||
          (page as { url: string }).url === "https://freeroll.today/redstar-poker-freeroll-passwords/" ||
          (page as { url: string }).url === "https://freeroll.today/pokerking-freeroll-passwords/" ||
          (page as { url: string }).url === "https://www.freerolltracker.com/" ||
          (page as { url: string }).url === "https://cardmates.com.br/freerolls/cardmates" ||
          (page as { url: string }).url === "https://cardmates.com.br/freerolls/pokerstars" ||
          (page as { url: string }).url === "https://gipsyteam.com.br/freerolls" ||
          (page as { url: string }).url === "https://www.gipsyteam.com.br/salas-de-poker/freerolls" ||
          (page as { url: string }).url === "https://freerollpasswords.com/" ||
          (page as { url: string }).url === "https://pokerfreerollpasswords.com/pt-br/" ||
          (page as { url: string }).url === "https://coinpoker.com/promotions/" ||
          (page as { url: string }).url === "https://playfreerolls.com/rooms/coinpoker" ||
          (page as { url: string }).url === "https://findpokertournaments.com/freerolls/coinpoker-level-up/" ||
          (page as { url: string }).url === "https://t.me/s/GGPokerEdge" ||
          (page as { url: string }).url === "https://t.me/s/Poker_Freeroll_Passwords" ||
          (page as { url: string }).url === "https://t.me/s/freeroll" ||
          (page as { url: string }).url === "https://www.cardschat.com/pt/" ||
          (page as { url: string }).url === "https://www.cardschat.com/poker/cardschat-freerolls/" ||
          (page as { url: string }).url === "https://freeroll.today/") &&
        (page as { html: string }).html.length <= 800_000,
    );
    const { tournaments, outcomes } = await parsePublicTournamentPages(pages);
    let imported = 0;
    if (tournaments.length > 0) {
      const result = await upsertTournamentsResilient(tournaments);
      imported = result.saved;
    }
    return NextResponse.json({ imported, pages: outcomes.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro inesperado.";
    console.error("POST /api/cron/scan falhou:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
