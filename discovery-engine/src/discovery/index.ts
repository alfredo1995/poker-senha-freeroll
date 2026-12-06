import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { addCrawlJob, addParseJob, addSourceExpansionJob } from "../orchestrator/queues.js";
import {
  upsertDiscoveryQuery,
  getActiveDiscoveryQueries,
  updateDiscoveryQueryRun,
  upsertSource,
  upsertSourceDocument,
  insertSourceLink,
  getUnprocessedSourceLinks,
  markSourceLinkProcessed,
} from "../db/supabase.js";
import { SourceType, DiscoveryQueryCategory } from "../shared/types.js";
import { scoreDiscoveredSourceLink } from "../scoring.js";

const discoveryLogger = logger.child({ component: "discovery" });

// Brave Search API client
interface BraveSearchResult {
  type: string;
  url: string;
  title: string;
  description: string;
  age?: string;
  language?: string;
  family_friendly?: boolean;
}

interface BraveSearchResponse {
  web?: {
    results: BraveSearchResult[];
  };
  videos?: {
    results: BraveSearchResult[];
  };
}

class BraveSearchClient {
  private baseUrl: string;
  private apiKey: string;
  private rateLimitPerSecond: number;
  private lastRequestTime: number = 0;

  constructor() {
    this.baseUrl = config.brave.baseUrl;
    this.apiKey = config.brave.apiKey;
    this.rateLimitPerSecond = config.brave.rateLimitPerSecond;
  }

  async search(query: string, count: number = 20): Promise<BraveSearchResult[]> {
    // Rate limiting
    const now = Date.now();
    const minInterval = 1000 / this.rateLimitPerSecond;
    const timeSinceLastRequest = now - this.lastRequestTime;

    if (timeSinceLastRequest < minInterval) {
      await new Promise(resolve => setTimeout(resolve, minInterval - timeSinceLastRequest));
    }

    this.lastRequestTime = Date.now();

    const url = new URL(`${this.baseUrl}/res/v1/web/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("count", Math.min(count, 20).toString());
    url.searchParams.set("safesearch", "moderate");
    url.searchParams.set("text_decorations", "false");

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(url.toString(), {
        headers: {
          "Accept": "application/json",
          "X-Subscription-Token": this.apiKey,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Brave Search API error: ${response.status} - ${errorText}`);
      }

      const data: BraveSearchResponse = await response.json();
      return data.web?.results ?? [];
    } catch (error) {
      discoveryLogger.error({ error: error instanceof Error ? { message: error.message, stack: error.stack } : error, query }, "Brave search failed");
      throw error;
    }
  }

  async searchVideos(query: string, count: number = 10): Promise<BraveSearchResult[]> {
    const now = Date.now();
    const minInterval = 1000 / this.rateLimitPerSecond;
    const timeSinceLastRequest = now - this.lastRequestTime;

    if (timeSinceLastRequest < minInterval) {
      await new Promise(resolve => setTimeout(resolve, minInterval - timeSinceLastRequest));
    }

    this.lastRequestTime = Date.now();

    const url = new URL(`${this.baseUrl}/res/v1/videos/search`);
    url.searchParams.set("q", query);
    url.searchParams.set("count", Math.min(count, 20).toString());
    url.searchParams.set("safesearch", "moderate");

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(url.toString(), {
        headers: {
          "Accept": "application/json",
          "X-Subscription-Token": this.apiKey,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Brave Video Search API error: ${response.status} - ${errorText}`);
      }

      const data: BraveSearchResponse = await response.json();
      return data.videos?.results ?? [];
    } catch (error) {
      discoveryLogger.error({ error: error instanceof Error ? { message: error.message, stack: error.stack } : error, query }, "Brave video search failed");
      throw error;
    }
  }
}

const braveClient = new BraveSearchClient();

// Query generator
const BASE_QUERIES = {
  en: {
    password: [
      "freeroll password",
      "poker freeroll password",
      "password freeroll today",
      "daily freeroll password",
      "private freeroll password",
      "poker tournament password",
      "freeroll password site:reddit.com",
      "freeroll password site:youtube.com",
    ],
    schedule: [
      "poker freeroll schedule today",
      "freeroll calendar",
      "poker tournament schedule freeroll",
      "upcoming poker freerolls",
    ],
    promotion: [
      "poker promotion freeroll",
      "free poker tournament promotion",
      "poker site freeroll promotion",
    ],
  },
  pt: {
    password: [
      "senha freeroll",
      "senha torneio poker",
      "freeroll hoje senha",
      "torneio gratuito poker senha",
      "senha poker freeroll",
      "senha freeroll pokerstars",
      "senha freeroll ggpoker",
    ],
    schedule: [
      "calendário freeroll poker",
      "freeroll poker hoje",
      "torneios grátis poker hoje",
    ],
    promotion: [
      "promoção freeroll poker",
      "torneio grátis poker promoção",
    ],
  },
  es: {
    password: [
      "contraseña freeroll",
      "password poker gratis",
      "freeroll contraseña hoy",
      "contraseña torneo poker gratis",
    ],
    schedule: [
      "calendario freeroll poker",
      "torneos gratis poker hoy",
    ],
  },
};

const ROOM_QUERIES = {
  en: [
    "GGPoker freeroll password",
    "ACR freeroll password",
    "PokerStars freeroll password",
    "PartyPoker freeroll password",
    "WPT Global freeroll password",
    "CoinPoker freeroll password",
    "888poker freeroll password",
    "RedStar freeroll password",
    "PokerKing freeroll password",
    "Suprema freeroll password",
    "BetOnline freeroll password",
    "7K Poker freeroll password",
    "ChampionPoker freeroll password",
    "KKPoker freeroll password",
    "Ignition freeroll password",
    "YaPoker freeroll password",
    "JackPoker freeroll password",
    "PPPoker freeroll password",
  ],
  pt: [
    "senha freeroll GGPoker",
    "senha freeroll ACR",
    "senha freeroll PokerStars",
    "senha freeroll PartyPoker",
    "senha freeroll CoinPoker",
  ],
};

// Community / forum / aggregator queries. These target open pages where the
// runner passes directly (200) and passwords actually appear, so the graph
// grows without extra search spend.
const COMMUNITY_QUERIES = {
  en: [
    "freeroll password site:reddit.com/r/poker",
    "freeroll password site:2plus2.com",
    "freeroll password site:cardschat.com",
    "freeroll password site:pokerforums.com",
    "freeroll password forum thread",
    "poker freeroll passwords list",
    "freeroll password aggregator",
    "daily freeroll password thread",
  ],
  pt: [
    "senha freeroll forum poker",
    "senha freeroll comunidade poker",
    "freeroll senha site:reddit.com/r/pokerbr",
    "lista senhas freeroll poker",
    "senha freeroll poker forum brasil",
  ],
  es: [
    "contraseña freeroll foro poker",
    "freeroll contraseña comunidad",
    "lista contraseñas freeroll poker",
  ],
};

// Extra open sources to widen the graph (forums, aggregators, communities).
const EXTRA_SOURCE_QUERIES: Array<{ query: string; language: string }> = [
  { query: "freeroll password site:canadianpoker.com", language: "en" },
  { query: "freeroll password site:pokerwired.com", language: "en" },
  { query: "freeroll password site:cardschat.com", language: "en" },
  { query: "freeroll password site:worldpokertour.com", language: "en" },
  { query: "freeroll password site:worldpokerdeals.com", language: "en" },
  { query: "freeroll password site:pokerdicas.com", language: "pt" },
  { query: "senha freeroll site:pokerdicas.com", language: "pt" },
  { query: "GGPoker freeroll password telegram channel", language: "en" },
  { query: "freeroll password reddit GGPoker", language: "en" },
];

// Query evolution: bounded variants that test new terms/places/formats. The
// cycle measures each query's success_rate and prioritizes winners, so only
// variants that actually return sources keep running (saves free-tier budget).
const QUERY_VARIANTS: Array<{ query: string; language: string }> = [
  { query: "freeroll password today 2026", language: "en" },
  { query: "poker freeroll password now", language: "en" },
  { query: "freeroll passwords list today", language: "en" },
  { query: "senha freeroll hoje 2026", language: "pt" },
  { query: "senha freeroll agora poker", language: "pt" },
  { query: "lista senhas freeroll hoje", language: "pt" },
  { query: "contraseña freeroll hoy 2026", language: "es" },
  { query: "freeroll password site:twitter.com", language: "en" },
  { query: "freeroll password site:facebook.com", language: "en" },
  { query: "freeroll password site:discord.com", language: "en" },
  { query: "poker freeroll password blog", language: "en" },
  { query: "freeroll password telegram", language: "en" },
];

export function generateDiscoveryQueries(): Array<{
  query: string;
  language: string;
  category: DiscoveryQueryCategory;
  room?: string;
}> {
  const queries: Array<{
    query: string;
    language: string;
    category: DiscoveryQueryCategory;
    room?: string;
  }> = [];

  // Add base queries
  for (const [lang, categories] of Object.entries(BASE_QUERIES)) {
    for (const [category, queryList] of Object.entries(categories)) {
      for (const query of queryList) {
        queries.push({
          query,
          language: lang,
          category: category as DiscoveryQueryCategory,
        });
      }
    }
  }

  // Add room-specific queries
  for (const [lang, queryList] of Object.entries(ROOM_QUERIES)) {
    for (const query of queryList) {
      const roomMatch = query.match(
        /^(GGPoker|ACR|PokerStars|PartyPoker|WPT(?:\s+Global)?|CoinPoker|888poker|RedStar|PokerKing|Suprema|BetOnline|7K\s+Poker|ChampionPoker|KKPoker|Ignition|YaPoker|JackPoker|PPPoker)/i,
      );
      queries.push({
        query,
        language: lang,
        category: DiscoveryQueryCategory.RoomSpecific,
        room: roomMatch ? roomMatch[1] : undefined,
      });
    }
  }

  // Add community/forum/aggregator queries (open pages the runner can read).
  for (const [lang, queryList] of Object.entries(COMMUNITY_QUERIES)) {
    for (const query of queryList) {
      queries.push({
        query,
        language: lang,
        category: DiscoveryQueryCategory.Password,
      });
    }
  }

  // Add evolution variants (new terms/places/formats to test).
  for (const variant of QUERY_VARIANTS) {
    queries.push({
      query: variant.query,
      language: variant.language,
      category: DiscoveryQueryCategory.Password,
    });
  }

  // Add extra open-source queries (forums/aggregators/communities).
  for (const source of EXTRA_SOURCE_QUERIES) {
    queries.push({
      query: source.query,
      language: source.language,
      category: DiscoveryQueryCategory.Password,
    });
  }

  return queries;
}

// Initialize discovery queries in database
export async function initializeDiscoveryQueries(): Promise<void> {
  const queries = generateDiscoveryQueries();
  discoveryLogger.info({ count: queries.length }, "Initializing discovery queries");

  for (const q of queries) {
    await upsertDiscoveryQuery({
      query: q.query,
      language: q.language,
      category: q.category,
      room: q.room ?? null,
    });
  }
}

// Main discovery worker
export async function runDiscoveryCycle(): Promise<void> {
  discoveryLogger.info("Starting discovery cycle");

  const queries = await getActiveDiscoveryQueries(config.discovery.maxQueriesPerRun);
  discoveryLogger.info({ count: queries.length }, "Active queries to process");

  let totalResults = 0;
  let totalNewSources = 0;

  for (const query of queries) {
    try {
      discoveryLogger.debug({ query: query.query, language: query.language }, "Executing search");

      const results = await braveClient.search(query.query, config.discovery.maxResultsPerQuery);

      discoveryLogger.debug({ query: query.query, results: results.length }, "Search completed");

      let newSourcesFromQuery = 0;

      for (const result of results) {
        try {
          // Skip non-HTTP URLs
          if (!result.url.startsWith("http://") && !result.url.startsWith("https://")) {
            continue;
          }

          const urlObj = new URL(result.url);
          const domain = urlObj.hostname.replace("www.", "");

          // Classify source type
          let sourceType = SourceType.Web;
          if (domain.includes("youtube.com") || domain.includes("youtu.be")) {
            sourceType = SourceType.Video;
          } else if (result.url.includes("/feed") || result.url.includes(".xml") || result.url.includes("rss")) {
            sourceType = SourceType.RSS;
          } else if (domain.includes("reddit.com")) {
            sourceType = SourceType.Social;
          }

          // Calculate initial relevance score based on query category
          let relevanceScore = 10;
          if (query.category === "password") relevanceScore = 30;
          else if (query.category === "room_specific") relevanceScore = 25;
          else if (query.category === "schedule") relevanceScore = 20;
          else if (query.category === "promotion") relevanceScore = 15;

          // Boost score for known poker domains and open community/aggregator sources.
          const pokerDomains = [
            "poker", "freeroll", "cardschat", "pokernews", "pokertournament",
            "freerollpassword", "pokerfreeroll", "pokerforum", "2plus2",
            "ggpoker", "acrpoker", "pokerstars", "partypoker", "wpt",
            "coinpoker", "888poker", "redstarpoker", "pppoker",
            "reddit.com", "pokerforums", "cardmates", "freerolltracker",
            "freerollsdb", "freeroll.today", "educapoker"
          ];
          if (pokerDomains.some(d => domain.includes(d))) {
            relevanceScore += 20;
          }

          // Only add sources above minimum relevance
          if (relevanceScore >= config.discovery.minRelevanceScore) {
            const sourceId = await upsertSource({
              url: result.url,
              domain,
              sourceType,
              discoveryOrigin: `search:${query.query}`,
              relevanceScore,
              checkIntervalMinutes: relevanceScore > 50 ? 15 : relevanceScore > 30 ? 60 : 240,
              metadata: {
                title: result.title,
                description: result.description,
                query: query.query,
                language: query.language,
                category: query.category,
              },
            });
            newSourcesFromQuery++;
            totalNewSources++;
          }

          totalResults++;
        } catch (urlError) {
          discoveryLogger.debug({ error: urlError, url: result.url }, "Failed to process search result");
        }
      }

      await updateDiscoveryQueryRun(query.id, true);
      discoveryLogger.debug({ query: query.query, newSources: newSourcesFromQuery }, "Query processed");
    } catch (error) {
      discoveryLogger.error({ error, query: query.query }, "Discovery query failed");
      await updateDiscoveryQueryRun(query.id, false);
    }
  }

  discoveryLogger.info({ totalResults, totalNewSources }, "Discovery cycle completed");

  // Trigger source expansion for new sources
  if (config.discovery.sourceExpansionEnabled && totalNewSources > 0) {
    discoveryLogger.info("Triggering source expansion for new sources");
    // This will be handled by the source expansion worker
  }
}

// Source expansion - discover new URLs from collected documents
export async function runSourceExpansion(): Promise<void> {
  discoveryLogger.info("Starting source expansion");

  const links = await getUnprocessedSourceLinks(config.discovery.maxNewSourcesPerRun * 5);
  discoveryLogger.info({ count: links.length }, "Unprocessed links to analyze");

  for (const link of links) {
    try {
      const relevanceScore = scoreDiscoveredSourceLink(
        link.discovered_url,
        link.classification,
      );
      if (relevanceScore < config.discovery.minRelevanceScore) {
        await markSourceLinkProcessed(link.id);
        continue;
      }

      const urlObj = new URL(link.discovered_url);
      const domain = urlObj.hostname.replace("www.", "");

      // Classify
      let sourceType = SourceType.Web;
      if (domain.includes("youtube.com") || domain.includes("youtu.be")) {
        sourceType = SourceType.Video;
      } else if (link.discovered_url.includes("/feed") || link.discovered_url.includes(".xml")) {
        sourceType = SourceType.RSS;
      }

      await upsertSource({
        url: link.discovered_url,
        domain,
        sourceType,
        discoveryOrigin: `expansion:${link.source_document_id}`,
        relevanceScore,
        checkIntervalMinutes: relevanceScore >= 50 ? 30 : 120,
      });

      await markSourceLinkProcessed(link.id);
    } catch (error) {
      discoveryLogger.debug({ error, url: link.discovered_url }, "Failed to process discovered link");
      await markSourceLinkProcessed(link.id);
    }
  }

  discoveryLogger.info("Source expansion completed");
}