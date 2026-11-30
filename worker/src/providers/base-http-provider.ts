import { load } from "cheerio";
import { createHash } from "node:crypto";
import { config } from "../config.js";
import { logger } from "../logger.js";
import {
  PokerRoom,
  CollectionMode,
  type RoomMonitorOptions,
  type FreerollTournament,
  type ITournamentProvider,
} from "../types.js";

const httpLogger = logger.child({ component: "http-provider" });

const PRIZE_REGEX = /\$\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)/;
const TIME_REGEX = /\b([01]?\d|2[0-3]):[0-5]\d\b/;

function toCollectionMode(mode: string): CollectionMode {
  return mode === "McpDesktop" ? CollectionMode.McpDesktop : CollectionMode.HttpFeed;
}

export abstract class BaseHttpProvider implements ITournamentProvider {
  public abstract readonly room: PokerRoom;

  protected readonly userAgent =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  async fetchUpcomingFreerolls(
    options: RoomMonitorOptions,
    signal: AbortSignal
  ): Promise<FreerollTournament[]> {
    if (toCollectionMode(options.collectionMode) === CollectionMode.McpDesktop) {
      return this.fetchViaMcp(options, signal);
    }

    try {
      const httpItems = await this.fetchViaHttp(options, signal);
      if (httpItems.length > 0) {
        return httpItems;
      }
      httpLogger.warn({ room: this.room }, "HTTP fetch returned empty, trying MCP fallback if enabled");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      httpLogger.warn({ room: this.room, error }, "HTTP fetch failed, trying MCP fallback if enabled");
    }

    return this.fetchViaMcp(options, signal);
  }

  protected async fetchViaHttp(
    options: RoomMonitorOptions,
    signal: AbortSignal
  ): Promise<FreerollTournament[]> {
    if (!options.feedUrl) {
      return [];
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    signal.addEventListener("abort", () => controller.abort());

    try {
      const response = await fetch(options.feedUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": this.userAgent,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const html = await response.text();
      const $ = load(html);
      const results: FreerollTournament[] = [];

      const rows = $("tr, .tournament-row, [data-tournament], .freeroll-item, .tournament-item, article, .post").toArray();

      for (const row of rows) {
        const text = $(row).text().replace(/\s+/g, " ").trim();
        if (!text.toLowerCase().includes("freeroll")) continue;

        if (this.tryParseFreerollLine(text, options.feedUrl, CollectionMode.HttpFeed)) {
          const parsed = this.tryParseFreerollLine(text, options.feedUrl, CollectionMode.HttpFeed);
          if (parsed) results.push(parsed);
        }
      }

      return results;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  protected async fetchViaMcp(
    options: RoomMonitorOptions,
    _signal: AbortSignal
  ): Promise<FreerollTournament[]> {
    if (!config.mcp.enabled || !options.mcpWindowTitlePattern) {
      return [];
    }

    try {
      const lines = await this.captureLobbyLines(options.mcpWindowTitlePattern);
      const results: FreerollTournament[] = [];

      for (const line of lines) {
        if (this.tryParseFreerollLine(line, null, CollectionMode.McpDesktop)) {
          const parsed = this.tryParseFreerollLine(line, null, CollectionMode.McpDesktop);
          if (parsed) results.push(parsed);
        }
      }

      return results;
    } catch (error) {
      httpLogger.warn({ room: this.room, error }, "MCP fetch failed");
      return [];
    }
  }

  protected tryParseFreerollLine(
    rawLine: string,
    lobbyUrl: string | null,
    sourceMode: CollectionMode
  ): FreerollTournament | null {
    if (!rawLine || rawLine.trim().length < 5) return null;

    const prizeMatch = rawLine.match(PRIZE_REGEX);
    const timeMatch = rawLine.match(TIME_REGEX);

    if (!timeMatch) return null;

    let guaranteed = 0;
    if (prizeMatch && prizeMatch[1]) {
      guaranteed = parseFloat(prizeMatch[1].replace(/,/g, "")) || 0;
    }

    let localTime: Date;
    try {
      const [hours, minutes] = timeMatch[0].split(":").map(Number);
      localTime = new Date();
      localTime.setHours(hours, minutes, 0, 0);
    } catch {
      return null;
    }

    const now = new Date();
    let candidateStart = new Date(localTime);
    if (candidateStart < new Date(now.getTime() - 30 * 60 * 1000)) {
      candidateStart.setDate(candidateStart.getDate() + 1);
    }

    const cleanName = rawLine.replace(TIME_REGEX, "").replace(/[|·\-]/g, " ").trim();
    const hasPassword = /pass|senha|private/i.test(rawLine);

    const externalId = this.computeStableId(this.room, cleanName, candidateStart);

    return {
      id: externalId,
      room: this.room,
      name: cleanName.slice(0, 180),
      startUtc: candidateStart,
      guaranteedUsd: guaranteed,
      passwordProtected: hasPassword,
      passwordHint: hasPassword ? "Verificar lobby / comunidade" : null,
      lobbyUrl,
      sourceMode,
      lateRegMinutes: 30,
    };
  }

  private computeStableId(room: PokerRoom, name: string, startUtc: Date): string {
    const input = `${room}:${name.toLowerCase()}:${startUtc.toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
    const hash = createHash("sha256").update(input).digest("hex");
    return hash.slice(0, 24);
  }

  private async captureLobbyLines(windowPattern: string): Promise<string[]> {
    const endpoint = config.mcp.endpoint;
    const client = fetch.bind(globalThis);

    const listPayload = {
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: {
        name: "list_windows",
        arguments: { filter: windowPattern },
      },
    };

    const listResp = await client(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(listPayload),
    });

    if (!listResp.ok) {
      httpLogger.warn({ room: this.room, status: listResp.status }, "MCP list_windows failed");
      return [];
    }

    const capturePayload = {
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: {
        name: "capture_window_text",
        arguments: {
          windowTitlePattern: windowPattern,
          ocrLanguage: "eng+por",
        },
      },
    };

    const captureResp = await client(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(capturePayload),
    });

    if (!captureResp.ok) {
      httpLogger.warn({ room: this.room, status: captureResp.status }, "MCP capture_window_text failed");
      return [];
    }

    const data = await captureResp.json() as { result?: { content?: Array<{ text?: string }> } };
    const lines: string[] = [];

    try {
      const content = data.result?.content ?? [];
      for (const item of content) {
        if (item.text) {
          lines.push(...item.text.split("\n").map(s => s.trim()).filter(Boolean));
        }
      }
    } catch {
      return [];
    }

    return lines;
  }
}