import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function GET() {
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ error: "Supabase não configurado" }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    // Fetch source aggregates from sources table
    const { data: sources, error: sourcesError } = await supabase
      .from("sources")
      .select(
        "id, name, relevance_score, success_count, extraction_count, valid_password_count, failure_count, last_success_at, last_failure_at, quarantine_until, score, next_check_at, enabled, pattern"
      )
      .order("score", { ascending: false });

    if (sourcesError) {
      console.error("Sources query error:", sourcesError);
    }

    // Fetch recent feedback entries
    const { data: feedback, error: feedbackError } = await supabase
      .from("source_feedback")
      .select("source_id, run_at, http_status, success, new_documents, extractions, valid_passwords, pattern, hour_of_day, notes")
      .order("run_at", { ascending: false })
      .limit(500);

    if (feedbackError) {
      console.error("Feedback query error:", feedbackError);
    }

    // Aggregate feedback by source
    const feedbackBySource = new Map<string, Array<{
      run_at: string;
      http_status: number | null;
      success: boolean;
      new_documents: number;
      extractions: number;
      valid_passwords: number;
      pattern: string | null;
      hour_of_day: number | null;
      notes: string | null;
    }>>();

    if (feedback) {
      for (const row of feedback) {
        const existing = feedbackBySource.get(row.source_id) ?? [];
        existing.push({
          run_at: row.run_at,
          http_status: row.http_status,
          success: row.success,
          new_documents: row.new_documents,
          extractions: row.extractions,
          valid_passwords: row.valid_passwords,
          pattern: row.pattern,
          hour_of_day: row.hour_of_day,
          notes: row.notes,
        });
        feedbackBySource.set(row.source_id, existing);
      }
    }

    // Combine sources with their feedback
    const sourcesWithFeedback = (sources ?? []).map((source) => ({
      ...source,
      recent_feedback: feedbackBySource.get(source.id) ?? [],
    }));

    // Calculate summary stats
    const totalSources = sourcesWithFeedback.length;
    const enabledSources = sourcesWithFeedback.filter((s) => s.enabled).length;
    const quarantinedSources = sourcesWithFeedback.filter((s) => s.quarantine_until && new Date(s.quarantine_until) > new Date()).length;
    const totalExtractions = sourcesWithFeedback.reduce((sum, s) => sum + (s.extraction_count ?? 0), 0);
    const totalValidPasswords = sourcesWithFeedback.reduce((sum, s) => sum + (s.valid_password_count ?? 0), 0);
    const totalFailures = sourcesWithFeedback.reduce((sum, s) => sum + (s.failure_count ?? 0), 0);

    // Recent scan sourcesFailed (from cron scan)
    const { data: cronData, error: cronError } = await supabase
      .from("cron_runs")
      .select("sources_failed, created_at, collected, daily_tournaments_sent")
      .order("created_at", { ascending: false })
      .limit(20);

    // --- Enhanced Metrics ---

    // Selector aggregates (7 days)
    const { data: selectorMetrics, error: selectorError } = await supabase
      .from("selector_metrics")
      .select("*")
      .gte("date", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]);

    // Domain aggregates (7 days)
    const { data: domainMetrics, error: domainError } = await supabase
      .from("domain_metrics")
      .select("*")
      .gte("date", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]);

    // Hourly password heatmap (30 days)
    const { data: hourlyFeedback, error: hourlyError } = await supabase
      .from("source_feedback")
      .select("pattern, hour_of_day, valid_passwords, success")
      .eq("pattern", "password")
      .gte("run_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
      .eq("success", true)
      .gt("valid_passwords", 0);

    // Process selector aggregates
    const selectorAggregates = new Map<string, {
      selector: string;
      total_runs: number;
      successful_runs: number;
      total_extractions: number;
      total_valid_passwords: number;
      avg_latency_ms: number;
      success_rate: number;
    }>();

    if (selectorMetrics && !selectorError) {
      for (const row of selectorMetrics as any[]) {
        const key = row.selector;
        const existing = selectorAggregates.get(key) ?? {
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
        existing.avg_latency_ms = existing.total_runs > 0 
          ? (existing.avg_latency_ms * (existing.total_runs - (row.total_runs ?? 0)) + (row.total_latency_ms ?? 0)) / existing.total_runs
          : 0;
        existing.success_rate = existing.total_runs > 0 ? existing.successful_runs / existing.total_runs : 0;
        selectorAggregates.set(key, existing);
      }
    }

    // Process domain aggregates
    const domainAggregates = new Map<string, {
      domain: string;
      total_runs: number;
      successful_runs: number;
      blocked_count: number;
      success_rate: number;
      avg_latency_ms: number;
      last_seen: string;
    }>();

    if (domainMetrics && !domainError) {
      for (const row of domainMetrics as any[]) {
        const key = row.domain;
        const existing = domainAggregates.get(key) ?? {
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
        existing.avg_latency_ms = existing.total_runs > 0
          ? (existing.avg_latency_ms * (existing.total_runs - (row.total_runs ?? 0)) + (row.total_latency_ms ?? 0)) / existing.total_runs
          : 0;
        existing.success_rate = existing.total_runs > 0 ? existing.successful_runs / existing.total_runs : 0;
        existing.last_seen = row.last_seen > existing.last_seen ? row.last_seen : existing.last_seen;
        domainAggregates.set(key, existing);
      }
    }

    // Process hourly heatmap
    const hourlyHeatmap = new Array(24).fill(0).map((_, i) => ({ hour: i, passwords: 0, success_rate: 0 }));
    const hourlyRuns = new Array(24).fill(0);
    const hourlySuccess = new Array(24).fill(0);

    if (hourlyFeedback && !hourlyError) {
      for (const row of hourlyFeedback as any[]) {
        const hour = row.hour_of_day;
        if (hour >= 0 && hour <= 23) {
          hourlyHeatmap[hour].passwords += row.valid_passwords ?? 0;
          hourlyRuns[hour]++;
          if (row.success) hourlySuccess[hour]++;
        }
      }
    }

    for (let i = 0; i < 24; i++) {
      hourlyHeatmap[i].success_rate = hourlyRuns[i] > 0 ? hourlySuccess[i] / hourlyRuns[i] : 0;
    }

    // Source health trends (last 20 runs per source)
    const sourceHealthTrends = sourcesWithFeedback.map((source) => {
      const fb = feedbackBySource.get(source.id) ?? [];
      const recent = fb.slice(0, 20);
      const healthScore = recent.length > 0 
        ? recent.filter(r => r.success).length / recent.length 
        : 0;
      const trend = recent.length >= 10
        ? (recent.slice(0, 10).filter(r => r.success).length / 10) - 
          (recent.slice(10, 20).filter(r => r.success).length / 10)
        : 0;
      return {
        source_id: source.id,
        source_name: source.name,
        recent_runs: recent.length,
        health_score: healthScore,
        trend: trend, // positive = improving, negative = degrading
        last_success: source.last_success_at,
        last_failure: source.last_failure_at,
        quarantine_until: source.quarantine_until,
        score: source.score,
      };
    }).sort((a, b) => a.health_score - b.health_score); // worst first

    return NextResponse.json({
      sources: sourcesWithFeedback,
      summary: {
        totalSources,
        enabledSources,
        quarantinedSources,
        totalExtractions,
        totalValidPasswords,
        totalFailures,
      },
      recent_scans: cronData ?? [],
      cron_error: cronError?.message ?? null,
      // Enhanced metrics
      selector_aggregates: [...selectorAggregates.values()].sort((a, b) => b.total_valid_passwords - a.total_valid_passwords),
      domain_aggregates: [...domainAggregates.values()].sort((a, b) => b.total_runs - a.total_runs),
      hourly_heatmap: hourlyHeatmap,
      source_health_trends: sourceHealthTrends,
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Observability API error:", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}