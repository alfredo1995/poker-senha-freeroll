using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PokerFreerollAlert.Worker.Options;

namespace PokerFreerollAlert.Worker.Services.Mcp;

public interface IRemoteDesktopMcpClient
{
    bool IsEnabled { get; }
    Task<IReadOnlyList<string>> CaptureLobbyLinesAsync(string windowPattern, CancellationToken ct);
}

public sealed class RemoteDesktopMcpClient(
    IHttpClientFactory httpClientFactory,
    IOptions<MonitorOptions> options,
    ILogger<RemoteDesktopMcpClient> logger) : IRemoteDesktopMcpClient
{
    private readonly McpOptions _mcp = options.Value.Mcp;

    public bool IsEnabled => _mcp.Enabled && !string.IsNullOrWhiteSpace(_mcp.Endpoint);

    public async Task<IReadOnlyList<string>> CaptureLobbyLinesAsync(string windowPattern, CancellationToken ct)
    {
        if (!IsEnabled)
        {
            return [];
        }

        try
        {
            var client = httpClientFactory.CreateClient("McpCommander");

            // 1. Localiza a janela do cliente de poker via Remote Desktop Commander MCP
            var listPayload = new
            {
                jsonrpc = "2.0",
                id = Guid.NewGuid().ToString("N"),
                method = "tools/call",
                @params = new
                {
                    name = "list_windows",
                    arguments = new { filter = windowPattern }
                }
            };

            using var listResp = await client.PostAsJsonAsync(_mcp.Endpoint, listPayload, ct);
            if (!listResp.IsSuccessStatusCode)
            {
                logger.LogWarning("MCP list_windows retornou HTTP {Status}", (int)listResp.StatusCode);
                return [];
            }

            // 2. Captura texto / OCR da janela do lobby (Remote Desktop Commander)
            var capturePayload = new
            {
                jsonrpc = "2.0",
                id = Guid.NewGuid().ToString("N"),
                method = "tools/call",
                @params = new
                {
                    name = "capture_window_text",
                    arguments = new
                    {
                        windowTitlePattern = windowPattern,
                        ocrLanguage = "eng+por"
                    }
                }
            };

            using var captureResp = await client.PostAsJsonAsync(_mcp.Endpoint, capturePayload, ct);
            if (!captureResp.IsSuccessStatusCode)
            {
                logger.LogWarning("MCP capture_window_text retornou HTTP {Status}", (int)captureResp.StatusCode);
                return [];
            }

            using var jsonDoc = await JsonDocument.ParseAsync(await captureResp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            if (!jsonDoc.RootElement.TryGetProperty("result", out var resultEl) ||
                !resultEl.TryGetProperty("content", out var contentArr) ||
                contentArr.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            var lines = new List<string>();
            foreach (var item in contentArr.EnumerateArray())
            {
                if (item.TryGetProperty("text", out var textEl))
                {
                    var text = textEl.GetString();
                    if (!string.IsNullOrWhiteSpace(text))
                    {
                        lines.AddRange(text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
                    }
                }
            }

            return lines;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Erro ao consultar Remote Desktop Commander MCP para padrão '{Pattern}'.", windowPattern);
            return [];
        }
    }
}
