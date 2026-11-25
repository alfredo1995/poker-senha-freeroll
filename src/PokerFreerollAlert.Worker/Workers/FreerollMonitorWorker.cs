using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PokerFreerollAlert.Worker.Data;
using PokerFreerollAlert.Worker.Domain;
using PokerFreerollAlert.Worker.Options;
using PokerFreerollAlert.Worker.Services;
using PokerFreerollAlert.Worker.Services.Telegram;

namespace PokerFreerollAlert.Worker.Workers;

public sealed class FreerollMonitorWorker(
    IEnumerable<ITournamentProvider> providers,
    IDbContextFactory<AppDbContext> dbFactory,
    ITelegramAlertService telegramService,
    IOptions<MonitorOptions> options,
    ILogger<FreerollMonitorWorker> logger) : BackgroundService
{
    private readonly Dictionary<PokerRoom, DateTimeOffset> _lastPoll = new();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        logger.LogInformation("Worker de Alerta Freeroll iniciado com {Count} provedores.", providers.Count());

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));

        await RunCycleAsync(stoppingToken);

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await RunCycleAsync(stoppingToken);
        }
    }

    private async Task RunCycleAsync(CancellationToken ct)
    {
        var cfg = options.Value;
        var now = DateTimeOffset.UtcNow;

        foreach (var provider in providers)
        {
            if (!cfg.Rooms.TryGetValue(provider.Room.ToString(), out var roomCfg) || !roomCfg.Enabled)
            {
                continue;
            }

            if (_lastPoll.TryGetValue(provider.Room, out var last) &&
                now - last < TimeSpan.FromSeconds(Math.Max(30, roomCfg.PollingIntervalSeconds)))
            {
                continue;
            }

            _lastPoll[provider.Room] = now;

            try
            {
                var discovered = await provider.FetchUpcomingFreerollsAsync(roomCfg, ct);
                await UpsertTournamentsAsync(discovered, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Erro ao processar sala {Room}.", provider.Room);
            }
        }

        await DispatchPendingAlertsAsync(cfg, now, ct);
    }

    private async Task UpsertTournamentsAsync(IReadOnlyList<FreerollTournament> items, CancellationToken ct)
    {
        if (items.Count == 0) return;

        await using var db = await dbFactory.CreateDbContextAsync(ct);
        foreach (var item in items)
        {
            var existing = await db.Tournaments.FirstOrDefaultAsync(
                x => x.Room == item.Room && x.ExternalId == item.ExternalId, ct);

            if (existing is null)
            {
                db.Tournaments.Add(item);
            }
            else
            {
                existing.Name = item.Name;
                existing.StartUtc = item.StartUtc;
                existing.GuaranteedUsd = item.GuaranteedUsd;
                existing.PasswordProtected = item.PasswordProtected;
                existing.PasswordHint = item.PasswordHint;
                existing.SourceMode = item.SourceMode;
                existing.UpdatedUtc = DateTimeOffset.UtcNow;
            }
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task DispatchPendingAlertsAsync(MonitorOptions cfg, DateTimeOffset now, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);

        var horizon = now.AddMinutes(cfg.AlertLeadMinutes.DefaultIfEmpty(30).Max() + 5);
        var upcoming = await db.Tournaments
            .Where(t => t.StartUtc >= now.AddMinutes(-2) && t.StartUtc <= horizon)
            .OrderBy(t => t.StartUtc)
            .ToListAsync(ct);

        foreach (var tournament in upcoming)
        {
            var roomKey = tournament.Room.ToString();
            var minGtd = cfg.Rooms.TryGetValue(roomKey, out var rCfg)
                ? rCfg.MinGuaranteedUsd
                : cfg.DefaultMinGuaranteedUsd;

            if (tournament.GuaranteedUsd < minGtd) continue;
            if (tournament.PasswordProtected && !cfg.IncludePasswordProtected) continue;

            var minutesUntilStart = (tournament.StartUtc - now).TotalMinutes;

            foreach (var lead in cfg.AlertLeadMinutes.OrderByDescending(x => x))
            {
                if (minutesUntilStart > lead || minutesUntilStart < -1)
                {
                    continue;
                }

                var alreadySent = await db.AlertDeliveries.AnyAsync(a =>
                    a.Room == tournament.Room &&
                    a.ExternalId == tournament.ExternalId &&
                    a.LeadMinutes == lead &&
                    a.TournamentStartUtc == tournament.StartUtc, ct);

                if (alreadySent) continue;

                var messageId = await telegramService.SendFreerollAlertAsync(tournament, lead, ct);

                db.AlertDeliveries.Add(new AlertDelivery
                {
                    Room = tournament.Room,
                    ExternalId = tournament.ExternalId,
                    LeadMinutes = lead,
                    TournamentStartUtc = tournament.StartUtc,
                    SentUtc = DateTimeOffset.UtcNow,
                    TelegramMessageId = messageId
                });

                await db.SaveChangesAsync(ct);
            }
        }
    }
}
