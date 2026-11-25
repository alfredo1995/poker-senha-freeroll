using Microsoft.EntityFrameworkCore;
using PokerFreerollAlert.Worker.Data;
using PokerFreerollAlert.Worker.Options;
using PokerFreerollAlert.Worker.Services;
using PokerFreerollAlert.Worker.Services.Mcp;
using PokerFreerollAlert.Worker.Services.Providers;
using PokerFreerollAlert.Worker.Services.Telegram;
using PokerFreerollAlert.Worker.Workers;

var builder = Host.CreateApplicationBuilder(args);

builder.Services.Configure<MonitorOptions>(
    builder.Configuration.GetSection(MonitorOptions.SectionName));

builder.Services.Configure<TelegramOptions>(
    builder.Configuration.GetSection(TelegramOptions.SectionName));

var dbPath = builder.Configuration.GetValue<string>("Monitor:DatabasePath") ?? "/app/data/freerolls.db";
var dbDir = Path.GetDirectoryName(dbPath);
if (!string.IsNullOrWhiteSpace(dbDir))
{
    Directory.CreateDirectory(dbDir);
}

builder.Services.AddDbContextFactory<AppDbContext>(options =>
    options.UseSqlite($"Data Source={dbPath};Cache=Shared;Mode=ReadWriteCreate"));

builder.Services.AddHttpClient("PokerFeed", client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    client.DefaultRequestHeaders.UserAgent.ParseAdd(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
}).AddStandardResilienceHandler();

builder.Services.AddHttpClient("McpCommander", client =>
{
    client.Timeout = TimeSpan.FromSeconds(25);
}).AddStandardResilienceHandler();

builder.Services.AddSingleton<IRemoteDesktopMcpClient, RemoteDesktopMcpClient>();
builder.Services.AddSingleton<ITelegramAlertService, TelegramAlertService>();

builder.Services.AddSingleton<ITournamentProvider, AcrProvider>();
builder.Services.AddSingleton<ITournamentProvider, GGPokerProvider>();
builder.Services.AddSingleton<ITournamentProvider, WptGlobalProvider>();
builder.Services.AddSingleton<ITournamentProvider, PokerStarsProvider>();
builder.Services.AddSingleton<ITournamentProvider, PartyPokerProvider>();

builder.Services.AddHostedService<FreerollMonitorWorker>();

var host = builder.Build();

await using (var scope = host.Services.CreateAsyncScope())
{
    var factory = scope.ServiceProvider.GetRequiredService<IDbContextFactory<AppDbContext>>();
    await using var db = await factory.CreateDbContextAsync();
    await db.Database.EnsureCreatedAsync();
    await db.EnableWalModeAsync();
}

await host.RunAsync();
