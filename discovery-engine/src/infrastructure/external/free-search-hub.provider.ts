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
    execution?: { id: string };
  }>;
  shutdown(): Promise<void>;
};

let enginePromise: Promise<HubEngine> | null = null;
let legacyBrave: BraveSearchProvider | null = null;
const checkedAdapters = new WeakSet<object>();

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
  dailyQuota?: number;
  monthlyQuota?: number;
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
 * Selects keyword search providers with a free path. RSS, Atom and Sitemap
 * operate on known URLs, which are handled by the crawling stage.
 */
function buildHubConfig(available: string[]): Record<string, unknown> {
  const jinaKey = process.env.JINA_API_KEY || undefined;
  const providers: Record<string, HubProviderConfig> = {
    duckduckgo: providerEntry("duckduckgo", 1),
    jina: providerEntry("jina", 2, jinaKey),
  };

  // Optional free-tier keys — only registered when configured
  if (process.env.TAVILY_API_KEY) {
    providers.tavily = { ...providerEntry("tavily", 3, process.env.TAVILY_API_KEY), dailyQuota: 30, monthlyQuota: 900 };
  }
  if (process.env.EXA_API_KEY) {
    providers.exa = { ...providerEntry("exa", 4, process.env.EXA_API_KEY), dailyQuota: 30, monthlyQuota: 900 };
  }
  if (config.search.fallbackToBrave && config.brave.apiKey) {
    providers.brave = { ...providerEntry("brave", 6, config.brave.apiKey), dailyQuota: 30, monthlyQuota: 900 };
  }

  return {
    server: { logLevel: config.logging.level },
    providers: Object.fromEntries(Object.entries(providers).filter(([name]) => available.includes(name))),
    fallback: {
      providers: [],
      maxFallbacks: 5,
      cooldownMs: 30000,
      respectRetryAfter: true,
    },
    cache: { enabled: true, ttlSeconds: 300 },
    metrics: { enabled: true, retentionDays: 7 },
    // GitHub Actions runners are ephemeral: keep Hub storage in tmpdir.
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
      const available = hub.ProviderFactory.getAvailableProviders();
      const hubConfig = buildHubConfig(available) as unknown as Parameters<
        typeof hub.createSearchEngine
      >[0];
      // Some public search pages return HTTP 200 without results when they
      // decline a request. Let the Hub's existing fallback handle that too.
      for (const name of Object.keys(hubConfig?.providers ?? {})) {
        const adapter = hub.ProviderFactory.getAdapter(name);
        if (!adapter || checkedAdapters.has(adapter)) continue;
        const search = adapter.search.bind(adapter);
        adapter.search = async (query) => {
          try {
            const response = await search(query);
            if (response.results.length) return response;
            throw new Error("Search network returned no results");
          } catch (error) {
            if (error instanceof Error && /\b(404|502|503|504)\b/.test(error.message)) {
              throw new Error(`Search network endpoint failed: ${error.message}`, { cause: error });
            }
            throw error;
          }
        };
        checkedAdapters.add(adapter);
      }
      const engine = (await hub.createSearchEngine(hubConfig)) as unknown as HubEngine;
      hubLogger.info({ available: available.length, providers: Object.keys(hubConfig?.providers ?? {}) }, "FREE SEARCH HUB engine initialized");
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

async function searchHub(query: Parameters<HubEngine["search"]>[0]): ReturnType<HubEngine["search"]> {
  const base = process.env.SEARCH_HUB_URL;
  const apiKey = process.env.SEARCH_HUB_API_KEY;
  if (!base && !apiKey) return (await getHubEngine()).search(query);
  if (!base || !apiKey) throw new Error("Configure SEARCH_HUB_URL e SEARCH_HUB_API_KEY juntos");
  const endpoint = new URL("/api/search", base);
  if (endpoint.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(endpoint.hostname)) {
    throw new Error("SEARCH_HUB_URL precisa usar HTTPS");
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(query),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Free Search Hub respondeu HTTP ${response.status}`);
  return response.json() as ReturnType<HubEngine["search"]>;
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
    const response = await searchHub({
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
      const url = unwrapRedirectUrl(r.url.trim());
      let canonical: URL;
      try { canonical = new URL(url); } catch { continue; }
      if (canonical.protocol !== "https:" && canonical.protocol !== "http:") continue;
      canonical.hash = "";
      for (const key of [...canonical.searchParams.keys()]) {
        if (/^(utm_|fbclid$|gclid$)/i.test(key)) canonical.searchParams.delete(key);
      }
      canonical.searchParams.sort();
      const key = canonical.href;
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      results.push({
        url,
        title: typeof r.title === "string" ? r.title : "",
        description: typeof r.snippet === "string" ? r.snippet : "",
        ...(response.execution?.id ? { hubResult: { searchId: response.execution.id, url: r.url } } : {}),
      });
    }

    hubLogger.info(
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

export async function reportHubSources(items: Array<{ searchId: string; url: string; status: "converted" | "irrelevant" }>) {
  const base = process.env.SEARCH_HUB_URL;
  const key = process.env.SEARCH_HUB_API_KEY;
  if (!base || !key || !items.length) return;
  const endpoint = new URL("/api/feedback", base);
  if (endpoint.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(endpoint.hostname)) return;
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ items: items.slice(0, 50) }), signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) hubLogger.warn({ status: response.status }, "Hub feedback unavailable");
    await response.body?.cancel();
  } catch { hubLogger.warn("Hub feedback unavailable"); }
}

export async function loadHubDiscoveredSources(): Promise<SearchResult[]> {
  const base = process.env.SEARCH_HUB_URL;
  const key = process.env.SEARCH_HUB_API_KEY;
  if (!base || !key || config.search.provider !== "hub") return [];
  const endpoint = new URL("/api/sources?status=available&minScore=70&limit=12", base);
  if (endpoint.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(endpoint.hostname)) return [];
  try {
    const response = await fetch(endpoint, {
      redirect: "error", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) { await response.body?.cancel(); return []; }
    const { items } = await response.json() as {
      items: Array<{ url: string; title: string; feedbackRef?: SearchResult["hubResult"] }>;
    };
    return items
      .filter(item => typeof item.url === "string" && typeof item.title === "string")
      .map(item => ({ url: item.url, title: item.title, description: "", hubResult: item.feedbackRef }));
  } catch { return []; }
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
