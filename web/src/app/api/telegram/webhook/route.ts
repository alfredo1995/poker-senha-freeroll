import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { sendTelegramMessageTo, buildDonationRequestText } from "@/lib/telegram";
import { POKER_ROOMS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
}

const DONATION_URL = `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://senha-freeroll-poker.vercel.app"}/#apoiar`;
const VALID_ROOMS = new Set<string>(POKER_ROOMS);

function helpText() {
  return [
    "🤖 SENHA FREEROLL POKER — Comandos:",
    "/rooms <salas> — ex.: /rooms ACR GGPoker PokerStars (separe por espaço)",
    "/rooms limpar — volta a receber todas as salas",
    "/donate — apoiar o projeto via PIX",
    "/premium — assinatura recorrente e benefícios",
    "/help — esta mensagem",
  ].join("\n");
}

async function saveRooms(chatId: string, rooms: string[]) {
  const supabase = getSupabase();
  const { error } = await supabase.from("telegram_subscriptions").upsert(
    { chat_id: chatId, rooms, updated_at: new Date().toISOString() },
    { onConflict: "chat_id" },
  );
  return !error;
}

export async function POST(request: Request) {
  try {
    const update = (await request.json()) as TelegramUpdate;
    const chatId = update.message?.chat?.id;
    const text = (update.message?.text ?? "").trim();
    if (chatId === undefined || !text) {
      return NextResponse.json({ ok: true });
    }
    const chat = String(chatId);
    const [command, ...rest] = text.split(/\s+/);
    const arg = rest.join(" ").trim();

    switch (command.toLowerCase()) {
      case "/start":
        await sendTelegramMessageTo(chat, `Bem-vindo ao SENHA FREEROLL POKER!\n${helpText()}\n\n${buildDonationRequestText()}`);
        break;
      case "/help":
        await sendTelegramMessageTo(chat, helpText());
        break;
      case "/donate":
        await sendTelegramMessageTo(chat, buildDonationRequestText());
        break;
      case "/premium":
        await sendTelegramMessageTo(
          chat,
          [
            "💎 Apoie o projeto como Premium!",
            "Sua doação recorrente via PIX mantém os alertas 24/7 e dá acesso a alertas por sala.",
            `👉 Gerar PIX: ${DONATION_URL}`,
          ].join("\n"),
        );
        break;
      case "/rooms": {
        if (!arg || arg.toLowerCase() === "limpar" || arg.toLowerCase() === "clear") {
          await saveRooms(chat, []);
          await sendTelegramMessageTo(chat, "Pronto! Você voltou a receber alertas de todas as salas.");
          break;
        }
        const requested = arg.split(/[,\s]+/).filter(Boolean);
        const valid = requested.filter((room) => VALID_ROOMS.has(room));
        if (valid.length === 0) {
          await sendTelegramMessageTo(chat, `Não reconheci as salas. Use: ${[...VALID_ROOMS].join(", ")}`);
          break;
        }
        await saveRooms(chat, valid);
        await sendTelegramMessageTo(chat, `Salvas: ${valid.join(", ")}. Alertas filtrados por essas salas.`);
        break;
      }
      default:
        await sendTelegramMessageTo(chat, helpText());
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("telegram webhook failed:", error);
    return NextResponse.json({ ok: true });
  }
}