import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import type { EntryType } from "../shared/types.js";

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

export async function upsertDiscoveryQuery(query: {
  query: string;
  language: string;
  category: string;
  room?: string | null;
  nextRunAt?: Date;
}): Promise<string> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("discovery_queries")
    .upsert(
      {
        query: query.query,
        language: query.language,
        category: query.category,
        room: query.room ?? null,
        next_run_at: query.nextRunAt?.toISOString() ?? now,
        last_run_at: null,
        success_rate: 0,
        consecutive_failures: 0,
        is_active: true,
        updated_at: now,
      },
      { onConflict: "query,language,category,room", ignoreDuplicates: false }
    )
    .select("id")
    .single();

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to upsert discovery query");
    throw new Error(`Upsert discovery query failed: ${error.message}`);
  }

  return data.id;
}

export async function getActiveDiscoveryQueries(limit: number = 50): Promise<DiscoveryQueryRow[]> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from("discovery_queries")
    .select("*")
    .eq("is_active", true)
    .lte("next_run_at", now)
    .order("success_rate", { ascending: false })
    .order("next_run_at", { ascending: true })
    .limit(limit);

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get discovery queries");
    throw new Error(`Get discovery queries failed: ${error.message}`);
  }

  return data ?? [];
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

  const nextRunAt = new Date(now.getTime() + (success ? 60 : 30) * 60 * 1000); // 1h or 30min

  // Auto-prune: a query that keeps failing (no sources) is deactivated so the
  // free-tier budget focuses on variants that actually convert.
  const shouldPrune = newConsecutiveFailures >= 8;

  const { error } = await client
    .from("discovery_queries")
    .update({
      last_run_at: now.toISOString(),
      next_run_at: shouldPrune ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString() : nextRunAt.toISOString(),
      success_rate: newSuccessRate,
      consecutive_failures: newConsecutiveFailures,
      is_active: shouldPrune ? false : undefined,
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
}): Promise<string> {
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
      { onConflict: "url", ignoreDuplicates: false }
    )
    .select("id")
    .single();

  if (error) {
    dbLogger.error({ error: error.message, url: source.url }, "Failed to upsert source");
    throw new Error(`Upsert source failed: ${error.message}`);
  }

  return data.id;
}

export async function getSourcesForMonitoring(limit: number = 100): Promise<SourceRow[]> {
  const client = getSupabase();
  const now = new Date().toISOString();

  // Preferred: order by learned score and skip quarantined sources.
  const scored = await client
    .from("sources")
    .select("*")
    .eq("status", "active")
    .lte("next_check_at", now)
    .or(`quarantine_until.is.null,quarantine_until.lte.${now}`)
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
    .eq("status", "active")
    .lte("next_check_at", now)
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

  let newFailureCount = success ? 0 : (current?.failure_count ?? 0) + 1;
  let newRelevance = Math.max(0, Math.min(100, (current?.relevance_score ?? 0) + relevanceDelta));
  let newInterval = current?.check_interval_minutes ?? 60;

  // Increase interval for failing sources
  if (!success && newFailureCount > 3) {
    newInterval = Math.min(newInterval * 2, 1440); // max 24 hours
  } else if (success && newFailureCount === 0) {
    newInterval = Math.max(15, Math.floor(newInterval * 0.9)); // decrease slightly
  }

  const nextCheckAt = new Date(now.getTime() + newInterval * 60 * 1000);
  let status = "active";

  if (newFailureCount >= 10) {
    status = "failed";
  }

  const { error } = await client
    .from("sources")
    .update({
      last_checked_at: now.toISOString(),
      next_check_at: nextCheckAt.toISOString(),
      failure_count: newFailureCount,
      relevance_score: newRelevance,
      check_interval_minutes: newInterval,
      status,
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
}): Promise<{ id: string; isNew: boolean }> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { data: existing, error: checkError } = await client
    .from("source_documents")
    .select("id")
    .eq("content_hash", doc.contentHash)
    .maybeSingle();

  if (checkError) {
    dbLogger.error({ error: checkError.message }, "Failed to check existing document");
  }

  if (existing) {
    return { id: existing.id, isNew: false };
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

  return { id: data.id, isNew: true };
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
  const { data: existing, error: checkError } = await client
    .from("freerolls")
    .select("id, password, confidence, entry_type")
    .eq("fingerprint", freeroll.fingerprint)
    .maybeSingle();

  if (checkError) {
    dbLogger.error({ error: checkError.message }, "Failed to check existing freeroll");
  }

  if (existing) {
    // Update if new data is better (higher confidence or new password)
    const shouldUpdate = freeroll.confidence > (existing.confidence ?? 0) ||
      (freeroll.password && !existing.password) ||
      freeroll.entryType !== existing.entry_type;

    if (shouldUpdate) {
      const { error } = await client
        .from("freerolls")
        .update({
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
          updated_at: now,
        })
        .eq("id", existing.id);

      if (error) {
        dbLogger.error({ error: error.message, id: existing.id }, "Failed to update freeroll");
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

  const { data, error } = await client
    .from("freerolls")
    .select("*")
    .eq("status", "upcoming")
    .gte("starts_at", now)
    .order("starts_at", { ascending: true })
    .limit(limit);

  if (error) {
    dbLogger.error({ error: error.message }, "Failed to get freerolls for publishing");
    throw new Error(`Get freerolls failed: ${error.message}`);
  }

  return data ?? [];
}

export async function updateFreerollStatus(freerollId: string, status: string): Promise<void> {
  const client = getSupabase();
  const now = new Date().toISOString();

  const { error } = await client
    .from("freerolls")
    .update({ status, updated_at: now })
    .eq("id", freerollId);

  if (error) {
    dbLogger.error({ error: error.message, freerollId }, "Failed to update freeroll status");
  }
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
    dbLogger.error({ error: error.message }, "Failed to log publication");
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