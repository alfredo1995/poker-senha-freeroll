import { SupabaseClient } from "@supabase/supabase-js";
export declare function getSupabase(): SupabaseClient;
export interface DiscoveryQueryRow {
    id: string;
    query: string;
    language: string;
    category: string;
    room: string | null;
    last_run_at: string | null;
    next_run_at: string;
    success_rate: number;
    consecutive_failures: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
}
export declare function upsertDiscoveryQuery(query: {
    query: string;
    language: string;
    category: string;
    room?: string | null;
    nextRunAt?: Date;
}): Promise<string>;
export declare function getActiveDiscoveryQueries(limit?: number): Promise<DiscoveryQueryRow[]>;
export declare function updateDiscoveryQueryRun(queryId: string, success: boolean): Promise<void>;
export interface SourceRow {
    id: string;
    url: string;
    domain: string;
    source_type: string;
    relevance_score: number;
    discovery_origin: string;
    status: string;
    last_checked_at: string | null;
    check_interval_minutes: number;
    next_check_at: string;
    failure_count: number;
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
}
export declare function upsertSource(source: {
    url: string;
    domain: string;
    sourceType: string;
    discoveryOrigin: string;
    relevanceScore?: number;
    checkIntervalMinutes?: number;
    metadata?: Record<string, unknown>;
}): Promise<string>;
export declare function getSourcesForMonitoring(limit?: number): Promise<SourceRow[]>;
export declare function updateSourceCheck(sourceId: string, success: boolean, relevanceDelta?: number): Promise<void>;
export interface SourceDocumentRow {
    id: string;
    source_id: string;
    canonical_url: string;
    title: string | null;
    content_hash: string;
    raw_text: string;
    published_at: string | null;
    collected_at: string;
    metadata: Record<string, unknown>;
}
export declare function upsertSourceDocument(doc: {
    sourceId: string;
    canonicalUrl: string;
    title: string | null;
    contentHash: string;
    rawText: string;
    publishedAt: Date | null;
    metadata?: Record<string, unknown>;
}): Promise<{
    id: string;
    isNew: boolean;
}>;
export interface FreerollRow {
    id: string;
    room_id: string | null;
    tournament_name: string | null;
    password: string | null;
    starts_at: string | null;
    timezone: string | null;
    prize_pool: number | null;
    currency: string | null;
    buy_in: number | null;
    registration_url: string | null;
    source_document_id: string;
    confidence: number;
    status: string;
    fingerprint: string;
    created_at: string;
    updated_at: string;
}
export declare function upsertFreeroll(freeroll: {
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
    fingerprint: string;
}): Promise<{
    id: string;
    isNew: boolean;
}>;
export declare function getFreerollsForPublishing(limit?: number): Promise<FreerollRow[]>;
export declare function updateFreerollStatus(freerollId: string, status: string): Promise<void>;
export declare function insertTournamentPassword(password: {
    freerollId: string;
    password: string;
    sourceId: string;
    confidence: number;
}): Promise<void>;
export declare function insertSourceLink(link: {
    sourceDocumentId: string;
    discoveredUrl: string;
    classification: string | null;
}): Promise<void>;
export declare function getUnprocessedSourceLinks(limit?: number): Promise<Array<{
    id: string;
    source_document_id: string;
    discovered_url: string;
    classification: string | null;
}>>;
export declare function markSourceLinkProcessed(linkId: string): Promise<void>;
export declare function logPublication(log: {
    freerollId: string;
    destination: string;
    result: "success" | "failed" | "skipped";
    error: string | null;
}): Promise<void>;
export interface RoomRow {
    id: string;
    name: string;
    aliases: string[];
}
export declare function upsertRoom(room: {
    name: string;
    aliases: string[];
}): Promise<string>;
export declare function getRoomByAlias(alias: string): Promise<RoomRow | null>;
//# sourceMappingURL=supabase.d.ts.map