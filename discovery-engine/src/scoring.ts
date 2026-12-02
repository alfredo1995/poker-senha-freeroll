export interface SourceScoreInput {
  relevanceScore: number;
  successCount?: number;
  extractionCount?: number;
  validPasswordCount?: number;
  failureCount?: number;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
}

export interface SourceScore {
  score: number;
  quarantineUntil: Date | null;
  quarantined: boolean;
}

const MAX_FAILURES_BEFORE_QUARANTINE = 5;
const BASE_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24h

/**
 * Score a source so the crawl cycle focuses on domains/routes that actually
 * return 200 and deliver valid passwords, and demotes 403/zero-extraction ones.
 */
export function computeScore(input: SourceScoreInput, now = new Date()): SourceScore {
  const relevance = clamp(input.relevanceScore, 0, 100);
  const success = Math.max(0, input.successCount ?? 0);
  const extractions = Math.max(0, input.extractionCount ?? 0);
  const valid = Math.max(0, input.validPasswordCount ?? 0);
  const failures = Math.max(0, input.failureCount ?? 0);

  const successBonus = Math.min(success * 3, 30);
  const validBonus = Math.min(valid * 5, 40);
  const extractionBonus = Math.min(extractions * 0.5, 15);
  const failurePenalty = Math.min(failures * 4, 40);

  const score = clamp(relevance + successBonus + validBonus + extractionBonus - failurePenalty, 0, 200);

  const quarantineUntil = computeQuarantineUntil(input, now);

  return {
    score,
    quarantineUntil,
    quarantined: quarantineUntil ? quarantineUntil.getTime() > now.getTime() : false,
  };
}

function computeQuarantineUntil(input: SourceScoreInput, now: Date): Date | null {
  const failures = Math.max(0, input.failureCount ?? 0);
  if (failures < MAX_FAILURES_BEFORE_QUARANTINE) return null;

  const lastSuccess = input.lastSuccessAt ? Date.parse(input.lastSuccessAt) : 0;
  const lastFailure = input.lastFailureAt ? Date.parse(input.lastFailureAt) : now.getTime();

  // Only quarantine when failures are the most recent outcome.
  if (Number.isFinite(lastSuccess) && lastSuccess > lastFailure) return null;

  const overflow = failures - MAX_FAILURES_BEFORE_QUARANTINE;
  const cooldown = Math.min(BASE_COOLDOWN_MS * Math.pow(2, overflow), MAX_COOLDOWN_MS);
  return new Date(now.getTime() + cooldown);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}