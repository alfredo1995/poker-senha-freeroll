import { getSupabase } from "./supabase.js";
import { logger } from "../shared/logger.js";
import { computeScore } from "../scoring.js";

const feedbackLogger = logger.child({ component: "feedback" });

export interface SourceFeedbackEntry {
  sourceId: string;
  httpStatus?: number | null;
  success: boolean;
  newDocuments?: number;
  extractions?: number;
  validPasswords?: number;
  pattern?: string | null;
  notes?: string | null;
  selector?: string | null;
  domain?: string | null;
  latencyMs?: number;
}

interface SourceAggregate {
  success_count: number;
  extraction_count: number;
  valid_password_count: number;
  failure_count: number;
  relevance_score: number;
  last_success_at: string | null;
  last_failure_at: string | null;
}

interface SelectorAggregate {
  selector: string;
  total_runs: number;
  successful_runs: number;
  total_extractions: number;
  total_valid_passwords: number;
  avg_latency_ms: number;
  success_rate: number;
}

interface HourlyAggregate {
  hour_of_day: number;
  pattern: string;
  hits: number;
  success_rate: number;
}

interface DomainAggregate {
  domain: string;
  total_runs: number;
  successful_runs: number;
  blocked_count: number;
  success_rate: number;
  avg_latency_ms: number;
  last_seen: string;
}

/**
 * Record one run outcome for a source. Best-effort: a missing table/columns
 * (migration not applied) must never abort the cycle.
 */
export async function recordSourceFeedback(entry: SourceFeedbackEntry): Promise<void> {
  const client = getSupabase();
  const now = new Date();

  try {
    const { error } = await client.from("source_feedback").insert({
      source_id: entry.sourceId,
      run_at: now.toISOString(),
      http_status: entry.httpStatus ?? null,
      success: entry.success,
      new_documents: entry.newDocuments ?? 0,
      extractions: entry.extractions ?? 0,
      valid_passwords: entry.validPasswords ?? 0,
      pattern: entry.pattern ?? null,
      hour_of_day: now.getHours(),
      notes: entry.notes ?? null,
    });
    if (error) {
      feedbackLogger.debug({ error: error.message, sourceId: entry.sourceId }, "source_feedback insert skipped");
    }
  } catch (error) {
    feedbackLogger.debug({ error, sourceId: entry.sourceId }, "source_feedback insert failed");
  }

  // Also record enhanced metrics if selector/domain provided
  if (entry.selector || entry.domain) {
    await recordEnhancedMetrics(entry, now);
  }
}

async function recordEnhancedMetrics(entry: SourceFeedbackEntry, now: Date): Promise<void> {
  const client = getSupabase();
  
  try {
    // Record selector-level metrics
    if (entry.selector) {
      await client.from("selector_metrics").upsert({
        selector: entry.selector,
        hour_of_day: now.getHours(),
        date: now.toISOString().split("T")[0],
        total_runs: 1,
        successful_runs: entry.success ? 1 : 0,
        total_extractions: entry.extractions ?? 0,
        total_valid_passwords: entry.validPasswords ?? 0,
        total_latency_ms: entry.latencyMs ?? 0,
        updated_at: now.toISOString(),
      }, {
        onConflict: "selector,hour_of_day,date",
        ignoreDuplicates: false,
      });
    }

    // Record domain-level metrics
    if (entry.domain) {
      await client.from("domain_metrics").upsert({
        domain: entry.domain,
        hour_of_day: now.getHours(),
        date: now.toISOString().split("T")[0],
        total_runs: 1,
        successful_runs: entry.success ? 1 : 0,
        blocked_count: (entry.httpStatus === 403 || entry.httpStatus === 429) ? 1 : 0,
        total_latency_ms: entry.latencyMs ?? 0,
        last_seen: now.toISOString(),
        updated_at: now.toISOString(),
      }, {
        onConflict: "domain,hour_of_day,date",
        ignoreDuplicates: false,
      });
    }
  } catch (error) {
    // Table might not exist yet - silent fail
    feedbackLogger.debug({ error, selector: entry.selector, domain: entry.domain }, "enhanced metrics insert failed (table may not exist)");
  }
}

/**
 * Update a source's aggregate counters, recompute its score and apply
 * quarantine/cooldown. Best-effort like recordSourceFeedback.
 */
export async function applySourceScore(
  sourceId: string,
  outcome: { success: boolean; httpStatus?: number | null; newDocuments?: number; extractions?: number; validPasswords?: number },
): Promise<void> {
  const client = getSupabase();

  try {
    const { data: current, error: getError } = await client
      .from("sources")
      .select(
        "relevance_score, success_count, extraction_count, valid_password_count, failure_count, last_success_at, last_failure_at"
      )
      .eq("id", sourceId)
      .maybeSingle();

    if (getError || !current) {
      feedbackLogger.debug({ error: getError?.message, sourceId }, "applySourceScore skipped (no row/columns)");
      return;
    }

    const agg = current as SourceAggregate;
    const now = new Date();

    const successCount = (agg.success_count ?? 0) + (outcome.success ? 1 : 0);
    const failureCount = outcome.success ? 0 : (agg.failure_count ?? 0) + 1;
    const extractionCount = (agg.extraction_count ?? 0) + (outcome.extractions ?? 0);
    const validPasswordCount = (agg.valid_password_count ?? 0) + (outcome.validPasswords ?? 0);

    const lastSuccessAt = outcome.success ? now.toISOString() : agg.last_success_at ?? null;
    const lastFailureAt = outcome.success ? agg.last_failure_at ?? null : now.toISOString();

    const { score, quarantineUntil } = computeScore(
      {
        relevanceScore: agg.relevance_score ?? 0,
        successCount,
        extractionCount,
        validPasswordCount,
        failureCount,
        lastSuccessAt,
        lastFailureAt,
      },
      now
    );

    const { error: updateError } = await client
      .from("sources")
      .update({
        success_count: successCount,
        failure_count: failureCount,
        extraction_count: extractionCount,
        valid_password_count: validPasswordCount,
        last_success_at: lastSuccessAt,
        last_failure_at: lastFailureAt,
        quarantine_until: quarantineUntil?.toISOString() ?? null,
        score,
        updated_at: now.toISOString(),
      })
      .eq("id", sourceId);

    if (updateError) {
      feedbackLogger.debug({ error: updateError.message, sourceId }, "applySourceScore update skipped");
    }
  } catch (error) {
    feedbackLogger.debug({ error, sourceId }, "applySourceScore failed");
  }
}

export interface BestHour {
  pattern: string;
  hour_of_day: number;
  hits: number;
}

/**
 * Learn which hours of day actually yield passwords, per pattern.
 * Returns the top hours by hit count (best-effort, empty on any error).
 */
export async function getBestHours(limit = 20): Promise<BestHour[]> {
  const client = getSupabase();
  try {
    const { data, error } = await client
      .from("source_feedback")
      .select("pattern, hour_of_day, valid_passwords")
      .eq("success", true)
      .gt("valid_passwords", 0)
      .order("run_at", { ascending: false })
      .limit(500);

    if (error || !data) return [];

    const buckets = new Map<string, number>();
    for (const row of data as Array<{ pattern: string | null; hour_of_day: number | null }>) {
      const pattern = row.pattern ?? "password";
      const hour = row.hour_of_day ?? -1;
      if (hour < 0) continue;
      const key = `${pattern}@${hour}`;
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }

    return [...buckets.entries()]
      .map(([key, hits]) => {
        const [pattern, hour] = key.split("@");
        return { pattern, hour_of_day: Number(hour), hits };
      })
      .sort((a, b) => b.hits - a.hits)
      .slice(0, limit);
  } catch (error) {
    feedbackLogger.debug({ error }, "getBestHours failed");
    return [];
  }
}

/**
 * Get selector-level aggregates for diagnostics.
 */
export async function getSelectorAggregates(days = 7): Promise<SelectorAggregate[]> {
  const client = getSupabase();
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    
    const { data, error } = await client
      .from("selector_metrics")
      .select("*")
      .gte("date", cutoff.toISOString().split("T")[0]);
    
    if (error || !data) return [];

    const aggregates = new Map<string, SelectorAggregate>();
    
    for (const row of data as any[]) {
      const key = row.selector;
      const existing = aggregates.get(key) ?? {
        selector: key,
        total_runs: 0,
        successful_runs: 0,
        total_extractions: 0,
        total_valid_passwords: 0,
        avg_latency_ms: 0,
        success_rate: 0,
      };
      
      existing.total_runs += row.total_runs ?? 0;
      existing.successful_runs += row.successful_runs ?? 0;
      existing.total_extractions += row.total_extractions ?? 0;
      existing.total_valid_passwords += row.total_valid_passwords ?? 0;
      existing.avg_latency_ms = (existing.avg_latency_ms * (existing.total_runs - (row.total_runs ?? 0)) + (row.total_latency_ms ?? 0)) / existing.total_runs;
      existing.success_rate = existing.total_runs > 0 ? existing.successful_runs / existing.total_runs : 0;
      
      aggregates.set(key, existing);
    }

    return [...aggregates.values()].sort((a, b) => b.total_valid_passwords - a.total_valid_passwords);
  } catch (error) {
    feedbackLogger.debug({ error }, "getSelectorAggregates failed (table may not exist)");
    return [];
  }
}

/**
 * Get domain-level aggregates for diagnostics.
 */
export async function getDomainAggregates(days = 7): Promise<DomainAggregate[]> {
  const client = getSupabase();
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    
    const { data, error } = await client
      .from("domain_metrics")
      .select("*")
      .gte("date", cutoff.toISOString().split("T")[0]);
    
    if (error || !data) return [];

    const aggregates = new Map<string, DomainAggregate>();
    
    for (const row of data as any[]) {
      const key = row.domain;
      const existing = aggregates.get(key) ?? {
        domain: key,
        total_runs: 0,
        successful_runs: 0,
        blocked_count: 0,
        success_rate: 0,
        avg_latency_ms: 0,
        last_seen: row.last_seen,
      };
      
      existing.total_runs += row.total_runs ?? 0;
      existing.successful_runs += row.successful_runs ?? 0;
      existing.blocked_count += row.blocked_count ?? 0;
      existing.avg_latency_ms = (existing.avg_latency_ms * (existing.total_runs - (row.total_runs ?? 0)) + (row.total_latency_ms ?? 0)) / existing.total_runs;
      existing.success_rate = existing.total_runs > 0 ? existing.successful_runs / existing.total_runs : 0;
      existing.last_seen = row.last_seen > existing.last_seen ? row.last_seen : existing.last_seen;
      
      aggregates.set(key, existing);
    }

    return [...aggregates.values()].sort((a, b) => b.total_runs - a.total_runs);
  } catch (error) {
    feedbackLogger.debug({ error }, "getDomainAggregates failed (table may not exist)");
    return [];
  }
}

/**
 * Get hourly aggregates for a specific pattern.
 */
export async function getHourlyAggregates(pattern = "password", days = 30): Promise<HourlyAggregate[]> {
  const client = getSupabase();
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    
    const { data, error } = await client
      .from("source_feedback")
      .select("pattern, hour_of_day, valid_passwords, success")
      .eq("pattern", pattern)
      .gte("run_at", cutoff.toISOString());
    
    if (error || !data) return [];

    const buckets = new Map<number, { hits: number; runs: number }>();
    
    for (const row of data as any[]) {
      const hour = row.hour_of_day;
      if (hour < 0 || hour > 23) continue;
      
      const existing = buckets.get(hour) ?? { hits: 0, runs: 0 };
      existing.runs++;
      if (row.success && (row.valid_passwords ?? 0) > 0) {
        existing.hits += row.valid_passwords;
      }
      buckets.set(hour, existing);
    }

    return [...buckets.entries()]
      .map(([hour, { hits, runs }]) => ({
        pattern,
        hour_of_day: hour,
        hits,
        success_rate: runs > 0 ? hits / runs : 0,
      }))
      .sort((a, b) => b.hits - a.hits);
  } catch (error) {
    feedbackLogger.debug({ error }, "getHourlyAggregates failed");
    return [];
  }
}

/**
 * Generate diagnostic report for logging.
 */
export async function generateDiagnosticReport(): Promise<string> {
  const [selectors, domains, hours] = await Promise.all([
    getSelectorAggregates(7),
    getDomainAggregates(7),
    getHourlyAggregates("password", 30),
  ]);

  let report = "\n=== DIAGNOSTIC REPORT ===\n";
  report += `Generated: ${new Date().toISOString()}\n\n`;

  report += "--- Selector Performance (7d) ---\n";
  for (const s of selectors.slice(0, 10)) {
    report += `${s.selector}: runs=${s.total_runs}, success=${(s.success_rate * 100).toFixed(1)}%, extractions=${s.total_extractions}, valid_pwds=${s.total_valid_passwords}, avg_latency=${Math.round(s.avg_latency_ms)}ms\n`;
  }

  report += "\n--- Domain Health (7d) ---\n";
  for (const d of domains.slice(0, 15)) {
    const status = d.success_rate < 0.3 ? "🔴" : d.success_rate < 0.6 ? "🟡" : "🟢";
    report += `${status} ${d.domain}: runs=${d.total_runs}, success=${(d.success_rate * 100).toFixed(1)}%, blocked=${d.blocked_count}, avg_latency=${Math.round(d.avg_latency_ms)}ms\n`;
  }

  report += "\n--- Best Hours for Passwords (30d) ---\n";
  for (const h of hours.slice(0, 5)) {
    report += `${h.hour_of_day}:00 - ${h.hits} passwords (${(h.success_rate * 100).toFixed(1)}% success rate)\n`;
  }

  report += "\n=== END REPORT ===\n";
  return report;
}

/**
 * Log diagnostic report at info level.
 */
export async function logDiagnosticReport(): Promise<void> {
  try {
    const report = await generateDiagnosticReport();
    feedbackLogger.info({}, report);
  } catch (error) {
    feedbackLogger.debug({ error }, "Failed to generate diagnostic report");
  }
}

/**
 * Temporal scheduling: if a source (or its pattern) has learned best hours that
 * yield passwords, move next_check_at to the next such hour so the cycle crawls
 * it when it actually pays off. Best-effort.
 */
export async function applyTemporalScheduling(
  sourceId: string,
  pattern = "password"
): Promise<void> {
  const client = getSupabase();
  try {
    const best = await getBestHours(50);
    const forPattern = best.filter((b) => b.pattern === pattern).sort((a, b) => b.hits - a.hits);
    if (forPattern.length === 0) return;

    const now = new Date();
    const currentHour = now.getHours();
    // Pick the next best hour (strictly ahead, wrapping to tomorrow).
    const upcoming = forPattern
      .map((b) => b.hour_of_day)
      .filter((h) => h > currentHour)
      .sort((a, b) => a - b)[0];

    const targetHour = upcoming ?? forPattern[0].hour_of_day;
    const next = new Date(now);
    next.setHours(targetHour, 0, 0, 0);
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);

    const { error } = await client
      .from("sources")
      .update({ next_check_at: next.toISOString(), updated_at: now.toISOString() })
      .eq("id", sourceId);
    if (error) {
      feedbackLogger.debug({ error: error.message, sourceId }, "applyTemporalScheduling skipped");
    }
  } catch (error) {
    feedbackLogger.debug({ error, sourceId }, "applyTemporalScheduling failed");
  }
}

/**
 * Returns true at most once per calendar day (Brazil time) for the Telegram
 * donation request. Best-effort: if the table is missing, returns false so we
 * never spam.
 */
export async function shouldSendDonationToday(): Promise<boolean> {
  const client = getSupabase();
  try {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const { data, error } = await client
      .from("donation_requests")
      .insert({ request_date: today })
      .select("id")
      .maybeSingle();

    if (error?.code === "23505") return false; // already sent today
    if (error || !data) return false;
    return true;
  } catch {
    return false;
  }
}