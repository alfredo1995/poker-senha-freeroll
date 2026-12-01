import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { IDiscoveryQueryRepository, DiscoveryQuery } from "../../../domain";
import { DomainError } from "../../../shared/errors";

export class SupabaseDiscoveryQueryRepository implements IDiscoveryQueryRepository {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
    });
  }

  async upsert(query: {
    query: string;
    language: string;
    category: string;
    room?: string | null;
    nextRunAt?: Date;
  }): Promise<string> {
    const now = new Date().toISOString();

    const { data, error } = await this.client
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
        { onConflict: "query,language,category,room", ignoreDuplicates: false },
      )
      .select("id")
      .single();

    if (error) throw new DomainError("DB_ERROR", error.message);
    return data.id;
  }

  async getActive(limit = 50): Promise<DiscoveryQuery[]> {
    const now = new Date().toISOString();
    const { data, error } = await this.client
      .from("discovery_queries")
      .select("*")
      .eq("is_active", true)
      .lte("next_run_at", now)
      .order("next_run_at", { ascending: true })
      .limit(limit);

    if (error) throw new DomainError("DB_ERROR", error.message);
    return (data ?? []) as DiscoveryQuery[];
  }

  async updateRun(queryId: string, success: boolean): Promise<void> {
    const now = new Date();
    const { data: current } = await this.client
      .from("discovery_queries")
      .select("success_rate, consecutive_failures")
      .eq("id", queryId)
      .single();

    const newConsecutiveFailures = success ? 0 : (current?.consecutive_failures ?? 0) + 1;
    const newSuccessRate = success
      ? Math.min(100, (current?.success_rate ?? 0) + 1)
      : Math.max(0, (current?.success_rate ?? 0) - 5);

    const nextRunAt = new Date(now.getTime() + (success ? 60 : 30) * 60 * 1000);

    const { error } = await this.client
      .from("discovery_queries")
      .update({
        last_run_at: now.toISOString(),
        next_run_at: nextRunAt.toISOString(),
        success_rate: newSuccessRate,
        consecutive_failures: newConsecutiveFailures,
        updated_at: now.toISOString(),
      })
      .eq("id", queryId);

    if (error) throw new DomainError("DB_ERROR", error.message);
  }
}
