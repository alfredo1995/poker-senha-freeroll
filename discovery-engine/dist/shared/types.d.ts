export declare enum SourceType {
    Web = "web",
    RSS = "rss",
    Video = "video",
    Social = "social",
    Search = "search",
    Sitemap = "sitemap"
}
export declare enum SourceStatus {
    Active = "active",
    Paused = "paused",
    Blocked = "blocked",
    Failed = "failed",
    Ignored = "ignored"
}
export declare enum DiscoveryQueryCategory {
    Password = "password",
    Schedule = "schedule",
    Promotion = "promotion",
    RoomSpecific = "room_specific",
    Language = "language",
    Video = "video"
}
export declare enum FreerollStatus {
    Upcoming = "upcoming",
    Live = "live",
    Completed = "completed",
    Expired = "expired",
    Cancelled = "cancelled"
}
export interface DiscoveryQuery {
    id: string;
    query: string;
    language: string;
    category: DiscoveryQueryCategory;
    room?: PokerRoom;
    lastRunAt: Date | null;
    nextRunAt: Date;
    successRate: number;
    consecutiveFailures: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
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
export interface FreerollExtraction {
    room: string | null;
    tournamentName: string | null;
    password: string | null;
    date: string | null;
    time: string | null;
    timezone: string | null;
    prizePool: number | null;
    currency: string | null;
    buyIn: number | null;
    registrationUrl: string | null;
    sourceUrl: string;
    sourceType: SourceType;
    confidence: number;
    evidence: string;
    rawFields: Record<string, string>;
}
export interface Freeroll {
    id: string;
    roomId: string | null;
    tournamentName: string | null;
    password: string | null;
    startsAt: Date | null;
    timezone: string | null;
    prizePool: number | null;
    currency: string | null;
    buyIn: number | null;
    registrationUrl: string | null;
    sourceDocumentId: string;
    confidence: number;
    status: FreerollStatus;
    fingerprint: string;
    createdAt: Date;
    updatedAt: Date;
}
export interface TournamentPassword {
    id: string;
    freerollId: string;
    password: string;
    sourceId: string;
    observedAt: Date;
    confidence: number;
    isCurrent: boolean;
}
export interface SourceLink {
    id: string;
    sourceDocumentId: string;
    discoveredUrl: string;
    classification: string | null;
    processed: boolean;
    createdAt: Date;
}
export interface PublicationLog {
    id: string;
    freerollId: string;
    destination: string;
    result: "success" | "failed" | "skipped";
    error: string | null;
    timestamp: Date;
}
import { PokerRoom } from "./poker-rooms.js";
//# sourceMappingURL=types.d.ts.map