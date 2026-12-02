import OpenAI from "openai";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { normalizeRoomName, PokerRoom } from "../shared/poker-rooms.js";
import { FreerollExtraction, SourceType } from "../shared/types.js";
import { addDeduplicateJob } from "../orchestrator/queues.js";
import {
  upsertFreeroll,
  insertTournamentPassword,
  getRoomByAlias,
  upsertRoom,
} from "../db/supabase.js";

const parserLogger = logger.child({ component: "parser" });

const openai = new OpenAI({
  apiKey: config.llm.apiKey,
  baseURL: config.llm.baseUrl,
});

const LLM_MAX_ATTEMPTS = 4;
const LLM_BASE_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callLLMWithRetry(
  documentId: string,
  prompt: string
): Promise<OpenAI.Chat.Completions.ChatCompletion | null> {
  for (let attempt = 1; attempt <= LLM_MAX_ATTEMPTS; attempt++) {
    try {
      return await openai.chat.completions.create({
        model: config.llm.model,
        temperature: config.llm.temperature,
        max_tokens: config.llm.maxTokens,
        messages: [
          { role: "system", content: "You are a precise data extraction assistant. Return only valid JSON." },
          { role: "user", content: prompt },
        ],
      });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const retryable = status === 429 || (typeof status === "number" && status >= 500);
      if (!retryable || attempt === LLM_MAX_ATTEMPTS) {
        parserLogger.error({ documentId, attempt, status, error }, "LLM request failed");
        return null;
      }
      const delay = LLM_BASE_DELAY_MS * Math.pow(2, attempt - 1);
      parserLogger.warn({ documentId, attempt, status, delay }, "LLM rate limited; backing off");
      await sleep(delay);
    }
  }
  return null;
}

/**
 * A "valid" password is a plausible room code: 4-20 alphanumeric chars.
 * This is the real, checkable signal we can trust without breaching ToS.
 */
export function sanitizePassword(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 20) return null;
  if (!/^[A-Za-z0-9]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Best-effort repair of truncated/LLM JSON: strips code fences, removes
 * trailing commas and closes dangling braces/brackets so JSON.parse succeeds.
 */
export function repairJson(raw: string): string | null {
  let text = raw.trim();
  text = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    JSON.parse(text);
    return text;
  } catch {
    // continue repairing
  }
  text = text.replace(/,\s*([}\]])/g, "$1");
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (const ch of text) {
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  while (stack.length) {
    const open = stack.pop();
    text += open === "{" ? "}" : "]";
  }
  try {
    JSON.parse(text);
    return text;
  } catch {
    return null;
  }
}

const EXTRACTION_PROMPT = `You are an expert at extracting poker freeroll information from unstructured text. 
Analyze the provided text and extract any freeroll tournament information.

Return a JSON object with this exact schema:
{
  "extractions": [
    {
      "room": "string|null",           // Poker room name (e.g., "GGPoker", "ACR", "PokerStars")
      "tournament_name": "string|null", // Tournament name
      "password": "string|null",        // Password if mentioned
      "date": "string|null",            // Date in YYYY-MM-DD format
      "time": "string|null",            // Time in HH:MM 24-hour format
      "timezone": "string|null",        // Timezone if mentioned (e.g., "UTC", "EST", "BRT")
      "prize_pool": "number|null",      // Prize pool amount
      "currency": "string|null",        // Currency (USD, EUR, BRL, etc.)
      "buy_in": "number|null",          // Buy-in amount (0 for freerolls)
      "registration_url": "string|null", // Registration/tournament URL
      "confidence": "number",           // 0.0 to 1.0 confidence score
      "evidence": "string"              // Exact text snippet supporting the extraction
    }
  ]
}

Rules:
1. Only extract information explicitly present in the text. Do not hallucinate.
2. If multiple tournaments in text, return array with multiple objects.
3. Password must be explicitly stated - do not guess codes.
4. Recognize poker room names and aliases (GG, GGPoker, ACR, PokerStars, PartyPoker, WPT, CoinPoker, 888poker, etc.)
5. Parse relative dates like "today", "tomorrow", "tonight" based on current date.
6. Recognize timezones: UTC, GMT, EST, EDT, PST, PDT, CET, CEST, BRT, BRST, MSK.
7. Prize pool: extract numbers with $ or currency symbols.
8. Freerolls have buy_in = 0 or null.
9. Confidence: 0.9+ for clear extractions, 0.5-0.8 for partial, <0.5 for uncertain.
10. Evidence: quote the exact relevant text segment (max 200 chars).

Current date: {{CURRENT_DATE}}
Current time: {{CURRENT_TIME}} ({{TIMEZONE}})

Text to analyze:
{{TEXT}}`;

function buildPrompt(text: string): string {
  const now = new Date();
  return EXTRACTION_PROMPT
    .replace("{{CURRENT_DATE}}", now.toISOString().split("T")[0])
    .replace("{{CURRENT_TIME}}", now.toTimeString().split(" ")[0].slice(0, 5))
    .replace("{{TIMEZONE}}", config.timezone)
    .replace("{{TEXT}}", text.slice(0, 8000)); // Limit text length
}

function parseDate(dateStr: string | null, fallbackDate: Date): Date | null {
  if (!dateStr) return null;

  try {
    // Try ISO format first
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) return parsed;

    // Try YYYY-MM-DD
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3]));
    }

    // Try DD/MM/YYYY
    const match2 = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match2) {
      return new Date(parseInt(match2[3]), parseInt(match2[2]) - 1, parseInt(match2[1]));
    }

    // Try relative dates
    const lower = dateStr.toLowerCase();
    const base = new Date(fallbackDate);
    if (lower === "today") return base;
    if (lower === "tomorrow") {
      base.setDate(base.getDate() + 1);
      return base;
    }
    if (lower === "tonight") return base;

  } catch {}

  return null;
}

function parseTime(timeStr: string | null): { hours: number; minutes: number } | null {
  if (!timeStr) return null;

  const match = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    const hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return { hours, minutes };
    }
  }

  return null;
}

function combineDateTime(date: Date | null, time: { hours: number; minutes: number } | null, timezone: string | null): Date | null {
  if (!date || !time) return null;

  const result = new Date(date);
  result.setHours(time.hours, time.minutes, 0, 0);

  // If timezone provided, adjust to UTC
  if (timezone) {
    const tzOffsets: Record<string, number> = {
      "UTC": 0, "GMT": 0,
      "EST": -5, "EDT": -4,
      "PST": -8, "PDT": -7,
      "CET": 1, "CEST": 2,
      "BRT": -3, "BRST": -2,
      "MSK": 3,
    };
    const offset = tzOffsets[timezone.toUpperCase()];
    if (offset !== undefined) {
      result.setHours(result.getHours() - offset);
    }
  }

  return result;
}

function generateFingerprint(room: string | null, name: string | null, date: Date | null, prizePool: number | null): string {
  const parts = [
    (room ?? "unknown").toLowerCase(),
    (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""),
    date ? date.toISOString().split("T")[0] : "nodate",
    prizePool?.toString() ?? "noprize",
  ];
  return require("node:crypto").createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

export async function extractFreerolls(
  documentId: string,
  sourceId: string,
  url: string,
  rawText: string,
  sourceType: string
): Promise<{ extractions: number; validPasswords: number }> {
  parserLogger.debug({ documentId, url }, "Starting AI extraction");

  try {
    const prompt = buildPrompt(rawText);

    const response = await callLLMWithRetry(documentId, prompt);
    if (!response) {
      return { extractions: 0, validPasswords: 0 };
    }

    const content = response.choices[0]?.message?.content;
    if (!content) {
      parserLogger.warn({ documentId }, "Empty response from LLM");
      return { extractions: 0, validPasswords: 0 };
    }

    let extractions: FreerollExtraction[];
    try {
      const repaired = repairJson(content);
      const parsed = JSON.parse(repaired ?? content);
      const rawExtractions = Array.isArray(parsed) ? parsed : parsed.extractions ?? [];
      // Convert snake_case from LLM to camelCase
      extractions = rawExtractions.map((ext: any) => ({
        room: ext.room ?? null,
        tournamentName: ext.tournament_name ?? ext.tournamentName ?? null,
        password: sanitizePassword(ext.password),
        date: ext.date ?? null,
        time: ext.time ?? null,
        timezone: ext.timezone ?? null,
        prizePool: ext.prize_pool ?? ext.prizePool ?? null,
        currency: ext.currency ?? null,
        buyIn: ext.buy_in ?? ext.buyIn ?? null,
        registrationUrl: ext.registration_url ?? ext.registrationUrl ?? null,
        sourceUrl: url,
        sourceType: sourceType as SourceType,
        confidence: ext.confidence ?? 0.5,
        evidence: ext.evidence ?? "",
        rawFields: ext.raw_fields ?? ext.rawFields ?? {},
      }));
    } catch (parseError) {
      parserLogger.error({ error: parseError, content: content.slice(0, 500) }, "Failed to parse LLM response");
      return { extractions: 0, validPasswords: 0 };
    }

    parserLogger.info({ documentId, count: extractions.length }, "Extractions received");

    const now = new Date();
    let processed = 0;
    let validPasswords = 0;

    for (const ext of extractions) {
      try {
        // Validate minimum required fields
        if (!ext.tournamentName && !ext.password) {
          parserLogger.debug({ extraction: ext }, "Skipping extraction with no name or password");
          continue;
        }

        if (ext.confidence < 0.3) {
          parserLogger.debug({ extraction: ext, confidence: ext.confidence }, "Skipping low confidence extraction");
          continue;
        }

        // Resolve room
        let roomId: string | null = null;
        if (ext.room) {
          const normalized = normalizeRoomName(ext.room);
          if (normalized) {
            const room = await getRoomByAlias(normalized);
            if (room) {
              roomId = room.id;
            } else {
              // Create room if not exists
              roomId = await upsertRoom({ name: normalized, aliases: [ext.room.toLowerCase()] });
            }
          }
        }

        // Parse date and time
        const parsedDate = parseDate(ext.date, now);
        const parsedTime = parseTime(ext.time);
        const startsAt = combineDateTime(parsedDate, parsedTime, ext.timezone);

        // Generate fingerprint for deduplication
        const fingerprint = generateFingerprint(
          ext.room,
          ext.tournamentName,
          startsAt,
          ext.prizePool
        );

        // Upsert freeroll
        const { id, isNew } = await upsertFreeroll({
          roomId,
          tournamentName: ext.tournamentName,
          password: ext.password,
          startsAt,
          timezone: ext.timezone,
          prizePool: ext.prizePool,
          currency: ext.currency ?? "USD",
          buyIn: ext.buyIn ?? 0,
          registrationUrl: ext.registrationUrl,
          sourceDocumentId: documentId,
          confidence: ext.confidence,
          fingerprint,
        });

        parserLogger.debug({ freerollId: id, isNew, confidence: ext.confidence }, "Freeroll processed");

        // If password found, store in password history
        if (ext.password && ext.password.trim()) {
          validPasswords++;
          await insertTournamentPassword({
            freerollId: id,
            password: ext.password.trim(),
            sourceId,
            confidence: ext.confidence,
          });
        }

        processed++;

        // Queue for deduplication check
        await addDeduplicateJob({ freerollId: id });

      } catch (extError) {
        parserLogger.error({ error: extError, extraction: ext }, "Failed to process extraction");
      }
    }

    return { extractions: processed, validPasswords };
  } catch (error) {
    parserLogger.error({ error, documentId }, "AI extraction failed");
    throw error;
  }
}

// Deterministic parser as fallback/backup
export function deterministicParse(text: string): FreerollExtraction[] {
  const results: FreerollExtraction[] = [];

  // Password patterns
  const passwordPatterns = [
    /(?:password|senha|pass)[:\s]+([A-Za-z0-9]{4,20})/gi,
    /(?:password|senha|pass)\s+(?:is|é)\s+([A-Za-z0-9]{4,20})/gi,
    /"([A-Za-z0-9]{6,20})"/g, // Quoted codes
  ];

  // Room patterns
  const roomPattern = /\b(GGPoker|ACR|PokerStars|PartyPoker|WPT|CoinPoker|888poker|RedStar|PPPoker|Suprema|7K Poker|ChampionPoker|KKPoker|PokerKing|Ignition|YaPoker|BetOnline|TigerGaming)\b/gi;

  // Prize patterns
  const prizePattern = /\$?(\d+(?:,\d{3})*(?:\.\d{2})?)\s*(?:USD|EUR|BRL|\$)/gi;

  // Date patterns
  const datePattern = /\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|today|tomorrow|tonight)\b/gi;

  // Time patterns
  const timePattern = /\b(\d{1,2}:\d{2})\b/g;

  // Simple single-pass extraction for obvious cases
  const passwords = [...text.matchAll(/password[:\s]+([A-Za-z0-9]{4,20})/gi)].map(m => m[1]);
  const rooms = [...text.matchAll(roomPattern)].map(m => m[1]);
  const prizes = [...text.matchAll(prizePattern)].map(m => parseFloat(m[1].replace(/,/g, "")));
  const dates = [...text.matchAll(datePattern)].map(m => m[1]);
  const times = [...text.matchAll(timePattern)].map(m => m[1]);

  if (passwords.length > 0 || rooms.length > 0) {
    results.push({
      room: rooms[0] ?? null,
      tournamentName: null,
      password: passwords[0] ?? null,
      date: dates[0] ?? null,
      time: times[0] ?? null,
      timezone: null,
      prizePool: prizes[0] ?? null,
      currency: "USD",
      buyIn: 0,
      registrationUrl: null,
      sourceUrl: "",
      sourceType: SourceType.Web,
      confidence: passwords.length > 0 && rooms.length > 0 ? 0.7 : 0.4,
      evidence: text.slice(0, 200),
      rawFields: {},
    });
  }

  return results;
}