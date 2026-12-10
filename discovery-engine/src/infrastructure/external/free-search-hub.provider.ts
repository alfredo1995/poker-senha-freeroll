import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "../../shared/config.js";
import { logger } from "../../shared/logger.js";
import { BraveSearchProvider } from "./brave-search.provider.js";
import type { ISearchProvider, SearchResult } from "../../domain";

const hubLogger = logger.child({ component: "free-search-hub" });

type HubEngine = {
  search(query: {
    query: string;
    options?: {
      maxResults?: number;
      language?: string;
      safeSearch?: boolean;
      recencyDays?: number;
    };
  }): Promise<{
    results: Array<{ url: string; title: string; snippet: string }>;
    provider: string;
    fromCache: boolean;
    tookMs: number;
  }>;
  shutdown(): Promise<void>;
};

let enginePromise: Promise<HubEngine> | null = null;
let legacyBrave: BraveSearchProvider | null = null;

function getLegacyBrave(): BraveSearchProvider {
  if (!legacyBrave) legacyBrave = new BraveSearchProvider();
  return legacyBrave;
}

// Structural type for a Hub provider entry (the Hub validates and completes
// defaults via its own zod schema — see resolveAppConfig in free-search-hub).
type HubProviderConfig = {
  name: string;
  enabled: boolean;
  apiKey?: string;
  priority: number;
  timeoutMs: number;
  maxRetries: number;
};

function providerEntry(name: string, priority: number, apiKey?: string): HubProviderConfig {
  return {
    name,
    enabled: true,
    apiKey,
    priority,
    timeoutMs: 15000,
    maxRetries: 1,
  };
}

/**
 * Builds the Hub provider map. All 8 providers from FREE SEARCH HUB v1.0.1:
 * - Free, no key required: duckduckgo, rss, atom, sitemap
 * - Free tier with optional key: jina
 * - Free tier with key required: tavily, exa, brave
 * Only key-based providers are added when their key exists.
 */
function buildHubConfig(): Record<string, unknown> {
  const providers: Record<string, HubProviderConfig> = {
    // Free, no key required — primary discovery path (zero-cost)
    duckduckgo: providerEntry("duckduckgo", 1),
    rss: providerEntry("rss", 2),
    atom: providerEntry("atom", 3),
    sitemap: providerEntry("sitemap", 4),
    // Free, key optional (higher limits with JINA_API_KEY)
    jina: providerEntry("jina", 5, process.env.JINA_API_KEY),
  };

  // Optional free-tier keys — only registered when configured
  if (process.env.TAVILY_API_KEY) {
    providers.tavily = providerEntry("tavily", 6, process.env.TAVILY_API_KEY);
  }
  if (process.env.EXA_API_KEY) {
    providers.exa = providerEntry("exa", 7, process.env.EXA_API_KEY);
  }
  if (config.brave.apiKey) {
    providers.brave = providerEntry("brave", 8, config.brave.apiKey);
  }

  return {
    server: { logLevel: config.logging.level },
    providers,
    fallback: {
      providers: [],
      maxFallbacks: 8,
      cooldownMs: 30000,
      respectRetryAfter: true,
    },
    cache: { enabled: true, ttlSeconds: 300 },
    metrics: { enabled: true, retentionDays: 7 },
    // GitHub Actions runners are ephemeral: keep Hub storage in tmpdir.
    // SQLite is attempted first, JSON storage engages automatically as fallback.
    databaseUrl:
      config.search.hubDatabaseUrl ??
      `sqlite:${join(tmpdir(), "free-search-hub", "hub.db")}`,
  };
}

/**
 * DuckDuckGo wraps result URLs in /l/?uddg=<encoded> redirects. The Hub
 * returns them verbatim; unwrap here so downstream domain classification
 * sees the real target host.
 */
export function unwrapRedirectUrl(url: string): string {
  try {
    const u = new URL(url);
    const isDDG = u.hostname === "duckduckgo.com" || u.hostname.endsWith(".duckduckgo.com");
    if (isDDG && u.pathname === "/l/") {
      const target = u.searchParams.get("uddg");
      if (target) return target;
    }
    return url;
  } catch {
    return url;
  }
}

async function getHubEngine(): Promise<HubEngine> {
  if (!enginePromise) {
    const pending = (async (): Promise<HubEngine> => {
      const hub = await import("free-search-hub");
      // The Hub accepts Partial<AppConfig>; nested sections are deep-merged
      // over env defaults by resolveAppConfig(), so a loose record is safe.
      const hubConfig = buildHubConfig() as unknown as Parameters<
        typeof hub.createSearchEngine
      >[0];
      const engine = (await hub.createSearchEngine(hubConfig)) as unknown as HubEngine;
      hubLogger.info({ providers: Object.keys(buildHubConfig().providers ?? {}) }, "FREE SEARCH HUB engine initialized");
      return engine;
    })();
    enginePromise = pending;
    // Allow retry on the next call if initialization failed
    pending.catch(() => {
      if (enginePromise === pending) enginePromise = null;
    });
  }
  return enginePromise;
}

/**
 * Provider-agnostic web search used by the discovery cycle.
 *
 * - SEARCH_PROVIDER=hub (default): FREE SEARCH HUB with internal provider
 *   fallback (DuckDuckGo → Jina → optional keyed providers).
 * - SEARCH_PROVIDER=brave: legacy Brave Search API only.
 * - With provider=hub, a Hub failure falls back to Brave once when
 *   SEARCH_FALLBACK_TO_BRAVE=true (default) and BRAVE_API_KEY is set.
 */
export async function searchWeb(query: string, count = 20): Promise<SearchResult[]> {
  if (config.search.provider === "brave") {
    return getLegacyBrave().search(query, count);
  }

  try {
    const engine = await getHubEngine();
    const response = await engine.search({
      query,
      options: {
        maxResults: Math.min(Math.max(count, 1), 50),
        safeSearch: true,
      },
    });

    const results: SearchResult[] = [];
    const seenUrls = new Set<string>();
    for (const r of response.results ?? []) {
      if (!r || typeof r.url !== "string" || r.url.trim() === "") continue;
      const url = unwrapRedirectUrl(r.url);
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      results.push({
        url,
        title: typeof r.title === "string" ? r.title : "",
        description: typeof r.snippet === "string" ? r.snippet : "",
      });
    }

    hubLogger.debug(
      {
        query,
        provider: response.provider,
        results: results.length,
        fromCache: response.fromCache,
        tookMs: response.tookMs,
      },
      "Hub search completed"
    );

    return results;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    hubLogger.warn({ error: message, query }, "FREE SEARCH HUB search failed");

    if (config.search.fallbackToBrave && config.brave.apiKey) {
      hubLogger.info({ query }, "Falling back to legacy Brave Search provider");
      return getLegacyBrave().search(query, count);
    }

    throw error;
  }
}

/** ISearchProvider implementation backed by the Hub (clean-arch path). */
export class HubSearchProvider implements ISearchProvider {
  async search(query: string, count = 20): Promise<SearchResult[]> {
    return searchWeb(query, count);
  }
}

/** Selects the search provider according to SEARCH_PROVIDER config. */
export function createSearchProvider(): ISearchProvider {
  if (config.search.provider === "brave") {
    return getLegacyBrave();
  }
  return new HubSearchProvider();
}

/** Flushes Hub storage and releases resources. Safe to call multiple times. */
export async function shutdownSearch(): Promise<void> {
  if (!enginePromise) return;
  const pending = enginePromise;
  enginePromise = null;
  try {
    const engine = await pending;
    await engine.shutdown();
    hubLogger.info("FREE SEARCH HUB engine shut down");
  } catch (error) {
    hubLogger.debug(
      { error: error instanceof Error ? error.message : error },
      "Hub engine shutdown skipped (not initialized or already closed)"
    );
  }
}
