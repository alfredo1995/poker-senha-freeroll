"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateDiscoveryQueries = generateDiscoveryQueries;
exports.initializeDiscoveryQueries = initializeDiscoveryQueries;
exports.runDiscoveryCycle = runDiscoveryCycle;
exports.runSourceExpansion = runSourceExpansion;
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const supabase_js_1 = require("../db/supabase.js");
const types_js_1 = require("../shared/types.js");
const discoveryLogger = logger_js_1.logger.child({ component: "discovery" });
class BraveSearchClient {
    baseUrl;
    apiKey;
    rateLimitPerSecond;
    lastRequestTime = 0;
    constructor() {
        this.baseUrl = config_js_1.config.brave.baseUrl;
        this.apiKey = config_js_1.config.brave.apiKey;
        this.rateLimitPerSecond = config_js_1.config.brave.rateLimitPerSecond;
    }
    async search(query, count = 20) {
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
        url.searchParams.set("count", count.toString());
        url.searchParams.set("safesearch", "moderate");
        url.searchParams.set("text_decorations", "false");
        try {
            const response = await fetch(url.toString(), {
                headers: {
                    "Accept": "application/json",
                    "X-Subscription-Token": this.apiKey,
                },
            });
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Brave Search API error: ${response.status} - ${errorText}`);
            }
            const data = await response.json();
            return data.web?.results ?? [];
        }
        catch (error) {
            discoveryLogger.error({ error, query }, "Brave search failed");
            throw error;
        }
    }
    async searchVideos(query, count = 10) {
        const now = Date.now();
        const minInterval = 1000 / this.rateLimitPerSecond;
        const timeSinceLastRequest = now - this.lastRequestTime;
        if (timeSinceLastRequest < minInterval) {
            await new Promise(resolve => setTimeout(resolve, minInterval - timeSinceLastRequest));
        }
        this.lastRequestTime = Date.now();
        const url = new URL(`${this.baseUrl}/res/v1/videos/search`);
        url.searchParams.set("q", query);
        url.searchParams.set("count", count.toString());
        url.searchParams.set("safesearch", "moderate");
        try {
            const response = await fetch(url.toString(), {
                headers: {
                    "Accept": "application/json",
                    "X-Subscription-Token": this.apiKey,
                },
            });
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Brave Video Search API error: ${response.status} - ${errorText}`);
            }
            const data = await response.json();
            return data.videos?.results ?? [];
        }
        catch (error) {
            discoveryLogger.error({ error, query }, "Brave video search failed");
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
function generateDiscoveryQueries() {
    const queries = [];
    // Add base queries
    for (const [lang, categories] of Object.entries(BASE_QUERIES)) {
        for (const [category, queryList] of Object.entries(categories)) {
            for (const query of queryList) {
                queries.push({
                    query,
                    language: lang,
                    category: category,
                });
            }
        }
    }
    // Add room-specific queries
    for (const [lang, queryList] of Object.entries(ROOM_QUERIES)) {
        for (const query of queryList) {
            const roomMatch = query.match(/^(GGPoker|ACR|PokerStars|PartyPoker|WPT|CoinPoker|888poker|RedStar|PPPoker)/i);
            queries.push({
                query,
                language: lang,
                category: types_js_1.DiscoveryQueryCategory.RoomSpecific,
                room: roomMatch ? roomMatch[1] : undefined,
            });
        }
    }
    return queries;
}
// Initialize discovery queries in database
async function initializeDiscoveryQueries() {
    const queries = generateDiscoveryQueries();
    discoveryLogger.info({ count: queries.length }, "Initializing discovery queries");
    for (const q of queries) {
        await (0, supabase_js_1.upsertDiscoveryQuery)({
            query: q.query,
            language: q.language,
            category: q.category,
            room: q.room ?? null,
        });
    }
}
// Main discovery worker
async function runDiscoveryCycle() {
    discoveryLogger.info("Starting discovery cycle");
    const queries = await (0, supabase_js_1.getActiveDiscoveryQueries)(config_js_1.config.discovery.maxQueriesPerRun);
    discoveryLogger.info({ count: queries.length }, "Active queries to process");
    let totalResults = 0;
    let totalNewSources = 0;
    for (const query of queries) {
        try {
            discoveryLogger.debug({ query: query.query, language: query.language }, "Executing search");
            const results = await braveClient.search(query.query, config_js_1.config.discovery.maxResultsPerQuery);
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
                    let sourceType = types_js_1.SourceType.Web;
                    if (domain.includes("youtube.com") || domain.includes("youtu.be")) {
                        sourceType = types_js_1.SourceType.Video;
                    }
                    else if (result.url.includes("/feed") || result.url.includes(".xml") || result.url.includes("rss")) {
                        sourceType = types_js_1.SourceType.RSS;
                    }
                    else if (domain.includes("reddit.com")) {
                        sourceType = types_js_1.SourceType.Social;
                    }
                    // Calculate initial relevance score based on query category
                    let relevanceScore = 10;
                    if (query.category === "password")
                        relevanceScore = 30;
                    else if (query.category === "room_specific")
                        relevanceScore = 25;
                    else if (query.category === "schedule")
                        relevanceScore = 20;
                    else if (query.category === "promotion")
                        relevanceScore = 15;
                    // Boost score for known poker domains
                    const pokerDomains = [
                        "poker", "freeroll", "cardschat", "pokernews", "pokertournament",
                        "freerollpassword", "pokerfreeroll", "pokerforum", "2plus2",
                        "ggpoker", "acrpoker", "pokerstars", "partypoker", "wpt",
                        "coinpoker", "888poker", "redstarpoker", "pppoker"
                    ];
                    if (pokerDomains.some(d => domain.includes(d))) {
                        relevanceScore += 20;
                    }
                    // Only add sources above minimum relevance
                    if (relevanceScore >= config_js_1.config.discovery.minRelevanceScore) {
                        const sourceId = await (0, supabase_js_1.upsertSource)({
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
                }
                catch (urlError) {
                    discoveryLogger.debug({ error: urlError, url: result.url }, "Failed to process search result");
                }
            }
            await (0, supabase_js_1.updateDiscoveryQueryRun)(query.id, true);
            discoveryLogger.debug({ query: query.query, newSources: newSourcesFromQuery }, "Query processed");
        }
        catch (error) {
            discoveryLogger.error({ error, query: query.query }, "Discovery query failed");
            await (0, supabase_js_1.updateDiscoveryQueryRun)(query.id, false);
        }
    }
    discoveryLogger.info({ totalResults, totalNewSources }, "Discovery cycle completed");
    // Trigger source expansion for new sources
    if (config_js_1.config.discovery.sourceExpansionEnabled && totalNewSources > 0) {
        discoveryLogger.info("Triggering source expansion for new sources");
        // This will be handled by the source expansion worker
    }
}
// Source expansion - discover new URLs from collected documents
async function runSourceExpansion() {
    discoveryLogger.info("Starting source expansion");
    const links = await (0, supabase_js_1.getUnprocessedSourceLinks)(config_js_1.config.discovery.maxNewSourcesPerRun * 5);
    discoveryLogger.info({ count: links.length }, "Unprocessed links to analyze");
    for (const link of links) {
        try {
            const urlObj = new URL(link.discovered_url);
            const domain = urlObj.hostname.replace("www.", "");
            // Classify
            let sourceType = types_js_1.SourceType.Web;
            if (domain.includes("youtube.com") || domain.includes("youtu.be")) {
                sourceType = types_js_1.SourceType.Video;
            }
            else if (link.discovered_url.includes("/feed") || link.discovered_url.includes(".xml")) {
                sourceType = types_js_1.SourceType.RSS;
            }
            // Simple relevance scoring based on classification
            let relevanceScore = 5;
            if (link.classification === "poker")
                relevanceScore = 25;
            else if (link.classification === "freeroll")
                relevanceScore = 35;
            else if (link.classification === "password")
                relevanceScore = 40;
            if (relevanceScore >= config_js_1.config.discovery.minRelevanceScore) {
                await (0, supabase_js_1.upsertSource)({
                    url: link.discovered_url,
                    domain,
                    sourceType,
                    discoveryOrigin: `expansion:${link.source_document_id}`,
                    relevanceScore,
                    checkIntervalMinutes: relevanceScore > 30 ? 30 : 120,
                });
            }
            await (0, supabase_js_1.markSourceLinkProcessed)(link.id);
        }
        catch (error) {
            discoveryLogger.debug({ error, url: link.discovered_url }, "Failed to process discovered link");
            await (0, supabase_js_1.markSourceLinkProcessed)(link.id);
        }
    }
    discoveryLogger.info("Source expansion completed");
}
//# sourceMappingURL=index.js.map