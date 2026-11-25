using PokerFreerollAlert.Worker.Domain;
using PokerFreerollAlert.Worker.Options;

namespace PokerFreerollAlert.Worker.Services;

public interface ITournamentProvider
{
    PokerRoom Room { get; }
    Task<IReadOnlyList<FreerollTournament>> FetchUpcomingFreerollsAsync(
        RoomMonitorOptions roomConfig,
        CancellationToken ct);
}
