namespace PokerFreerollAlert.Worker.Domain;

public enum PokerRoom
{
    ACR = 1,
    GGPoker = 2,
    WPT = 3,
    PokerStars = 4,
    PartyPoker = 5
}

public enum CollectionMode
{
    HttpFeed = 1,
    McpDesktop = 2
}

public sealed class FreerollTournament
{
    public long Id { get; set; }
    public PokerRoom Room { get; set; }
    public string ExternalId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public DateTimeOffset StartUtc { get; set; }
    public int LateRegMinutes { get; set; }
    public decimal GuaranteedUsd { get; set; }
    public bool PasswordProtected { get; set; }
    public string? PasswordHint { get; set; }
    public string? LobbyUrl { get; set; }
    public CollectionMode SourceMode { get; set; }
    public DateTimeOffset DiscoveredUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AlertDelivery
{
    public long Id { get; set; }
    public PokerRoom Room { get; set; }
    public string ExternalId { get; set; } = string.Empty;
    public int LeadMinutes { get; set; }
    public DateTimeOffset TournamentStartUtc { get; set; }
    public DateTimeOffset SentUtc { get; set; } = DateTimeOffset.UtcNow;
    public long? TelegramMessageId { get; set; }
}
