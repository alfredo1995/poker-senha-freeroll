using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using AngleSharp.Html.Parser;
using Microsoft.Extensions.Logging;
using PokerFreerollAlert.Worker.Domain;
using PokerFreerollAlert.Worker.Options;
using PokerFreerollAlert.Worker.Services.Mcp;

namespace PokerFreerollAlert.Worker.Services.Providers;

public abstract partial class BaseHybridRoomProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger logger) : ITournamentProvider
{
    public abstract PokerRoom Room { get; }

    public async Task<IReadOnlyList<FreerollTournament>> FetchUpcomingFreerollsAsync(
        RoomMonitorOptions roomConfig,
        CancellationToken ct)
    {
        if (string.Equals(roomConfig.CollectionMode, "McpDesktop", StringComparison.OrdinalIgnoreCase))
        {
            return await FetchViaMcpAsync(roomConfig, ct);
        }

        try
        {
            var httpItems = await FetchViaHttpAsync(roomConfig, ct);
            if (httpItems.Count > 0)
            {
                return httpItems;
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Falha na coleta HTTP para {Room}. Tentando fallback MCP se habilitado.", Room);
        }

        return mcpClient.IsEnabled
            ? await FetchViaMcpAsync(roomConfig, ct)
            : [];
    }

    protected virtual async Task<IReadOnlyList<FreerollTournament>> FetchViaHttpAsync(
        RoomMonitorOptions roomConfig,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(roomConfig.FeedUrl))
        {
            return [];
        }

        var client = httpClientFactory.CreateClient("PokerFeed");
        using var response = await client.GetAsync(roomConfig.FeedUrl, ct);
        response.EnsureSuccessStatusCode();

        var html = await response.Content.ReadAsStringAsync(ct);
        var parser = new HtmlParser();
        var doc = await parser.ParseDocumentAsync(html, ct);

        var results = new List<FreerollTournament>();
        var rows = doc.QuerySelectorAll("tr, .tournament-row, [data-tournament]");

        foreach (var row in rows)
        {
            var text = Regex.Replace(row.TextContent ?? string.Empty, @"\s+", " ").Trim();
            if (!text.Contains("freeroll", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (TryParseFreerollLine(text, roomConfig.FeedUrl, CollectionMode.HttpFeed, out var parsed))
            {
                results.Add(parsed);
            }
        }

        return results;
    }

    protected async Task<IReadOnlyList<FreerollTournament>> FetchViaMcpAsync(
        RoomMonitorOptions roomConfig,
        CancellationToken ct)
    {
        if (!mcpClient.IsEnabled)
        {
            logger.LogDebug("MCP desabilitado; ignorando captura desktop para {Room}.", Room);
            return [];
        }

        var lines = await mcpClient.CaptureLobbyLinesAsync(roomConfig.McpWindowTitlePattern, ct);
        var results = new List<FreerollTournament>();

        foreach (var line in lines)
        {
            if (TryParseFreerollLine(line, null, CollectionMode.McpDesktop, out var parsed))
            {
                results.Add(parsed);
            }
        }

        return results;
    }

    protected bool TryParseFreerollLine(
        string rawLine,
        string? lobbyUrl,
        CollectionMode sourceMode,
        out FreerollTournament tournament)
    {
        tournament = default!;
        if (string.IsNullOrWhiteSpace(rawLine))
        {
            return false;
        }

        var prizeMatch = PrizeRegex().Match(rawLine);
        var timeMatch = TimeRegex().Match(rawLine);

        if (!timeMatch.Success)
        {
            return false;
        }

        var guaranteed = prizeMatch.Success && decimal.TryParse(
            prizeMatch.Groups[1].Value.Replace(",", ""),
            NumberStyles.Number,
            CultureInfo.InvariantCulture,
            out var gtd)
            ? gtd
            : 0m;

        if (!TimeOnly.TryParseExact(timeMatch.Value, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var localTime))
        {
            return false;
        }

        var nowUtc = DateTimeOffset.UtcNow;
        var candidateStart = new DateTimeOffset(
            nowUtc.Year, nowUtc.Month, nowUtc.Day,
            localTime.Hour, localTime.Minute, 0, TimeSpan.Zero);

        if (candidateStart < nowUtc.AddMinutes(-30))
        {
            candidateStart = candidateStart.AddDays(1);
        }

        var cleanName = TimeRegex().Replace(rawLine, "").Trim(' ', '-', '|', '·');
        if (cleanName.Length > 180)
        {
            cleanName = cleanName[..180];
        }

        var hasPassword = rawLine.Contains("pass", StringComparison.OrdinalIgnoreCase)
                          || rawLine.Contains("senha", StringComparison.OrdinalIgnoreCase)
                          || rawLine.Contains("private", StringComparison.OrdinalIgnoreCase);

        tournament = new FreerollTournament
        {
            Room = Room,
            ExternalId = ComputeStableId(Room, cleanName, candidateStart),
            Name = cleanName,
            StartUtc = candidateStart,
            LateRegMinutes = 30,
            GuaranteedUsd = guaranteed,
            PasswordProtected = hasPassword,
            PasswordHint = hasPassword ? "Verificar lobby / comunidade" : null,
            LobbyUrl = lobbyUrl,
            SourceMode = sourceMode,
            UpdatedUtc = nowUtc
        };

        return true;
    }

    private static string ComputeStableId(PokerRoom room, string name, DateTimeOffset startUtc)
    {
        var input = $"{room}:{name.ToLowerInvariant()}:{startUtc:yyyyMMddHHmm}";
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(bytes)[..24];
    }

    [GeneratedRegex(@"\$\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)")]
    private static partial Regex PrizeRegex();

    [GeneratedRegex(@"\b([01]?\d|2[0-3]):[0-5]\d\b")]
    private static partial Regex TimeRegex();
}

public sealed class AcrProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger<AcrProvider> logger)
    : BaseHybridRoomProvider(httpClientFactory, mcpClient, logger)
{
    public override PokerRoom Room => PokerRoom.ACR;
}

public sealed class GGPokerProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger<GGPokerProvider> logger)
    : BaseHybridRoomProvider(httpClientFactory, mcpClient, logger)
{
    public override PokerRoom Room => PokerRoom.GGPoker;
}

public sealed class WptGlobalProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger<WptGlobalProvider> logger)
    : BaseHybridRoomProvider(httpClientFactory, mcpClient, logger)
{
    public override PokerRoom Room => PokerRoom.WPT;
}

public sealed class PokerStarsProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger<PokerStarsProvider> logger)
    : BaseHybridRoomProvider(httpClientFactory, mcpClient, logger)
{
    public override PokerRoom Room => PokerRoom.PokerStars;
}

public sealed class PartyPokerProvider(
    IHttpClientFactory httpClientFactory,
    IRemoteDesktopMcpClient mcpClient,
    ILogger<PartyPokerProvider> logger)
    : BaseHybridRoomProvider(httpClientFactory, mcpClient, logger)
{
    public override PokerRoom Room => PokerRoom.PartyPoker;
}
