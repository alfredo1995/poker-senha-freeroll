import { describe, it, expect, vi, beforeEach } from "vitest";

const mockConfig = vi.hoisted(() => ({
  brave: {
    apiKey: undefined as string | undefined,
    baseUrl: "https://api.search.brave.com",
    rateLimitPerSecond: 1,
    rateLimitPerMonth: 2000,
  },
  search: {
    provider: "hub" as "hub" | "brave",
    fallbackToBrave: true,
    hubDatabaseUrl: undefined as string | undefined,
  },
  logging: { level: "error", pretty: false },
}));

const hubMock = vi.hoisted(() => ({
  createSearchEngine: vi.fn(),
}));

vi.mock("free-search-hub", () => ({
  createSearchEngine: hubMock.createSearchEngine,
  ProviderFactory: { getAvailableProviders: () => ["duckduckgo", "jina", "tavily", "exa", "brave"], getAdapter: () => undefined },
}));

vi.mock("../../shared/config.js", () => ({ config: mockConfig }));

import {
  searchWeb,
  createSearchProvider,
  shutdownSearch,
  HubSearchProvider,
  unwrapRedirectUrl,
} from "./free-search-hub.provider.js";
import { BraveSearchProvider } from "./brave-search.provider.js";

const engineSearch = vi.fn();
const engineShutdown = vi.fn();

function hubResponse(results: Array<{ url: string; title: string; snippet: string }>) {
  return {
    results,
    provider: "duckduckgo",
    query: "q",
    tookMs: 123,
    page: 1,
    perPage: 10,
    fromCache: false,
    totalResults: results.length,
  };
}

describe("free-search-hub provider adapter", () => {
  beforeEach(async () => {
    // Flush any engine left over from the previous test before resetting mocks
    await shutdownSearch();
    vi.clearAllMocks();
    engineSearch.mockReset();
    engineShutdown.mockReset().mockResolvedValue(undefined);
    hubMock.createSearchEngine.mockReset().mockResolvedValue({
      search: engineSearch,
      shutdown: engineShutdown,
    });
    // Restore default config (hub mode, no Brave key, fallback enabled)
    mockConfig.brave.apiKey = undefined;
    mockConfig.search.provider = "hub";
    mockConfig.search.fallbackToBrave = true;
    mockConfig.search.hubDatabaseUrl = undefined;
  });

  it("initializes the Hub engine once and reuses it", async () => {
    engineSearch.mockResolvedValue(hubResponse([{ url: "https://a.com", title: "A", snippet: "s" }]));

    await searchWeb("query one", 5);
    await searchWeb("query two", 5);

    expect(hubMock.createSearchEngine).toHaveBeenCalledTimes(1);
    expect(engineSearch).toHaveBeenCalledTimes(2);
  });

  it("shares a single initialization across concurrent searches", async () => {
    engineSearch.mockResolvedValue(hubResponse([{ url: "https://a.com", title: "A", snippet: "s" }]));

    const results = await Promise.all([
      searchWeb("q1", 5),
      searchWeb("q2", 5),
      searchWeb("q3", 5),
    ]);

    expect(hubMock.createSearchEngine).toHaveBeenCalledTimes(1);
    for (const r of results) expect(r).toHaveLength(1);
  });

  it("allows retry after an initialization failure", async () => {
    hubMock.createSearchEngine.mockRejectedValueOnce(new Error("init boom"));
    engineSearch.mockResolvedValue(hubResponse([{ url: "https://a.com", title: "A", snippet: "s" }]));

    await expect(searchWeb("q", 5)).rejects.toThrow("init boom");
    const results = await searchWeb("q", 5);

    expect(results).toHaveLength(1);
    expect(hubMock.createSearchEngine).toHaveBeenCalledTimes(2);
  });

  it("maps Hub results to the consumer SearchResult shape", async () => {
    engineSearch.mockResolvedValue(
      hubResponse([
        { url: "https://poker.com/x", title: "Freeroll!", snippet: "password abc" },
      ])
    );

    const results = await searchWeb("senha freeroll", 10);

    expect(results).toEqual([
      { url: "https://poker.com/x", title: "Freeroll!", description: "password abc" },
    ]);
    expect(engineSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "senha freeroll",
        options: expect.objectContaining({ maxResults: 10, safeSearch: true }),
      })
    );
  });

  it("caps maxResults at the Hub limit of 50", async () => {
    engineSearch.mockResolvedValue(hubResponse([]));
    await searchWeb("q", 500);
    expect(engineSearch).toHaveBeenCalledWith(
      expect.objectContaining({ options: expect.objectContaining({ maxResults: 50 }) })
    );
  });

  it("returns an empty array when the Hub returns no results", async () => {
    engineSearch.mockResolvedValue(hubResponse([]));
    await expect(searchWeb("q", 5)).resolves.toEqual([]);
  });

  it("filters invalid results and deduplicates after unwrapping redirects", async () => {
    engineSearch.mockResolvedValue(
      hubResponse([
        { url: "https://a.com/x", title: "A", snippet: "s" },
        { url: "", title: "empty url", snippet: "x" },
        { url: undefined as unknown as string, title: "no url", snippet: "y" },
        {
          url:
            "https://duckduckgo.com/l/?uddg=" +
            encodeURIComponent("https://a.com/x"),
          title: "duplicate of A",
          snippet: "z",
        },
        { url: "https://b.com", title: null as unknown as string, snippet: undefined as unknown as string },
      ])
    );

    const results = await searchWeb("q", 10);

    expect(results).toEqual([
      { url: "https://a.com/x", title: "A", description: "s" },
      { url: "https://b.com", title: "", description: "" },
    ]);
  });

  it("propagates Hub failure when no Brave fallback is configured", async () => {
    engineSearch.mockRejectedValue(new Error("All providers failed"));
    // No BRAVE_API_KEY in test config → fallbackToBrave cannot engage
    await expect(searchWeb("q", 5)).rejects.toThrow("All providers failed");
  });

  it("falls back to legacy Brave when the Hub fails, a key exists and fallback is enabled", async () => {
    const braveSpy = vi
      .spyOn(BraveSearchProvider.prototype, "search")
      .mockResolvedValue([{ url: "https://b.com", title: "B", description: "d" }]);

    try {
      mockConfig.brave.apiKey = "test-brave-key";
      engineSearch.mockRejectedValue(new Error("hub down"));

      const results = await searchWeb("q", 5);

      expect(results).toEqual([{ url: "https://b.com", title: "B", description: "d" }]);
      expect(braveSpy).toHaveBeenCalledTimes(1);
    } finally {
      braveSpy.mockRestore();
    }
  });

  it("does not fall back to Brave when SEARCH_FALLBACK_TO_BRAVE is disabled", async () => {
    const braveSpy = vi.spyOn(BraveSearchProvider.prototype, "search");

    try {
      mockConfig.brave.apiKey = "test-brave-key";
      mockConfig.search.fallbackToBrave = false;
      engineSearch.mockRejectedValue(new Error("hub down"));

      await expect(searchWeb("q", 5)).rejects.toThrow("hub down");
      expect(braveSpy).not.toHaveBeenCalled();
    } finally {
      braveSpy.mockRestore();
    }
  });

  it("delegates to the legacy Brave provider when SEARCH_PROVIDER=brave", async () => {
    const braveSpy = vi
      .spyOn(BraveSearchProvider.prototype, "search")
      .mockResolvedValue([{ url: "https://b.com", title: "B", description: "d" }]);

    try {
      mockConfig.search.provider = "brave";
      mockConfig.brave.apiKey = "test-brave-key";

      expect(createSearchProvider()).toBeInstanceOf(BraveSearchProvider);
      const results = await searchWeb("q", 5);

      expect(results).toEqual([{ url: "https://b.com", title: "B", description: "d" }]);
      expect(hubMock.createSearchEngine).not.toHaveBeenCalled();
    } finally {
      braveSpy.mockRestore();
    }
  });

  it("HubSearchProvider implements ISearchProvider", async () => {
    engineSearch.mockResolvedValue(hubResponse([{ url: "https://a.com", title: "A", snippet: "s" }]));
    const provider = new HubSearchProvider();
    const results = await provider.search("q", 3);
    expect(results[0]).toMatchObject({ url: "https://a.com", title: "A" });
  });

  it("createSearchProvider returns the Hub provider by default", () => {
    const provider = createSearchProvider();
    expect(provider).toBeInstanceOf(HubSearchProvider);
  });

  it("unwraps DuckDuckGo redirect URLs", () => {
    const wrapped =
      "https://duckduckgo.com/l/?uddg=" +
      encodeURIComponent("https://freerollfinder.com/path") +
      "&rut=abc";
    expect(unwrapRedirectUrl(wrapped)).toBe("https://freerollfinder.com/path");
    expect(unwrapRedirectUrl("https://example.com/direct")).toBe("https://example.com/direct");
    expect(unwrapRedirectUrl("not a url")).toBe("not a url");
  });

  it("maps Hub results through unwrapRedirectUrl", async () => {
    engineSearch.mockResolvedValue(
      hubResponse([
        {
          url: "https://duckduckgo.com/l/?uddg=" + encodeURIComponent("https://real-site.com/x"),
          title: "T",
          snippet: "S",
        },
      ])
    );
    const results = await searchWeb("q", 5);
    expect(results[0]!.url).toBe("https://real-site.com/x");
  });

  it("shutdownSearch flushes the engine and is idempotent", async () => {
    engineSearch.mockResolvedValue(hubResponse([]));
    await searchWeb("q", 5);
    await shutdownSearch();
    expect(engineShutdown).toHaveBeenCalledTimes(1);
    await shutdownSearch();
    expect(engineShutdown).toHaveBeenCalledTimes(1);
  });

  it("shutdownSearch before any search is a no-op", async () => {
    await shutdownSearch();
    expect(hubMock.createSearchEngine).not.toHaveBeenCalled();
    expect(engineShutdown).not.toHaveBeenCalled();
  });
});
