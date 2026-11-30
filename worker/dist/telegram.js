"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendFreerollAlert = sendFreerollAlert;
const telegraf_1 = require("telegraf");
const config_js_1 = require("./config.js");
const logger_js_1 = require("./logger.js");
const types_js_1 = require("./types.js");
const telegramLogger = logger_js_1.logger.child({ component: "telegram" });
let bot = null;
function getBot() {
    if (!bot) {
        bot = new telegraf_1.Telegram(config_js_1.config.telegram.botToken);
    }
    return bot;
}
function resolveTimeZone(tzId) {
    try {
        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: tzId,
            hour: "2-digit",
            minute: "2-digit",
            day: "2-digit",
            month: "2-digit",
            hour12: false,
        });
    }
    catch {
        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: "UTC",
            hour: "2-digit",
            minute: "2-digit",
            day: "2-digit",
            month: "2-digit",
            hour12: false,
        });
    }
}
function isQuietHour(now, tzFormatter) {
    if (!config_js_1.config.quietHours.enabled)
        return false;
    const [startHour, startMin] = config_js_1.config.quietHours.start.split(":").map(Number);
    const [endHour, endMin] = config_js_1.config.quietHours.end.split(":").map(Number);
    const parts = tzFormatter.formatToParts(now);
    const hour = Number(parts.find(p => p.type === "hour")?.value ?? "0");
    const minute = Number(parts.find(p => p.type === "minute")?.value ?? "0");
    const currentMinutes = hour * 60 + minute;
    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;
    if (startMinutes <= endMinutes) {
        return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    }
    else {
        return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }
}
function formatLocalTime(date, tzFormatter) {
    return tzFormatter.format(date).replace(",", "");
}
function htmlEncode(text) {
    return text
        .replace(/&/g, "\u0026amp;")
        .replace(/</g, "\u0026lt;")
        .replace(/>/g, "\u0026gt;")
        .replace(/"/g, "\u0026quot;")
        .replace(/'/g, "\u0026#39;");
}
async function sendFreerollAlert(tournament, leadMinutes, signal) {
    if (!config_js_1.config.telegram.botToken || !config_js_1.config.telegram.chatId) {
        telegramLogger.warn({ room: tournament.room, name: tournament.name }, "BotToken or ChatId not configured. Simulating alert in log.");
        return null;
    }
    const tzFormatter = resolveTimeZone(config_js_1.config.timezone);
    const now = new Date();
    const localStart = formatLocalTime(tournament.startUtc, tzFormatter);
    const quiet = isQuietHour(now, tzFormatter);
    const roomLabel = htmlEncode(tournament.room);
    const nameLabel = htmlEncode(tournament.name);
    const passLabel = tournament.passwordProtected
        ? `Protegido (${htmlEncode(tournament.passwordHint ?? "ver lobby")})`
        : "Aberto (sem senha)";
    const sourceLabel = tournament.sourceMode === types_js_1.CollectionMode.McpDesktop ? "MCP Desktop" : "Feed HTTP";
    const message = `<b>Alerta de Freeroll \u2014 ${roomLabel}</b>
<b>${nameLabel}</b>

In\u00edcio: <code>${localStart}</code> (em ${leadMinutes} min)
Premia\u00e7\u00e3o GTD: <b>$${tournament.guaranteedUsd.toLocaleString()}</b>
Late Reg: ${tournament.lateRegMinutes ?? 30} min
Acesso: ${passLabel}
Coleta: ${sourceLabel}`;
    const telegram = getBot();
    const extra = {
        parse_mode: "HTML",
        disable_notification: quiet && true,
    };
    if (tournament.lobbyUrl) {
        try {
            new URL(tournament.lobbyUrl);
            extra.reply_markup = {
                inline_keyboard: [[{ text: "Abrir Grade da Sala", url: tournament.lobbyUrl }]],
            };
        }
        catch {
            // Invalid URL, skip button
        }
    }
    try {
        const sent = await telegram.sendMessage(config_js_1.config.telegram.chatId, message, extra);
        telegramLogger.info({ messageId: sent.message_id, room: tournament.room, name: tournament.name }, "Telegram alert sent");
        return sent.message_id;
    }
    catch (error) {
        telegramLogger.error({ error, room: tournament.room }, "Failed to send Telegram alert");
        throw error;
    }
}
//# sourceMappingURL=telegram.js.map