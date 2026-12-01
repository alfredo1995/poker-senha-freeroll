import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { ISourceRepository, Source } from "../../../domain";
import { DomainError } from "../../../shared/errors";

export class SupabaseSourceRepository implements ISourceRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }

  async upsert(source: {
    url: string;
    domain: string;
    sourceType: string;
    discoveryOrigin: string;
    relevanceScore?: number;
    checkIntervalMinutes?: number;
    metadata?: Record<string, unknown>;
  }): Promise<string> {
    const now = new Date().toISOString();

    const { data, error } = await this.client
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
        { onConflict: "url", ignoreDuplicates: false },
      )
      .select("id")
      .single();

    if (error) throw new DomainError("DB_ERROR", error.message);
    return data.id;
  }

  async getForMonitoring(limit = 100): Promise<Source[]> {
    const now = new Date().toISOString();
    const { data, error } = await this.client
      .from("sources")
      .select("*")
      .eq("status", "active")
      .lte("next_check_at", now)
      .order("relevance_score", { ascending: false })
      .limit(limit);

    if (error) throw new DomainError("DB_ERROR", error.message);
    return (data ?? []) as Source[];
  }

  async updateCheck(
    sourceId: string,
    success: boolean,
    relevanceDelta: number = 0,
  ): Promise<void> {
    const now = new Date();

    const { data: current } = await this.client
      .from("sources")
      .select("relevance_score, failure_count, check_interval_minutes")
      .eq("id", sourceId)
      .single();

    const newFailureCount = success ? 0 : (current?.failure_count ?? 0) + 1;
    const newRelevance = Math.max(0, Math.min(100, (current?.relevance_score ?? 0) + relevanceDelta));
    let newInterval = current?.check_interval_minutes ?? 60;

    if (!success && newFailureCount > 3) {
      newInterval = Math.min(newInterval * 2, 1440);
    } else if (success && newFailureCount === 0) {
      newInterval = Math.max(15, Math.floor(newInterval * 0.9));
    }

    const nextCheckAt = new Date(now.getTime() + newInterval * 60 * 1000);
    let status = "active";
    if (newFailureCount >= 10) status = "failed";

    const { error } = await this.client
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

    if (error) throw new DomainError("DB_ERROR", error.message);
  }
}
