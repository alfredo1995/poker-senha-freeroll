import { config } from "../../../shared/config";
import { logger } from "../../../shared/logger";
import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  ICrawler,
  CrawlResult,
} from "../../../domain";

const crawlerLogger = logger.child({ component: "cheerio-crawler" });

export class CheerioCrawler implements ICrawler {
  async crawl(sourceId: string, url: string, sourceType: string): Promise<void> {
    crawlerLogger.debug({ sourceId, url, sourceType }, "Starting crawl");

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      config.crawler.timeoutMs,
    );

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": config.crawler.userAgent,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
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

      const title = $("title").first().text().trim() || null;

      $("script, style, nav, footer, header, aside, .ads, .advertisement, .cookie, .popup, .modal").remove();

      let rawText = "";
      const mainSelectors = ["main", "article", ".content", ".post", ".entry", "#content", ".main"];
      for (const selector of mainSelectors) {
        const element = $(selector).first();
        if (element.length) {
          rawText = element.text().replace(/\s+/g, " ").trim();
          break;
        }
      }

      if (!rawText) {
        rawText = $("body").text().replace(/\s+/g, " ").trim();
      }

      const links: Array<{ url: string; classification: string | null }> = [];
      $("a[href]").each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        try {
          const absoluteUrl = new URL(href, url).href;
          const parsedUrl = new URL(absoluteUrl);
          const linkText = `${$(el).text()} ${parsedUrl.pathname}`.toLowerCase();
          let classification: string | null = null;
          if (
            /free[\s-]?roll/.test(linkText) ||
            linkText.includes("password") ||
            linkText.includes("senha") ||
            linkText.includes("passcode")
          ) {
            classification = "freeroll";
          } else if (
            linkText.includes("poker") ||
            linkText.includes("tournament") ||
            linkText.includes("torneio")
          ) {
            classification = "poker";
          }
          if (classification) links.push({ url: absoluteUrl, classification });
        } catch {
          // Invalid URL, skip
        }
      });

      let publishedAt: Date | null = null;
      const dateSelectors = [
        'meta[property="article:published_time"]',
        'meta[name="pubdate"]',
        'meta[name="publishdate"]',
        "time[datetime]",
        ".published",
        ".date",
        ".post-date",
      ];
      for (const selector of dateSelectors) {
        const element = $(selector).first();
        if (element.length) {
          const datetime =
            element.attr("datetime") ||
            element.attr("content") ||
            element.text();
          if (datetime) {
            const parsed = new Date(datetime);
            if (!isNaN(parsed.getTime())) {
              publishedAt = parsed;
              break;
            }
          }
        }
      }

      const contentHash = createHash("sha256")
        .update(rawText)
        .digest("hex")
        .slice(0, 32);

      const result: CrawlResult = {
        url,
        title,
        contentHash,
        rawText,
        publishedAt,
        links,
        metadata: { contentType },
      };

      crawlerLogger.info({ sourceId, url }, "Crawl completed");
      return;
    } catch (error) {
      clearTimeout(timeoutId);
      crawlerLogger.error({ error, sourceId, url }, "Crawl failed");
      throw error;
    }
  }
}
