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