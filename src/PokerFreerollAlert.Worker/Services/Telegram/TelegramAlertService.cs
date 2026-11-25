using System.Net;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PokerFreerollAlert.Worker.Domain;
using PokerFreerollAlert.Worker.Options;
using Telegram.Bot;
using Telegram.Bot.Types.Enums;
using Telegram.Bot.Types.ReplyMarkups;

namespace PokerFreerollAlert.Worker.Services.Telegram;

public interface ITelegramAlertService
{
    Task<long?> SendFreerollAlertAsync(FreerollTournament tournament, int leadMinutes, CancellationToken ct);
}

public sealed class TelegramAlertService(
    IOptions<TelegramOptions> telegramOptions,
    IOptions<MonitorOptions> monitorOptions,
    ILogger<TelegramAlertService> logger) : ITelegramAlertService
{
    private readonly TelegramOptions _telegram = telegramOptions.Value;
    private readonly MonitorOptions _monitor = monitorOptions.Value;

    public async Task<long?> SendFreerollAlertAsync(
        FreerollTournament tournament,
        int leadMinutes,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_telegram.BotToken) || string.IsNullOrWhiteSpace(_telegram.ChatId))
        {
            logger.LogWarning("BotToken ou ChatId do Telegram não configurado. Alerta simulado em log: {Room} - {Name}",
                tournament.Room, tournament.Name);
            return null;
        }

        var tz = ResolveTimeZone(_monitor.TimezoneId);
        var localStart = TimeZoneInfo.ConvertTime(tournament.StartUtc, tz);
        var isQuiet = IsQuietHour(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, tz));

        var roomLabel = WebUtility.HtmlEncode(tournament.Room.ToString());
        var nameLabel = WebUtility.HtmlEncode(tournament.Name);
        var passLabel = tournament.PasswordProtected
            ? $"Protegido ({WebUtility.HtmlEncode(tournament.PasswordHint ?? "ver lobby")})"
            : "Aberto (sem senha)";
        var sourceLabel = tournament.SourceMode == CollectionMode.McpDesktop
            ? "MCP Desktop"
            : "Feed HTTP";

        var message = $"""
            <b>Alerta de Freeroll — {roomLabel}</b>
            <b>{nameLabel}</b>

            Início: <code>{localStart:dd/MM HH:mm}</code> (em {leadMinutes} min)
            Premiação GTD: <b>${tournament.GuaranteedUsd:N0}</b>
            Late Reg: {tournament.LateRegMinutes} min
            Acesso: {passLabel}
            Coleta: {sourceLabel}
            """;

        InlineKeyboardMarkup? markup = null;
        if (!string.IsNullOrWhiteSpace(tournament.LobbyUrl) && Uri.TryCreate(tournament.LobbyUrl, UriKind.Absolute, out _))
        {
            markup = new InlineKeyboardMarkup(
                InlineKeyboardButton.WithUrl("Abrir Grade da Sala", tournament.LobbyUrl));
        }

        var bot = new TelegramBotClient(_telegram.BotToken);
        var sent = await bot.SendMessage(
            chatId: _telegram.ChatId,
            text: message,
            parseMode: ParseMode.Html,
            disableNotification: isQuiet && _telegram.DisableNotificationDuringQuietHours,
            replyMarkup: markup,
            cancellationToken: ct);

        logger.LogInformation("Alerta Telegram enviado ({MessageId}) para {Room}: {Name}",
            sent.MessageId, tournament.Room, tournament.Name);

        return sent.MessageId;
    }

    private bool IsQuietHour(DateTimeOffset localNow)
    {
        if (!_monitor.QuietHours.Enabled) return false;
        if (!TimeOnly.TryParse(_monitor.QuietHours.Start, out var start) ||
            !TimeOnly.TryParse(_monitor.QuietHours.End, out var end))
        {
            return false;
        }

        var current = TimeOnly.FromDateTime(localNow.DateTime);
        return start <= end
            ? current >= start && current <= end
            : current >= start || current <= end;
    }

    private static TimeZoneInfo ResolveTimeZone(string tzId)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(tzId);
        }
        catch
        {
            return TimeZoneInfo.Utc;
        }
    }
}
