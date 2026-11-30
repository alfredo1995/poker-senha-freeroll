"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSupabase = getSupabase;
exports.upsertDiscoveryQuery = upsertDiscoveryQuery;
exports.getActiveDiscoveryQueries = getActiveDiscoveryQueries;
exports.updateDiscoveryQueryRun = updateDiscoveryQueryRun;
exports.upsertSource = upsertSource;
exports.getSourcesForMonitoring = getSourcesForMonitoring;
exports.updateSourceCheck = updateSourceCheck;
exports.upsertSourceDocument = upsertSourceDocument;
exports.upsertFreeroll = upsertFreeroll;
exports.getFreerollsForPublishing = getFreerollsForPublishing;
exports.updateFreerollStatus = updateFreerollStatus;
exports.insertTournamentPassword = insertTournamentPassword;
exports.insertSourceLink = insertSourceLink;
exports.getUnprocessedSourceLinks = getUnprocessedSourceLinks;
exports.markSourceLinkProcessed = markSourceLinkProcessed;
exports.logPublication = logPublication;
exports.upsertRoom = upsertRoom;
exports.getRoomByAlias = getRoomByAlias;
const supabase_js_1 = require("@supabase/supabase-js");
const config_js_1 = require("../shared/config.js");
const logger_js_1 = require("../shared/logger.js");
const dbLogger = logger_js_1.logger.child({ component: "database" });
let supabase = null;
function getSupabase() {
    if (!supabase) {
        supabase = (0, supabase_js_1.createClient)(config_js_1.config.supabase.url, config_js_1.config.supabase.serviceRoleKey, {
            auth: { persistSession: false },
            db: { schema: "public" },
        });
    }
    return supabase;
}
async function upsertDiscoveryQuery(query) {
    const client = getSupabase();
    const now = new Date().toISOString();
    const { data, error } = await client
        .from("discovery_queries")
        .upsert({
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
    }, { onConflict: "query,language,category,room", ignoreDuplicates: false })
        .select("id")
        .single();
    if (error) {
        dbLogger.error({ error: error.message }, "Failed to upsert discovery query");
        throw new Error(`Upsert discovery query failed: ${error.message}`);
    }
    return data.id;
}
async function getActiveDiscoveryQueries(limit = 50) {
    const client = getSupabase();
    const now = new Date().toISOString();
    const { data, error } = await client
        .from("discovery_queries")
        .select("*")
        .eq("is_active", true)
        .lte("next_run_at", now)
        .order("next_run_at", { ascending: true })
        .limit(limit);
    if (error) {
        dbLogger.error({ error: error.message }, "Failed to get discovery queries");
        throw new Error(`Get discovery queries failed: ${error.message}`);
    }
    return data ?? [];
}
async function updateDiscoveryQueryRun(queryId, success) {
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
async function upsertSource(source) {
    const client = getSupabase();
    const now = new Date().toISOString();
    const { data, error } = await client
        .from("sources")
        .upsert({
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
    }, { onConflict: "url", ignoreDuplicates: false })
        .select("id")
        .single();
    if (error) {
        dbLogger.error({ error: error.message, url: source.url }, "Failed to upsert source");
        throw new Error(`Upsert source failed: ${error.message}`);
    }
    return data.id;
}
async function getSourcesForMonitoring(limit = 100) {
    const client = getSupabase();
    const now = new Date().toISOString();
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
async function updateSourceCheck(sourceId, success, relevanceDelta = 0) {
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
    }
    else if (success && newFailureCount === 0) {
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
async function upsertSourceDocument(doc) {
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
async function upsertFreeroll(freeroll) {
    const client = getSupabase();
    const now = new Date().toISOString();
    // Check for existing by fingerprint
    const { data: existing, error: checkError } = await client
        .from("freerolls")
        .select("id, password, confidence")
        .eq("fingerprint", freeroll.fingerprint)
        .maybeSingle();
    if (checkError) {
        dbLogger.error({ error: checkError.message }, "Failed to check existing freeroll");
    }
    if (existing) {
        // Update if new data is better (higher confidence or new password)
        const shouldUpdate = freeroll.confidence > (existing.confidence ?? 0) ||
            (freeroll.password && !existing.password);
        if (shouldUpdate) {
            const { error } = await client
                .from("freerolls")
                .update({
                room_id: freeroll.roomId,
                tournament_name: freeroll.tournamentName,
                password: freeroll.password,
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
async function getFreerollsForPublishing(limit = 50) {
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
async function updateFreerollStatus(freerollId, status) {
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
async function insertTournamentPassword(password) {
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
async function insertSourceLink(link) {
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
async function getUnprocessedSourceLinks(limit = 50) {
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
async function markSourceLinkProcessed(linkId) {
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
async function logPublication(log) {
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
async function upsertRoom(room) {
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
async function getRoomByAlias(alias) {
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
//# sourceMappingURL=supabase.js.map