import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import type { EntryType } from "../shared/types.js";
import { computeSourceCheckState } from "../scoring.js";

const dbLogger = logger.child({ component: "database" });

let supabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!supabase) {
    supabase = createClient(config.supabase.url, config.supabase.serviceRoleKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }
  return supabase;
}

// Discovery Queries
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

export async function seedDiscoveryQueries(queries: Array<{ query: string; language: string; category: string; room?: string }>): Promise<void> {
  const client = getSupabase();
  const identity = (row: { query: string; language: string; category: string; room?: string | null }) =>
    JSON.stringify([row.query, row.language, row.category, row.room ?? null]);
  const missing = new Map(queries.map((row) => [identity(row), { ...row, room: row.room ?? null }]));

  for (let offset = 0; missing.size > 0; offset += 1000) {
    const { data, error } = await client.from("discovery_queries").select("query,language,category,room")
      .order("id").range(offset, offset + 999);
    if (error) throw error;
    for (const row of data ?? []) missing.delete(identity(row));
    if (!data || data.length < 1000) break;
  }

  if (missing.size === 0) return;
  const { error } = await client.from("discovery_queries").upsert([...missing.values()], {
    onConflict: "query,language,category,room",
    ignoreDuplicates: true,
    defaultToNull: false,
  });
  if (error) throw error;
}

export async function upsertDiscoveryQuery(query: {
  query: string;
  language: string;
  category: string;
  room?: string | null;
  nextRunAt?: Date;
}): Promise<string> {
  const client = getSupabase();
  const identity = client.from("discovery_queries").select("id")
    .eq("query", query.query).eq("language", query.language).eq("category", query.category);
  const { data: existing, error: lookupError } = await (query.room ? identity.eq("room", query.room) : identity.is("room", null))
    .order("last_run_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) return existing.id;

  const { data, error } = await client
    .from("discovery_queries")
    .upsert(
      {
        query: query.query,
        language: query.language,
        category: query.category,
        room: query.room ?? null,
        next_run_at: query.nextRunAt?.toISOString() ?? new Date().toISOString(),
      },
      { onConflict: "query,language,category,room", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to upsert discovery query");
    throw new Error(`Upsert discovery query failed: ${error.message}`);
  }

  if (data) return data.id;
  const { data: concurrent, error: retryError } = await identity.limit(1).single();
  if (retryError) throw retryError;
  return concurrent.id;
}

export async function getActiveDiscoveryQueries(limit: number = 50): Promise<DiscoveryQueryRow[]> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("discovery_queries")
    .select("*")
    .eq("is_active", true)
    .lte("next_run_at", now)
    .order("last_run_at", { ascending: true, nullsFirst: true })
    .order("next_run_at", { ascending: true })
    .limit(Math.max(limit, 100));

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get discovery queries");
    throw new Error(`Get discovery queries failed: ${error.message}`);
  }

  const seen = new Set<string>();
  return (data ?? []).filter((row) => {
    const identity = JSON.stringify([row.query, row.language, row.category, row.room]);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  }).slice(0, limit);
}

export async function updateDiscoveryQueryRun(queryId: string, success: boolean): Promise<void> {
  const client = getSupabase();
  const now = new Date();

  // Get current query
  const { data: current, error: getError } = await client
    .from("discovery_queries")
    .select("success_rate, consecutive_failures")
    .eq("id", queryId)
    .single();

  if (getError) {
    dbLogger.error({ error: getError.message, queryId }, "Failed to get discovery query for update");
    return;
  }

  const newConsecutiveFailures = success ? 0 : (current?.consecutive_failures ?? 0) + 1;
  const newSuccessRate = success
    ? Math.min(100, (current?.success_rate ?? 0) + 1)
    : Math.max(0, (current?.success_rate ?? 0) - 5);

  const delayMinutes = success ? config.discovery.searchIntervalMinutes : Math.min(24 * 60, 30 * 2 ** Math.min(newConsecutiveFailures - 1, 6));
  const nextRunAt = new Date(now.getTime() + delayMinutes * 60_000);

  const { error } = await client
    .from("discovery_queries")
    .update({
      last_run_at: now.toISOString(),
      next_run_at: nextRunAt.toISOString(),
      success_rate: newSuccessRate,
      consecutive_failures: newConsecutiveFailures,
      updated_at: now.toISOString(),
    })
    .eq("id", queryId);

  if (error) {
    dbLogger.error({ error: error.message, queryId }, "Failed to update discovery query run");
  }
}

// Sources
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
  score?: number;
  success_count?: number;
  extraction_count?: number;
  valid_password_count?: number;
  quarantine_until?: string | null;
}

export async function upsertSource(source: {
  url: string;
  domain: string;
  sourceType: string;
  discoveryOrigin: string;
  relevanceScore?: number;
  checkIntervalMinutes?: number;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("sources")
    .upsert(
      {
        url: source.url,
        domain: source.domain,
        source_type: source.sourceType,
        discovery_origin: source.discoveryOrigin,
        relevance_score: source.relevanceScore ?? 0,
        status: "active",
        check_interval_minutes: source.checkIntervalMinutes ?? 60,
        next_check_at: now,
        failure_count: 0,
        metadata: source.metadata ?? {},
        updated_at: now,
      },
      { onConflict: "url", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();

  if (error) {
    dbLogger.error({ error: error.message, url: source.url }, "Failed to upsert source");
    throw new Error(`Upsert source failed: ${error.message}`);
  }

  return data?.id ?? null;
}

export async function getSourcesForMonitoring(limit: number = 100): Promise<SourceRow[]> {
  const client = getSupabase();
  const now = new Date().toISOString();

  // Preferred: order by learned score and skip quarantined sources.
  const scored = await client
    .from("sources")
    .select("*")
    .in("status", ["active", "failed"])
    .lte("next_check_at", now)
    .or(`quarantine_until.is.null,quarantine_until.lte.${now}`)
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .order("score", { ascending: false })
    .order("relevance_score", { ascending: false })
    .limit(limit);

  if (!scored.error) {
    return scored.data ?? [];
  }

  // Fallback: scoring columns/table not migrated yet.
  dbLogger.debug({ error: scored.error.message }, "Scored source query unavailable; using relevance fallback");

  const { data, error } = await client
    .from("sources")
    .select("*")
    .in("status", ["active", "failed"])
    .lte("next_check_at", now)
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .order("relevance_score", { ascending: false })
    .limit(limit);

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get sources for monitoring");
    throw new Error(`Get sources failed: ${error.message}`);
  }

  return data ?? [];
}

export async function updateSourceCheck(sourceId: string, success: boolean, relevanceDelta: number = 0): Promise<void> {
  const client = getSupabase();
  const now = new Date();

  const { data: current, error: getError } = await client
    .from("sources")
    .select("relevance_score, failure_count, check_interval_minutes")
    .eq("id", sourceId)
    .single();

  if (getError) {
    dbLogger.error({ error: getError.message, sourceId }, "Failed to get source for update");
    return;
  }

  let newRelevance = Math.max(0, Math.min(100, (current?.relevance_score ?? 0) + relevanceDelta));
  const checkState = computeSourceCheckState(
    current?.failure_count ?? 0,
    current?.check_interval_minutes ?? 60,
    success,
    now,
  );

  const { error } = await client
    .from("sources")
    .update({
      last_checked_at: now.toISOString(),
      next_check_at: checkState.nextCheckAt.toISOString(),
      failure_count: checkState.failureCount,
      relevance_score: newRelevance,
      check_interval_minutes: checkState.intervalMinutes,
      status: checkState.status,
      updated_at: now.toISOString(),
    })
    .eq("id", sourceId);

  if (error) {
    dbLogger.error({ error: error.message, sourceId }, "Failed to update source check");
  }
}

// Source Documents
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

export async function upsertSourceDocument(doc: {
  sourceId: string;
  canonicalUrl: string;
  title: string | null;
  contentHash: string;
  rawText: string;
  publishedAt: Date | null;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string; isNew: boolean; needsParse: boolean; metadata: Record<string, unknown> }> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data: existing, error: checkError } = await client
    .from("source_documents")
    .select("id, metadata")
    .eq("content_hash", doc.contentHash)
    .maybeSingle();

  if (checkError) {
    dbLogger.error({ error: checkError.message }, "Failed to check existing document");
  }

  if (existing) {
    const metadata = existing.metadata ?? {};
    return { id: existing.id, isNew: false, needsParse: !metadata.freerolls_parsed_at, metadata };
  }

  const { data, error } = await client
    .from("source_documents")
    .insert({
      source_id: doc.sourceId,
      canonical_url: doc.canonicalUrl,
      title: doc.title,
      content_hash: doc.contentHash,
      raw_text: doc.rawText,
      published_at: doc.publishedAt?.toISOString() ?? null,
      collected_at: now,
      metadata: doc.metadata ?? {},
    })
    .select("id")
    .single();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to insert source document");
    throw new Error(`Insert source document failed: ${error.message}`);
  }

  return { id: data.id, isNew: true, needsParse: true, metadata: doc.metadata ?? {} };
}

export async function markSourceDocumentParsed(id: string, metadata: Record<string, unknown>): Promise<void> {
  const { error } = await getSupabase().from("source_documents")
    .update({ metadata: { ...metadata, freerolls_parsed_at: new Date().toISOString() } }).eq("id", id);
  if (error) throw error;
}

// Freerolls
export interface FreerollRow {
  id: string;
  room_id: string | null;
  tournament_name: string | null;
  password: string | null;
  entry_type: EntryType;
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

export async function upsertFreeroll(freeroll: {
  roomId: string | null;
  tournamentName: string | null;
  password: string | null;
  entryType: EntryType;
  startsAt: Date | null;
  timezone: string | null;
  prizePool: number | null;
  currency: string | null;
  buyIn: number | null;
  registrationUrl: string | null;
  sourceDocumentId: string;
  confidence: number;
  fingerprint: string;
}): Promise<{ id: string; isNew: boolean }> {
  const client = getSupabase();
  const now = new Date().toISOString();

  // Check for existing by fingerprint
  let { data: existing, error: checkError } = await client
    .from("freerolls")
    .select("*")
    .eq("fingerprint", freeroll.fingerprint)
    .maybeSingle();

  if (!checkError && !existing && freeroll.roomId && freeroll.tournamentName && freeroll.startsAt) {
    ({ data: existing, error: checkError } = await client.from("freerolls").select("*")
      .eq("room_id", freeroll.roomId).eq("tournament_name", freeroll.tournamentName)
      .eq("starts_at", freeroll.startsAt.toISOString()).order("confidence", { ascending: false }).limit(1).maybeSingle());
  }

  if (checkError) {
    throw checkError;
  }

  if (existing) {
    // Update if new data is better (higher confidence or new password)
    const newPassword = Boolean(freeroll.password && freeroll.password !== existing.password &&
      (!existing.password || freeroll.confidence >= existing.confidence));
    const shouldUpdate = freeroll.confidence > (existing.confidence ?? 0) || newPassword ||
      (existing.prize_pool === null && freeroll.prizePool !== null);

    if (shouldUpdate) {
      const { error } = await client
        .from("freerolls")
        .update({
          room_id: freeroll.roomId,
          tournament_name: freeroll.tournamentName,
          password: newPassword ? freeroll.password : existing.password,
          entry_type: newPassword || existing.password ? "password" : freeroll.entryType,
          starts_at: freeroll.startsAt?.toISOString() ?? null,
          timezone: freeroll.timezone,
          prize_pool: freeroll.prizePool ?? existing.prize_pool,
          currency: freeroll.currency,
          buy_in: freeroll.buyIn,
          registration_url: freeroll.registrationUrl,
          source_document_id: existing.password && !newPassword ? existing.source_document_id : freeroll.sourceDocumentId,
          confidence: Math.max(freeroll.confidence, existing.confidence ?? 0),
          status: "upcoming",
          updated_at: now,
        })
        .eq("id", existing.id);

      if (error) {
        throw error;
      }
    }

    return { id: existing.id, isNew: false };
  }

  // Insert new
  const { data, error } = await client
    .from("freerolls")
    .insert({
      room_id: freeroll.roomId,
      tournament_name: freeroll.tournamentName,
      password: freeroll.password,
      entry_type: freeroll.entryType,
      starts_at: freeroll.startsAt?.toISOString() ?? null,
      timezone: freeroll.timezone,
      prize_pool: freeroll.prizePool,
      currency: freeroll.currency,
      buy_in: freeroll.buyIn,
      registration_url: freeroll.registrationUrl,
      source_document_id: freeroll.sourceDocumentId,
      confidence: freeroll.confidence,
      status: "upcoming",
      fingerprint: freeroll.fingerprint,
      created_at: now,
      updated_at: now,
    })
    .select("id")
    .single();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to insert freeroll");
    throw new Error(`Insert freeroll failed: ${error.message}`);
  }

  return { id: data.id, isNew: true };
}

export async function getFreerollsForPublishing(limit: number = 50): Promise<FreerollRow[]> {
  const client = getSupabase();
  const now = new Date().toISOString();
  const pending: FreerollRow[] = [];
  const pageSize = 50;
  for (let offset = 0; pending.length < limit; offset += pageSize) {
    const { data, error } = await client.from("freerolls")
      .select("*, publication_logs(timestamp)")
      .eq("status", "upcoming")
      .not("room_id", "is", null)
      .not("tournament_name", "is", null)
      .gte("starts_at", now)
      .eq("publication_logs.destination", config.publisher.apiUrl)
      .in("publication_logs.result", ["success", "skipped"])
      .order("timestamp", { referencedTable: "publication_logs", ascending: false })
      .limit(1, { referencedTable: "publication_logs" })
      .order("starts_at", { ascending: true }).order("id")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      const lastPublished = row.publication_logs[0]?.timestamp;
      if (!lastPublished || Date.parse(lastPublished) < Date.parse(row.updated_at)) pending.push(row);
      if (pending.length === limit) return pending;
    }
    if (!data || data.length < pageSize) break;
  }
  return pending;
}

export async function getSourceDocumentUrl(documentId: string): Promise<string | null> {
  const { data, error } = await getSupabase().from("source_documents")
    .select("canonical_url").eq("id", documentId).maybeSingle();
  if (error) throw error;
  return data?.canonical_url ?? null;
}

// Tournament Passwords
export async function insertTournamentPassword(password: {
  freerollId: string;
  password: string;
  sourceId: string;
  confidence: number;
}): Promise<void> {
  const client = getSupabase();
  const now = new Date().toISOString();

  // Deactivate previous passwords
  await client
    .from("tournament_passwords")
    .update({ is_current: false })
    .eq("freeroll_id", password.freerollId);

  // Insert new
  const { error } = await client.from("tournament_passwords").insert({
    freeroll_id: password.freerollId,
    password: password.password,
    source_id: password.sourceId,
    observed_at: now,
    confidence: password.confidence,
    is_current: true,
  });

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to insert tournament password");
  }
}

// Source Links
export async function insertSourceLink(link: {
  sourceDocumentId: string;
  discoveredUrl: string;
  classification: string | null;
}): Promise<void> {
  const client = getSupabase();

  const { error } = await client.from("source_links").insert({
    source_document_id: link.sourceDocumentId,
    discovered_url: link.discoveredUrl,
    classification: link.classification,
    processed: false,
    created_at: new Date().toISOString(),
  });

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to insert source link");
  }
}

export async function getUnprocessedSourceLinks(limit: number = 50): Promise<Array<{
  id: string;
  source_document_id: string;
  discovered_url: string;
  classification: string | null;
}>> {
  const client = getSupabase();

  const { data, error } = await client
    .from("source_links")
    .select("id, source_document_id, discovered_url, classification")
    .eq("processed", false)
    .limit(limit);

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get unprocessed source links");
    return [];
  }

  return data ?? [];
}

export async function markSourceLinkProcessed(linkId: string): Promise<void> {
  const client = getSupabase();

  const { error } = await client
    .from("source_links")
    .update({ processed: true })
    .eq("id", linkId);

  if (error) {
    dbLogger.error({ error: error.message, linkId }, "Failed to mark source link processed");
  }
}

// Publication Logs
export async function logPublication(log: {
  freerollId: string;
  destination: string;
  result: "success" | "failed" | "skipped";
  error: string | null;
}): Promise<void> {
  const client = getSupabase();

  const { error } = await client.from("publication_logs").insert({
    freeroll_id: log.freerollId,
    destination: log.destination,
    result: log.result,
    error: log.error,
    timestamp: new Date().toISOString(),
  });

  if (error) {
    throw error;
  }
}

// Rooms
export interface RoomRow {
  id: string;
  name: string;
  aliases: string[];
}

export async function upsertRoom(room: { name: string; aliases: string[] }): Promise<string> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data: existing, error: checkError } = await client
    .from("rooms")
    .select("id")
    .eq("name", room.name)
    .maybeSingle();

  if (checkError) {
    dbLogger.error({ error: checkError.message }, "Failed to check existing room");
  }

  if (existing) {
    const { error } = await client
      .from("rooms")
      .update({ aliases: room.aliases, updated_at: now })
      .eq("id", existing.id);

    if (error) {
      dbLogger.error({ error: error.message }, "Failed to update room");
    }

    return existing.id;
  }

  const { data, error } = await client
    .from("rooms")
    .insert({ name: room.name, aliases: room.aliases, created_at: now, updated_at: now })
    .select("id")
    .single();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to insert room");
    throw new Error(`Insert room failed: ${error.message}`);
  }

  return data.id;
}

export async function getRoomByAlias(alias: string): Promise<RoomRow | null> {
  const client = getSupabase();

  const { data, error } = await client
    .from("rooms")
    .select("id, name, aliases")
    .contains("aliases", [alias.toLowerCase()])
    .maybeSingle();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get room by alias");
    return null;
  }

  return data;
}

export async function getRoomById(id: string): Promise<RoomRow | null> {
  const client = getSupabase();

  const { data, error } = await client
    .from("rooms")
    .select("id, name, aliases")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get room by id");
    return null;
  }

  return data;
}
