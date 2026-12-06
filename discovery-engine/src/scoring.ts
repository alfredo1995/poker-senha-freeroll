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

export function scoreDiscoveredSourceLink(urlValue: string, classification: string | null): number {
  let url: URL;
  try {
    url = new URL(urlValue);
  } catch {
    return 0;
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    !hostname.includes(".") ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    /^\d+(?:\.\d+){3}$/.test(hostname) ||
    hostname.includes(":")
  ) {
    return 0;
  }

  const signals = `${classification ?? ""} ${url.pathname} ${hostname}`.toLowerCase();
  const freeroll = /\bfree[\s-]?rolls?\b/.test(signals);
  const password = /\b(password|passcode|senha|contraseña)\b/.test(signals);
  const poker = /\bpoker\b/.test(signals);
  const tournament = /\b(tournament|torneio|eventos?)\b/.test(signals);
  const schedule = /\b(schedule|agenda|daily|weekly|di[aá]rio|semanal)\b/.test(signals);

  if (
    !freeroll &&
    !(password && (poker || tournament)) &&
    !(poker && tournament && schedule)
  ) {
    return 0;
  }

  return Math.min(
    100,
    (freeroll ? 45 : 0) +
      (password ? 35 : 0) +
      (poker ? 20 : 0) +
      (tournament ? 20 : 0) +
      (schedule ? 10 : 0),
  );
}

export function computeSourceCheckState(
  currentFailureCount: number,
  currentIntervalMinutes: number,
  success: boolean,
  now = new Date(),
) {
  const failures = success ? 0 : Math.max(0, currentFailureCount) + 1;
  let interval = Number.isFinite(currentIntervalMinutes)
    ? Math.max(15, Math.min(1440, currentIntervalMinutes))
    : 60;

  if (!success && failures > 3) {
    interval = Math.min(interval * 2, 1440);
  } else if (success) {
    interval = Math.max(15, Math.floor(interval * 0.9));
  }

  return {
    failureCount: failures,
    intervalMinutes: interval,
    status: !success && failures >= 10 ? "failed" : "active",
    nextCheckAt: new Date(now.getTime() + interval * 60_000),
  };
}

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