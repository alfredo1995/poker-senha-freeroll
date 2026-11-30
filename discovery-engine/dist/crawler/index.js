"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.crawlStaticPage = crawlStaticPage;
exports.crawlRSSFeed = crawlRSSFeed;
exports.crawlSitemap = crawlSitemap;
exports.crawlSource = crawlSource;
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const node_crypto_1 = require("node:crypto");
const cheerio_1 = require("cheerio");
const rss_parser_1 = __importDefault(require("rss-parser"));
const queues_js_1 = require("../orchestrator/queues.js");
const supabase_js_1 = require("../db/supabase.js");
const types_js_1 = require("../shared/types.js");
const crawlerLogger = logger_js_1.logger.child({ component: "crawler" });
const rssParser = new rss_parser_1.default();
// HTTP crawler for static pages
async function crawlStaticPage(url) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config_js_1.config.crawler.timeoutMs);
    try {
        const response = await fetch(url, {
            signal: controller.signal,
            headers: {
                "User-Agent": config_js_1.config.crawler.userAgent,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.5",
            },
            redirect: "follow",
        });
        clearTimeout(timeoutId);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const contentType = response.headers.get("content-type") ?? "";
        const html = await response.text();
        const $ = (0, cheerio_1.load)(html);
        // Extract title
        const title = $("title").first().text().trim() || null;
        // Remove script, style, nav, footer, header, aside
        $("script, style, nav, footer, header, aside, .ads, .advertisement, .cookie, .popup, .modal").remove();
        // Extract main text content
        let rawText = "";
        const mainSelectors = ["main", "article", ".content", ".post", ".entry", "#content", ".main"];
        for (const selector of mainSelectors) {
            const element = $(selector).first();
            if (element.length) {
                rawText = element.text().replace(/\s+/g, " ").trim();
                break;
            }
        }
        // Fallback to body
        if (!rawText) {
            rawText = $("body").text().replace(/\s+/g, " ").trim();
        }
        // Extract links
        const links = [];
        $("a[href]").each((_, el) => {
            const href = $(el).attr("href");
            if (!href)
                return;
            try {
                const absoluteUrl = new URL(href, url).href;
                const linkText = $(el).text().toLowerCase();
                let classification = null;
                if (linkText.includes("freeroll") || linkText.includes("password") || linkText.includes("senha")) {
                    classification = "freeroll";
                }
                else if (linkText.includes("poker") || linkText.includes("tournament")) {
                    classification = "poker";
                }
                links.push({ url: absoluteUrl, classification });
            }
            catch {
                // Invalid URL, skip
            }
        });
        // Detect published date
        let publishedAt = null;
        const dateSelectors = [
            'meta[property="article:published_time"]',
            'meta[name="pubdate"]',
            'meta[name="publishdate"]',
            'time[datetime]',
            ".published",
            ".date",
            ".post-date",
        ];
        for (const selector of dateSelectors) {
            const element = $(selector).first();
            if (element.length) {
                const datetime = element.attr("datetime") || element.attr("content") || element.text();
                if (datetime) {
                    const parsed = new Date(datetime);
                    if (!isNaN(parsed.getTime())) {
                        publishedAt = parsed;
                        break;
                    }
                }
            }
        }
        const contentHash = (0, node_crypto_1.createHash)("sha256").update(rawText).digest("hex").slice(0, 32);
        return {
            url,
            title,
            contentHash,
            rawText,
            publishedAt,
            links,
            metadata: { contentType },
        };
    }
    catch (error) {
        clearTimeout(timeoutId);
        throw error;
    }
}
// RSS crawler
async function crawlRSSFeed(url) {
    try {
        const feed = await rssParser.parseURL(url);
        const results = [];
        for (const item of feed.items) {
            if (!item.link)
                continue;
            const content = `${item.title ?? ""} ${item.content ?? item.contentSnippet ?? ""}`;
            const contentHash = (0, node_crypto_1.createHash)("sha256").update(content).digest("hex").slice(0, 32);
            let publishedAt = null;
            if (item.pubDate) {
                publishedAt = new Date(item.pubDate);
            }
            else if (item.isoDate) {
                publishedAt = new Date(item.isoDate);
            }
            // Extract links from content
            const links = [];
            const $ = (0, cheerio_1.load)(item.content ?? item.contentSnippet ?? "");
            $("a[href]").each((_, el) => {
                const href = $(el).attr("href");
                if (!href)
                    return;
                try {
                    const absoluteUrl = new URL(href, url).href;
                    links.push({ url: absoluteUrl, classification: "poker" });
                }
                catch { }
            });
            results.push({
                url: item.link,
                title: item.title ?? null,
                contentHash,
                rawText: content,
                publishedAt,
                links,
                metadata: { guid: item.guid, categories: item.categories },
            });
        }
        return results;
    }
    catch (error) {
        crawlerLogger.error({ error, url }, "RSS crawl failed");
        throw error;
    }
}
// Sitemap crawler
async function crawlSitemap(url) {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), config_js_1.config.crawler.timeoutMs);
        const response = await fetch(url, {
            signal: controller.signal,
            headers: { "User-Agent": config_js_1.config.crawler.userAgent },
        });
        clearTimeout(timeoutId);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const xml = await response.text();
        const $ = (0, cheerio_1.load)(xml, { xmlMode: true });
        const urls = [];
        $("url > loc, sitemap > loc").each((_, el) => {
            const loc = $(el).text().trim();
            if (loc)
                urls.push(loc);
        });
        return urls;
    }
    catch (error) {
        crawlerLogger.error({ error, url }, "Sitemap crawl failed");
        return [];
    }
}
// Main crawl function - routes to appropriate crawler
async function crawlSource(sourceId, url, sourceType) {
    crawlerLogger.debug({ sourceId, url, sourceType }, "Starting crawl");
    try {
        let results = [];
        switch (sourceType) {
            case types_js_1.SourceType.RSS:
                results = await crawlRSSFeed(url);
                break;
            case types_js_1.SourceType.Sitemap:
                const sitemapUrls = await crawlSitemap(url);
                crawlerLogger.info({ sourceId, count: sitemapUrls.length }, "Sitemap URLs found");
                // Add discovered URLs as source links
                for (const su of sitemapUrls) {
                    await (0, supabase_js_1.insertSourceLink)({
                        sourceDocumentId: sourceId, // Using sourceId as placeholder
                        discoveredUrl: su,
                        classification: "poker",
                    });
                }
                await (0, supabase_js_1.updateSourceCheck)(sourceId, true, 5);
                return;
            default:
                const result = await crawlStaticPage(url);
                results = [result];
        }
        let newDocuments = 0;
        for (const result of results) {
            const { id, isNew } = await (0, supabase_js_1.upsertSourceDocument)({
                sourceId,
                canonicalUrl: result.url,
                title: result.title,
                contentHash: result.contentHash,
                rawText: result.rawText,
                publishedAt: result.publishedAt,
                metadata: result.metadata,
            });
            if (isNew) {
                newDocuments++;
                // Queue for parsing
                await (0, queues_js_1.addParseJob)({
                    documentId: id,
                    sourceId,
                    url: result.url,
                    rawText: result.rawText,
                    sourceType,
                });
                // Store discovered links
                for (const link of result.links) {
                    await (0, supabase_js_1.insertSourceLink)({
                        sourceDocumentId: id,
                        discoveredUrl: link.url,
                        classification: link.classification,
                    });
                }
            }
        }
        // Update source check with relevance delta based on new documents
        const relevanceDelta = newDocuments > 0 ? Math.min(newDocuments * 2, 10) : -2;
        await (0, supabase_js_1.updateSourceCheck)(sourceId, true, relevanceDelta);
        crawlerLogger.info({ sourceId, newDocuments, totalResults: results.length }, "Crawl completed");
    }
    catch (error) {
        crawlerLogger.error({ error, sourceId, url }, "Crawl failed");
        await (0, supabase_js_1.updateSourceCheck)(sourceId, false, -10);
        throw error;
    }
}
//# sourceMappingURL=index.js.map