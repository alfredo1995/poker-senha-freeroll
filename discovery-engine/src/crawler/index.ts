import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { createHash } from "node:crypto";
import { load } from "cheerio";
import Parser from "rss-parser";
import { addParseJob } from "../orchestrator/queues.js";
import {
  upsertSourceDocument,
  insertSourceLink,
  updateSourceCheck,
} from "../db/supabase.js";
import { SourceType } from "../shared/types.js";

const crawlerLogger = logger.child({ component: "crawler" });

const rssParser = new Parser();

// robots.txt cache per host (avoids refetching within a run).
const robotsCache = new Map<string, string>();
const userAgentToken = "freerolldiscoverybot";

async function robotsAllowed(url: string): Promise<boolean> {
  if (!config.crawler.respectRobotsTxt) return true;
  try {
    const parsed = new URL(url);
    const origin = parsed.origin;
    let robots = robotsCache.get(origin);
    if (robots === undefined) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          signal: controller.signal,
          headers: { "User-Agent": config.crawler.userAgent },
        });
        robots = res.ok ? await res.text() : "";
      } catch {
        robots = "";
      } finally {
        clearTimeout(timeoutId);
      }
      robotsCache.set(origin, robots);
    }
    if (!robots) return true;

    // Minimal RFC: find a matching User-agent group, then Disallow prefixes.
    const groups = robots.split(/\n(?=[A-Za-z])/g);
    let applies = false;
    const disallow: string[] = [];
    for (const raw of groups) {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let match = false;
      const localDisallow: string[] = [];
      for (const line of lines) {
        const m = line.match(/^User-agent:\s*(.+)$/i);
        if (m) {
          const agent = m[1].trim().toLowerCase();
          if (agent === "*" || agent === userAgentToken) match = agent === userAgentToken ? true : match;
        }
        const d = line.match(/^Disallow:\s*(.*)$/i);
        if (d) localDisallow.push(d[1].trim());
      }
      if (match) {
        applies = true;
        disallow.push(...localDisallow);
      } else if (!applies && lines.some((l) => /^User-agent:\s*\*$/i.test(l))) {
        applies = true;
        disallow.push(...localDisallow);
      }
    }
    if (!applies) return true;
    const path = parsed.pathname + parsed.search;
    for (const rule of disallow) {
      if (!rule) continue;
      const prefix = rule.replace(/\*$/, "");
      if (path.startsWith(prefix)) return false;
    }
    return true;
  } catch {
    return true;
  }
}

interface CrawlResult {
  url: string;
  title: string | null;
  contentHash: string;
  rawText: string;
  publishedAt: Date | null;
  links: Array<{ url: string; classification: string | null }>;
  metadata: Record<string, unknown>;
}

// HTTP crawler for static pages
export async function crawlStaticPage(url: string): Promise<CrawlResult> {
  if (!(await robotsAllowed(url))) {
    throw new Error("robots.txt disallows crawling this URL");
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.crawler.timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": config.crawler.userAgent,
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

    const $ = load(html);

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
    const links: Array<{ url: string; classification: string | null }> = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;

      try {
        const absoluteUrl = new URL(href, url).href;
        const linkText = $(el).text().toLowerCase();
        let classification: string | null = null;

        if (linkText.includes("freeroll") || linkText.includes("password") || linkText.includes("senha")) {
          classification = "freeroll";
        } else if (linkText.includes("poker") || linkText.includes("tournament")) {
          classification = "poker";
        }

        links.push({ url: absoluteUrl, classification });
      } catch {
        // Invalid URL, skip
      }
    });

    // Detect published date
    let publishedAt: Date | null = null;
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

    const contentHash = createHash("sha256").update(rawText).digest("hex").slice(0, 32);

    return {
      url,
      title,
      contentHash,
      rawText,
      publishedAt,
      links,
      metadata: { contentType },
    };
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// RSS crawler
export async function crawlRSSFeed(url: string): Promise<CrawlResult[]> {
  try {
    const feed = await rssParser.parseURL(url);
    const results: CrawlResult[] = [];

    for (const item of feed.items) {
      if (!item.link) continue;

      const content = `${item.title ?? ""} ${item.content ?? item.contentSnippet ?? ""}`;
      const contentHash = createHash("sha256").update(content).digest("hex").slice(0, 32);

      let publishedAt: Date | null = null;
      if (item.pubDate) {
        publishedAt = new Date(item.pubDate);
      } else if (item.isoDate) {
        publishedAt = new Date(item.isoDate);
      }

      // Extract links from content
      const links: Array<{ url: string; classification: string | null }> = [];
      const $ = load(item.content ?? item.contentSnippet ?? "");
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        try {
          const absoluteUrl = new URL(href, url).href;
          links.push({ url: absoluteUrl, classification: "poker" });
        } catch {}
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
  } catch (error) {
    crawlerLogger.error({ error, url }, "RSS crawl failed");
    throw error;
  }
}

// Sitemap crawler
export async function crawlSitemap(url: string): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config.crawler.timeoutMs);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": config.crawler.userAgent },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const xml = await response.text();
    const $ = load(xml, { xmlMode: true });

    const urls: string[] = [];
    $("url > loc, sitemap > loc").each((_, el) => {
      const loc = $(el).text().trim();
      if (loc) urls.push(loc);
    });

    return urls;
  } catch (error) {
    crawlerLogger.error({ error, url }, "Sitemap crawl failed");
    return [];
  }
}

// Main crawl function - routes to appropriate crawler
export async function crawlSource(sourceId: string, url: string, sourceType: SourceType): Promise<void> {
  crawlerLogger.debug({ sourceId, url, sourceType }, "Starting crawl");

  try {
    let results: CrawlResult[] = [];

    switch (sourceType) {
      case SourceType.RSS:
        results = await crawlRSSFeed(url);
        break;
      case SourceType.Sitemap:
        const sitemapUrls = await crawlSitemap(url);
        crawlerLogger.info({ sourceId, count: sitemapUrls.length }, "Sitemap URLs found");
        // Add discovered URLs as source links
        for (const su of sitemapUrls) {
          await insertSourceLink({
            sourceDocumentId: sourceId, // Using sourceId as placeholder
            discoveredUrl: su,
            classification: "poker",
          });
        }
        await updateSourceCheck(sourceId, true, 5);
        return;
      default:
        const result = await crawlStaticPage(url);
        results = [result];
    }

    let newDocuments = 0;
    for (const result of results) {
      const { id, isNew } = await upsertSourceDocument({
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
        await addParseJob({
          documentId: id,
          sourceId,
          url: result.url,
          rawText: result.rawText,
          sourceType,
        });

        // Store discovered links
        for (const link of result.links) {
          await insertSourceLink({
            sourceDocumentId: id,
            discoveredUrl: link.url,
            classification: link.classification,
          });
        }
      }
    }

    // Update source check with relevance delta based on new documents
    const relevanceDelta = newDocuments > 0 ? Math.min(newDocuments * 2, 10) : -2;
    await updateSourceCheck(sourceId, true, relevanceDelta);

    crawlerLogger.info({ sourceId, newDocuments, totalResults: results.length }, "Crawl completed");
  } catch (error) {
    crawlerLogger.error({ error, sourceId, url }, "Crawl failed");
    await updateSourceCheck(sourceId, false, -10);
    throw error;
  }
}