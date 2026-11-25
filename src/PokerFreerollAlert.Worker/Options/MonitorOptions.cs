namespace PokerFreerollAlert.Worker.Options;

public sealed class MonitorOptions
{
    public const string SectionName = "Monitor";

    public string DatabasePath { get; set; } = "/app/data/freerolls.db";
    public string TimezoneId { get; set; } = "America/Sao_Paulo";
    public List<int> AlertLeadMinutes { get; set; } = [30, 5];
    public decimal DefaultMinGuaranteedUsd { get; set; } = 25m;
    public bool IncludePasswordProtected { get; set; } = true;
    public QuietHoursOptions QuietHours { get; set; } = new();
    public McpOptions Mcp { get; set; } = new();
    public Dictionary<string, RoomMonitorOptions> Rooms { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

public sealed class QuietHoursOptions
{
    public bool Enabled { get; set; } = true;
    public string Start { get; set; } = "02:00";
    public string End { get; set; } = "07:00";
}

public sealed class McpOptions
{
    public bool Enabled { get; set; }
    public string Transport { get; set; } = "HttpSse";
    public string Endpoint { get; set; } = "http://127.0.0.1:3100/mcp";
    public int CaptureIntervalSeconds { get; set; } = 180;
}

public sealed class RoomMonitorOptions
{
    public bool Enabled { get; set; } = true;
    public string CollectionMode { get; set; } = "HttpFeed";
    public int PollingIntervalSeconds { get; set; } = 120;
    public string FeedUrl { get; set; } = string.Empty;
    public string McpWindowTitlePattern { get; set; } = string.Empty;
    public decimal MinGuaranteedUsd { get; set; } = 25m;
}

public sealed class TelegramOptions
{
    public const string SectionName = "Telegram";

    public string BotToken { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public bool DisableNotificationDuringQuietHours { get; set; } = true;
}
