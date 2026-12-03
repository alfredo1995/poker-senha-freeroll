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
import { recordSourceFeedback } from "../db/feedback.js";

const crawlerLogger = logger.child({ component: "crawler" });

const rssParser = new Parser();

// robots.txt cache per host (avoids refetching within a run).
const robotsCache = new Map<string, string>();
const userAgentToken = "freerolldiscoverybot";

// Circuit breaker for domains that return 403/429
// Uses Upstash Redis when available, in-memory fallback otherwise.
const DOMAIN_COOLDOWN_TTL_SECONDS = 300; // 5 minutes
const _breakerLocal = new Map<string, number>(); // key -> expiry epoch

function _redisAvailable(): boolean {
  return !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function _redisCmd(command: string, ...args: string[]): Promise<unknown> {
  if (!_redisAvailable()) return null;
  try {
    const base = process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, "");
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!;
    const payload = JSON.stringify([command, ...args]);
    const resp = await fetch(`${base}/pipeline`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: payload,
      signal: AbortSignal.timeout(3000),
    });
    return await resp.json();
  } catch {
    return null;
  }
}

async function _breakerGetAsync(key: string): Promise<boolean> {
  if (_redisAvailable()) {
    try {
      const val = await _redisCmd("get", `dc:brk:${key}`);
      return !!(val && Array.isArray(val) && val[0] && val[0].result);
    } catch {
      return false;
    }
  }
  return (_breakerLocal.get(key) ?? 0) > Date.now();
}

async function _breakerOpenAsync(key: string, ttl: number = DOMAIN_COOLDOWN_TTL_SECONDS): Promise<void> {
  if (_redisAvailable()) {
    await _redisCmd("set", `dc:brk:${key}`, "1", "ex", String(ttl));
    return;
  }
  _breakerLocal.set(key, Date.now() + ttl * 1000);
}

async function _breakerCloseAsync(key: string): Promise<void> {
  if (_redisAvailable()) {
    await _redisCmd("del", `dc:brk:${key}`);
    return;
  }
  _breakerLocal.delete(key);
}

// --- Crawler Metrics ---

interface CrawlMetrics {
  domain: string;
  selector: string;
  httpStatus: number;
  success: boolean;
  latencyMs: number;
  contentLength: number;
  timestamp: number;
  isBlocked: boolean;
  extractionCount: number;
  validPasswordCount: number;
}

const _metricsLocal = new Map<string, CrawlMetrics[]>();

async function _recordCrawlMetric(metric: CrawlMetrics): Promise<void> {
  const key = `crawl:${metric.domain}:${metric.selector}`;
  
  if (_redisAvailable()) {
    try {
      await _redisCmd("zadd", key, String(metric.timestamp), JSON.stringify(metric));
      // Keep last 1000 entries per domain/selector
      await _redisCmd("zremrangebyrank", key, "0", "-1001");
      // Aggregate counters
      const aggKey = `${key}:agg`;
      await _redisCmd("hincrby", aggKey, "total", "1");
      if (metric.success) {
        await _redisCmd("hincrby", aggKey, "success", "1");
        await _redisCmd("hincrby", aggKey, "extractions", String(metric.extractionCount));
        await _redisCmd("hincrby", aggKey, "valid_passwords", String(metric.validPasswordCount));
      } else {
        await _redisCmd("hincrby", aggKey, "failures", "1");
        if (metric.isBlocked) {
          await _redisCmd("hincrby", aggKey, "blocked", "1");
        }
      }
      await _redisCmd("hincrbyfloat", aggKey, "total_latency_ms", String(metric.latencyMs));
    } catch {
      // Fallback to in-memory
    }
  }
  
  // In-memory fallback
  const existing = _metricsLocal.get(key) ?? [];
  existing.push(metric);
  if (existing.length > 1000) existing.shift();
  _metricsLocal.set(key, existing);
}

export function getCrawlMetrics(domain: string, selector: string = "default"): CrawlMetrics[] {
  const key = `crawl:${domain}:${selector}`;
  return _metricsLocal.get(key) ?? [];
}

export function getCrawlAggregates(domain: string, selector: string = "default"): Record<string, number> {
  const metrics = getCrawlMetrics(domain, selector);
  const agg: Record<string, number> = {
    total: 0,
    success: 0,
    failures: 0,
    blocked: 0,
    extractions: 0,
    valid_passwords: 0,
    total_latency_ms: 0,
  };
  for (const m of metrics) {
    agg.total++;
    if (m.success) {
      agg.success++;
      agg.extractions += m.extractionCount;
      agg.valid_passwords += m.validPasswordCount;
    } else {
      agg.failures++;
      if (m.isBlocked) agg.blocked++;
    }
    agg.total_latency_ms += m.latencyMs;
  }
  return agg;
}

export function getCrawlSuccessRate(domain: string, selector: string = "default"): number {
  const agg = getCrawlAggregates(domain, selector);
  return agg.total > 0 ? agg.success / agg.total : 1.0;
}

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

interface CrawlOutcome {
  success: boolean;
  result?: CrawlResult;
  error?: string;
  httpStatus?: number;
  isBlocked?: boolean; // 403/429
}

// HTTP crawler for static pages with 403/429 handling
export async function crawlStaticPage(
  url: string,
  selector: string = "default",
  sourceId?: string
): Promise<CrawlOutcome> {
  const parsed = new URL(url);
  const domain = parsed.hostname;
  const startTime = Date.now();

  // Check domain cooldown before attempting
  if (await _breakerGetAsync(`dom:${domain}`)) {
    crawlerLogger.debug({ sourceId: "crawler", url, domain }, "Domain in cooldown, skipping");
    return { success: false, error: "domain cooldown", httpStatus: 429, isBlocked: true };
  }

  if (!(await robotsAllowed(url))) {
    return { success: false, error: "robots.txt disallows crawling this URL", httpStatus: 403 };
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

    const latencyMs = Date.now() - startTime;
    const contentLength = parseInt(response.headers.get("content-length") ?? "0", 10);

    // Handle 403/429 as non-fatal: put domain in cooldown and return gracefully
    if (response.status === 403 || response.status === 429) {
      await _breakerOpenAsync(`dom:${domain}`, DOMAIN_COOLDOWN_TTL_SECONDS);
      crawlerLogger.info({ url, domain, status: response.status }, "Domain blocked, entering cooldown");
      
      await _recordCrawlMetric({
        domain,
        selector,
        httpStatus: response.status,
        success: false,
        latencyMs,
        contentLength,
        timestamp: Date.now(),
        isBlocked: true,
        extractionCount: 0,
        validPasswordCount: 0,
      });
      
      return {
        success: false,
        error: `HTTP ${response.status}: ${response.statusText}`,
        httpStatus: response.status,
        isBlocked: true,
      };
    }

    if (!response.ok) {
      await _recordCrawlMetric({
        domain,
        selector,
        httpStatus: response.status,
        success: false,
        latencyMs,
        contentLength,
        timestamp: Date.now(),
        isBlocked: false,
        extractionCount: 0,
        validPasswordCount: 0,
      });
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
    for (const sel of mainSelectors) {
      const element = $(sel).first();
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
    for (const sel of dateSelectors) {
      const element = $(sel).first();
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

    await _recordCrawlMetric({
      domain,
      selector,
      httpStatus: 200,
      success: true,
      latencyMs,
      contentLength,
      timestamp: Date.now(),
      isBlocked: false,
      extractionCount: 0, // Will be updated after parsing
      validPasswordCount: 0,
    });

    return {
      success: true,
      result: {
        url,
        title,
        contentHash,
        rawText,
        publishedAt,
        links,
        metadata: { contentType },
      },
    };
  } catch (error) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    
    await _recordCrawlMetric({
      domain,
      selector,
      httpStatus: 0,
      success: false,
      latencyMs,
      contentLength: 0,
      timestamp: Date.now(),
      isBlocked: false,
      extractionCount: 0,
      validPasswordCount: 0,
    });
    
    // Network errors, timeouts, etc. - don't put domain in cooldown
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
export async function crawlSource(
  sourceId: string,
  url: string,
  sourceType: SourceType,
  selector: string = "default"
): Promise<void> {
  crawlerLogger.debug({ sourceId, url, sourceType }, "Starting crawl");

  try {
    let results: CrawlResult[] = [];
    let newDocuments = 0;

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
            sourceDocumentId: sourceId,
            discoveredUrl: su,
            classification: "poker",
          });
        }
        await updateSourceCheck(sourceId, true, 5);
        return;
      default:
        const outcome = await crawlStaticPage(url, selector, sourceId);
        if (!outcome.success) {
          if (outcome.isBlocked) {
            // 403/429 - domain is in cooldown, record feedback and exit gracefully
            await updateSourceCheck(sourceId, false, -5); // mild penalty
            // Don't throw - let the orchestrator continue
            return;
          }
          throw new Error(outcome.error ?? "Unknown crawl error");
        }
        results = [outcome.result!];
    }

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