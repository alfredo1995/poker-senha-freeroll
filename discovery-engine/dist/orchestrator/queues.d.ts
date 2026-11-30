import { Queue } from "bullmq";
import Redis from "ioredis";
export declare const connection: Redis;
export declare const QUEUE_NAMES: {
    readonly DISCOVERY: "discovery";
    readonly CRAWL: "crawl";
    readonly PARSE: "parse";
    readonly DEDUPLICATE: "deduplicate";
    readonly PUBLISH: "publish";
    readonly EXPIRE: "expire";
    readonly RECHECK: "recheck";
    readonly SOURCE_EXPANSION: "source_expansion";
};
export declare const discoveryQueue: Queue<any, any, string, any, any, string>;
export declare const crawlQueue: Queue<any, any, string, any, any, string>;
export declare const parseQueue: Queue<any, any, string, any, any, string>;
export declare const deduplicateQueue: Queue<any, any, string, any, any, string>;
export declare const publishQueue: Queue<any, any, string, any, any, string>;
export declare const expireQueue: Queue<any, any, string, any, any, string>;
export declare const recheckQueue: Queue<any, any, string, any, any, string>;
export declare const sourceExpansionQueue: Queue<any, any, string, any, any, string>;
export interface DiscoveryJobData {
    queryId: string;
    query: string;
    language: string;
    category: string;
    room?: string;
}
export interface CrawlJobData {
    sourceId: string;
    url: string;
    sourceType: string;
    depth?: number;
}
export interface ParseJobData {
    documentId: string;
    sourceId: string;
    url: string;
    rawText: string;
    sourceType: string;
}
export interface DeduplicateJobData {
    freerollId: string;
}
export interface PublishJobData {
    freerollIds: string[];
}
export interface ExpireJobData {
    olderThanHours?: number;
}
export interface SourceExpansionJobData {
    sourceDocumentId: string;
    discoveredUrls: string[];
}
export declare function addDiscoveryJob(data: DiscoveryJobData, delayMs?: number): Promise<void>;
export declare function addCrawlJob(data: CrawlJobData, delayMs?: number): Promise<void>;
export declare function addParseJob(data: ParseJobData, delayMs?: number): Promise<void>;
export declare function addDeduplicateJob(data: DeduplicateJobData, delayMs?: number): Promise<void>;
export declare function addPublishJob(data: PublishJobData, delayMs?: number): Promise<void>;
export declare function addExpireJob(data?: ExpireJobData, delayMs?: number): Promise<void>;
export declare function addSourceExpansionJob(data: SourceExpansionJobData, delayMs?: number): Promise<void>;
export declare function getQueueStats(): Promise<Record<string, {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
}>>;
export declare function closeQueues(): Promise<void>;
//# sourceMappingURL=queues.d.ts.map