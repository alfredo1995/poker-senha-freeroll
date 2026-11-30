import { SourceType } from "../shared/types.js";
interface CrawlResult {
    url: string;
    title: string | null;
    contentHash: string;
    rawText: string;
    publishedAt: Date | null;
    links: Array<{
        url: string;
        classification: string | null;
    }>;
    metadata: Record<string, unknown>;
}
export declare function crawlStaticPage(url: string): Promise<CrawlResult>;
export declare function crawlRSSFeed(url: string): Promise<CrawlResult[]>;
export declare function crawlSitemap(url: string): Promise<string[]>;
export declare function crawlSource(sourceId: string, url: string, sourceType: SourceType): Promise<void>;
export {};
//# sourceMappingURL=index.d.ts.map