import { config } from "../../shared/config";
import { logger } from "../../shared/logger";
import { ISearchProvider, SearchResult } from "../../domain";

const searchLogger = logger.child({ component: "brave-search" });

export class BraveSearchProvider implements ISearchProvider {
  private lastRequestTime = 0;

  async search(query: string, count = 20): Promise<SearchResult[]> {
    const apiKey = config.brave.apiKey;
    if (!apiKey) {
      throw new Error("BRAVE_API_KEY is required when SEARCH_PROVIDER=brave");
    }

    const now = Date.now();
    const minInterval = 1000 / config.brave.rateLimitPerSecond;
    const timeSinceLastRequest = now - this.lastRequestTime;

    if (timeSinceLastRequest < minInterval) {
      await new Promise((resolve) =>
        setTimeout(resolve, minInterval - timeSinceLastRequest),
      );
    }

    this.lastRequestTime = Date.now();

    const url = new URL(`${config.brave.baseUrl}/res/v1/web/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("count", count.toString());
    url.searchParams.set("safesearch", "moderate");
    url.searchParams.set("text_decorations", "false");

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(url.toString(), {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": apiKey,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `Brave Search API error: ${response.status} - ${errorText}`,
        );
      }

      const data = await response.json();
      return (data.web?.results ?? []).map((r: any) => ({
        url: r.url,
        title: r.title,
        description: r.description,
      }));
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      searchLogger.error({ error: errMsg, query }, "Brave search failed");
      throw error;
    }
  }
}
