import { Source } from "../entities";

export interface ICrawler {
  crawl(sourceId: string, url: string, sourceType: string): Promise<void>;
}

export interface CrawlResult {
  url: string;
  title: string | null;
  contentHash: string;
  rawText: string;
  publishedAt: Date | null;
  links: Array<{ url: string; classification: string | null }>;
  metadata: Record<string, unknown>;
}
