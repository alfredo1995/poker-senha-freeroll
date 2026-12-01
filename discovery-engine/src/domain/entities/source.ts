export enum SourceType {
  Web = "web",
  RSS = "rss",
  Video = "video",
  Social = "social",
  Search = "search",
  Sitemap = "sitemap",
}

export enum SourceStatus {
  Active = "active",
  Paused = "paused",
  Blocked = "blocked",
  Failed = "failed",
  Ignored = "ignored",
}

export interface Source {
  id: string;
  url: string;
  domain: string;
  sourceType: SourceType;
  relevanceScore: number;
  discoveryOrigin: string;
  status: SourceStatus;
  lastCheckedAt: Date | null;
  checkIntervalMinutes: number;
  nextCheckAt: Date;
  failureCount: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceDocument {
  id: string;
  sourceId: string;
  canonicalUrl: string;
  title: string | null;
  contentHash: string;
  rawText: string;
  publishedAt: Date | null;
  collectedAt: Date;
  metadata: Record<string, unknown>;
}

export interface SourceLink {
  id: string;
  sourceDocumentId: string;
  discoveredUrl: string;
  classification: string | null;
  processed: boolean;
  createdAt: Date;
}
