import OpenAI from "openai";
import { z } from "zod";
import { config } from "../shared/config.js";
import { logger } from "../shared/logger.js";
import { normalizeRoomName, PokerRoom } from "../shared/poker-rooms.js";
import { EntryType, FreerollExtraction, SourceType } from "../shared/types.js";
import { inferEntryType } from "../shared/entry-type.js";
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

// --- Zod Schema for Strict LLM Output Validation ---

const FreerollExtractionSchema = z.object({
  room: z.string().nullable(),
  tournament_name: z.string().nullable(),
  password: z.string().nullable(),
  entry_type: z.enum(["password", "none", "ticket", "invite"]).optional(),
  date: z.string().nullable(),
  time: z.string().nullable(),
  timezone: z.string().nullable(),
  prize_pool: z.number().nullable(),
  currency: z.string().nullable(),
  buy_in: z.number().nullable(),
  registration_url: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  evidence: z.string().max(500),
  raw_fields: z.record(z.unknown()).optional(),
});

const ExtractionResponseSchema = z.object({
  extractions: z.array(FreerollExtractionSchema),
});

type ValidatedExtraction = z.infer<typeof FreerollExtractionSchema>;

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
  if (/^(none|nopass(?:word)?|no|open|ticket|invite|pending|unknown)$/i.test(trimmed)) {
    return null;
  }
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
      "entry_type": "password|none|ticket|invite", // Access method
      "date": "string|null",            // Date in YYYY-MM-DD format
      "time": "string|null",            // Time in HH:MM 24-hour format
      "timezone": "string|null",        // Timezone if mentioned (e.g., "UTC", "EST", "BRT")
      "prize_pool": "number|null",      // Prize pool amount
      "currency": "string|null",        // Currency (USD, EUR, BRL, etc.)
      "buy_in": "number|null",          // Buy-in amount (0 for freerolls)
      "registration_url": "string|null", // Registration/tournament URL
      "confidence": "number",           // 0.0 to 1.0 confidence score
      "evidence": "string"              // Exact text snippet supporting the extraction (max 200 chars)
    }
  ]
}

Rules:
1. Only extract information explicitly present in the text. Do not hallucinate.
2. If multiple tournaments in text, return array with multiple objects.
3. Password must be explicitly stated - do not guess codes.
4. Recognize poker room names and aliases (GG, GGPoker, ACR, PokerStars, PartyPoker, WPT Global, CoinPoker, 888poker, RedStar, PokerKing, Suprema, BetOnline, 7K Poker, ChampionPoker, KKPoker, Ignition, YaPoker, JackPoker, etc.)
5. Parse relative dates like "today", "tomorrow", "tonight" based on current date.
6. Recognize timezones: UTC, GMT, EST, EDT, PST, PDT, CET, CEST, BRT, BRST, MSK.
7. Prize pool: extract numbers with $ or currency symbols.
8. Freerolls have buy_in = 0 or null.
9. Classify access as "password" only when a password is required, "none" for open entry, "ticket" for ticket entry, or "invite" for invitation-only entry. Do not treat tickets or invitations as passwords.
10. Confidence: 0.9+ for clear extractions, 0.5-0.8 for partial, <0.5 for uncertain.
11. Evidence: quote the exact relevant text segment (max 200 chars).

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

function parseDate(dateStr: string | null, reference: Date, timezone: string | null): Date | null {
  if (!dateStr) return null;
  const value = dateStr.trim().toLowerCase();
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dayFirst = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const parts = iso ? iso.slice(1) : dayFirst?.slice(1).reverse();
  if (parts) {
    const [year, month, day] = parts.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
  }
  const relativeDays = { today: 0, tonight: 0, hoje: 0, tomorrow: 1, "amanhã": 1 };
  if (!Object.hasOwn(relativeDays, value)) return null;
  const offset = timezoneOffsetMinutes(timezone);
  if (offset === null) return null;
  const date = new Date(reference.getTime() + offset * 60_000);
  date.setUTCDate(date.getUTCDate() + relativeDays[value as keyof typeof relativeDays]);
  return date;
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

function timezoneOffsetMinutes(timezone: string | null): number | null {
  if (!timezone) return null;
  const tzOffsets: Record<string, number> = {
      "UTC": 0, "GMT": 0,
      "EST": -5, "EDT": -4,
      "PST": -8, "PDT": -7,
      "CET": 1, "CEST": 2,
      "BRT": -3, "BRST": -2,
      "MSK": 3,
    "AMERICA/SAO_PAULO": -3,
  };
  const zone = timezone.trim().toUpperCase();
  const offset = tzOffsets[zone];
  if (offset !== undefined) return offset * 60;
  const numeric = zone.match(/^(?:UTC|GMT)?([+-])(\d{2}):?(\d{2})$/);
  if (!numeric || Number(numeric[2]) > 14 || Number(numeric[3]) > 59) return null;
  return (Number(numeric[2]) * 60 + Number(numeric[3])) * (numeric[1] === "-" ? -1 : 1);
}

function combineDateTime(date: Date | null, time: { hours: number; minutes: number } | null, timezone: string | null): Date | null {
  if (!date || !time) return null;
  const offset = timezoneOffsetMinutes(timezone);
  if (offset === null) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), time.hours, time.minutes - offset));
}

function generateFingerprint(room: string | null, name: string | null, date: Date | null): string {
  const parts = [
    (room ?? "unknown").toLowerCase(),
    (name ?? "").trim().toLowerCase().replace(/\s+/g, " "),
    date?.toISOString() ?? "nodate",
  ];
  return require("node:crypto").createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

// --- Deterministic Parser (Enhanced) ---

interface DeterministicExtraction {
  room: string | null;
  tournamentName: string | null;
  password: string | null;
  entryType: EntryType;
  date: string | null;
  time: string | null;
  timezone: string | null;
  prizePool: number | null;
  currency: string;
  buyIn: number;
  registrationUrl: string | null;
  confidence: number;
  evidence: string;
  rawFields: Record<string, unknown>;
}

const ROOM_PATTERNS = [
  { pattern: /\b(GGPoker|GG\s*Poker)\b/gi, name: "GGPoker" },
  { pattern: /\b(ACR|America'?s?\s*Cardroom)\b/gi, name: "ACR" },
  { pattern: /\b(PokerStars|Poker\s*Stars)\b/gi, name: "PokerStars" },
  { pattern: /\b(PartyPoker|Party\s*Poker)\b/gi, name: "PartyPoker" },
  { pattern: /\b(WPT|WPT\s*Global)\b/gi, name: "WPT" },
  { pattern: /\b(CoinPoker|Coin\s*Poker)\b/gi, name: "CoinPoker" },
  { pattern: /\b(888poker|888\s*Poker)\b/gi, name: "888poker" },
  { pattern: /\b(RedStar|Red\s*Star(?:\s*Poker)?)\b/gi, name: "RedStar" },
  { pattern: /\b(PPPoker|PP\s*Poker)\b/gi, name: "PPPoker" },
  { pattern: /\b(Suprema|Suprema\s*Poker)\b/gi, name: "Suprema" },
  { pattern: /\b(7K\s*Poker|7K)\b/gi, name: "7K Poker" },
  { pattern: /\b(ChampionPoker|Champion\s*Poker)\b/gi, name: "ChampionPoker" },
  { pattern: /\b(KKPoker|KK\s*Poker)\b/gi, name: "KKPoker" },
  { pattern: /\b(PokerKing|Poker\s*King)\b/gi, name: "PokerKing" },
  { pattern: /\b(Ignition|Ignition\s*Poker)\b/gi, name: "Ignition" },
  { pattern: /\b(YaPoker|Ya\s*Poker)\b/gi, name: "YaPoker" },
  { pattern: /\b(BetOnline|Bet\s*Online)\b/gi, name: "BetOnline" },
  { pattern: /\b(TigerGaming|Tiger\s*Gaming)\b/gi, name: "TigerGaming" },
  { pattern: /\b(JackPoker|Jack\s*Poker)\b/gi, name: "JackPoker" },
];

const PASSWORD_PATTERNS = [
  /(?:password|senha|pass|codigo|código)[:\s]+([A-Za-z0-9]{4,20})/gi,
  /(?:password|senha|pass)\s+(?:is|é|:)\s+([A-Za-z0-9]{4,20})/gi,
  /["']([A-Za-z0-9]{6,20})["']/g,
  /\b([A-Za-z0-9]{8,20})\b(?=\s*(?:é a senha|is the password|password is))/gi,
];

const PRIZE_PATTERNS = [
  /\$?(\d+(?:,\d{3})*(?:\.\d{2})?)\s*(?:USD|EUR|BRL|\$)/gi,
  /(?:prize|premiação|premio|gtd|garantido)[:\s]*\$?(\d+(?:,\d{3})*(?:\.\d{2})?)/gi,
  /\$(\d+(?:,\d{3})*(?:\.\d{2})?)/g,
];

const DATE_PATTERNS = [
  /\b(\d{4}-\d{2}-\d{2})\b/g,
  /\b(\d{2}\/\d{2}\/\d{4})\b/g,
  /\b(today|tomorrow|tonight|hoje|amanhã|esta noite)\b/gi,
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s*(\d{4})?\b/gi,
  /\b(Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)\s+(\d{1,2}),?\s*(\d{4})?\b/gi,
];

const TIME_PATTERNS = [
  /\b(\d{1,2}:\d{2})\b/g,
  /\b(\d{1,2})h(\d{2})\b/g,
];

function detectRoom(text: string): string | null {
  for (const { pattern, name } of ROOM_PATTERNS) {
    if (pattern.test(text)) return name;
  }
  return null;
}

function extractPasswords(text: string): string[] {
  const passwords: string[] = [];
  for (const pattern of PASSWORD_PATTERNS) {
    const matches = [...text.matchAll(pattern)];
    for (const m of matches) {
      const pwd = sanitizePassword(m[1] ?? m[0]);
      if (pwd) passwords.push(pwd);
    }
  }
  return [...new Set(passwords)]; // deduplicate
}

function extractPrizes(text: string): number[] {
  const prizes: number[] = [];
  for (const pattern of PRIZE_PATTERNS) {
    const matches = [...text.matchAll(pattern)];
    for (const m of matches) {
      const val = parseFloat(m[1].replace(/,/g, ""));
      if (!isNaN(val) && val > 0) prizes.push(val);
    }
  }
  return prizes;
}

function extractDates(text: string): string[] {
  const dates: string[] = [];
  for (const pattern of DATE_PATTERNS) {
    const matches = [...text.matchAll(pattern)];
    for (const m of matches) {
      dates.push(m[1] ?? m[0]);
    }
  }
  return dates;
}

function extractTimes(text: string): string[] {
  const times: string[] = [];
  for (const pattern of TIME_PATTERNS) {
    const matches = [...text.matchAll(pattern)];
    for (const m of matches) {
      times.push(m[1] ?? m[0].replace("h", ":"));
    }
  }
  return times;
}

function extractTournamentName(text: string): string | null {
  // Try to find tournament name patterns
  const patterns = [
    /(?:tournament|torneio|freeroll)[:\s]+([^.\n]{5,80})/i,
    /(?:name|nome)[:\s]+([^.\n]{5,80})/i,
    /["']([^"']{5,80}freeroll[^"']*)["']/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[1].trim();
  }
  return null;
}

export function deterministicParse(text: string): DeterministicExtraction[] {
  const results: DeterministicExtraction[] = [];
  const now = new Date();

  const room = detectRoom(text);
  const passwords = extractPasswords(text);
  const prizes = extractPrizes(text);
  const dates = extractDates(text);
  const times = extractTimes(text);
  const tournamentName = extractTournamentName(text);
  const entryType = inferEntryType(
    tournamentName,
    text,
    undefined,
    passwords.length > 0,
  );

  if (passwords.length > 0 || room || tournamentName) {
    // Calculate confidence based on available signals
    let confidence = 0.3;
    if (room) confidence += 0.2;
    if (passwords.length > 0) confidence += 0.3;
    if (tournamentName) confidence += 0.1;
    if (prizes.length > 0) confidence += 0.1;
    confidence = Math.min(confidence, 0.75);

    results.push({
      room,
      tournamentName,
      password: entryType === EntryType.Password ? passwords[0] ?? null : null,
      entryType,
      date: dates[0] ?? null,
      time: times[0] ?? null,
      timezone: null,
      prizePool: prizes[0] ?? null,
      currency: "USD",
      buyIn: 0,
      registrationUrl: null,
      confidence,
      evidence: text.slice(0, 200),
      rawFields: { passwords, prizes, dates, times },
    });
  }

  return results;
}

function validateAndConvertExtraction(ext: ValidatedExtraction, sourceUrl: string, sourceType: string): FreerollExtraction | null {
  // Validate required fields
  if (!ext.tournament_name && !ext.password) {
    return null;
  }

  if (ext.confidence < 0.3) {
    return null;
  }

  const sanitizedPassword = sanitizePassword(ext.password);
  const entryType = inferEntryType(
    ext.tournament_name,
    ext.evidence,
    ext.entry_type as EntryType | undefined,
    Boolean(sanitizedPassword),
  );
  const password =
    entryType === EntryType.Password ? sanitizedPassword : null;

  return {
    room: ext.room,
    tournamentName: ext.tournament_name,
    password,
    entryType,
    date: ext.date,
    time: ext.time,
    timezone: ext.timezone,
    prizePool: ext.prize_pool,
    currency: ext.currency?.toUpperCase() ?? null,
    buyIn: ext.buy_in,
    registrationUrl: ext.registration_url,
    sourceUrl,
    sourceType: sourceType as SourceType,
    confidence: ext.confidence,
    evidence: ext.evidence,
    rawFields: ext.raw_fields ? Object.fromEntries(Object.entries(ext.raw_fields).map(([k, v]) => [k, String(v)])) : {},
  };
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
      // Fallback to deterministic parser
      parserLogger.info({ documentId }, "LLM unavailable, using deterministic parser");
      return await extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
    }

    const content = response.choices[0]?.message?.content;
    if (!content) {
      parserLogger.warn({ documentId }, "Empty response from LLM");
      return await extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
    }

    let extractions: FreerollExtraction[] = [];
    let usedDeterministic = false;

    try {
      const repaired = repairJson(content);
      const parsed = JSON.parse(repaired ?? content);
      const rawExtractions = Array.isArray(parsed) ? parsed : parsed.extractions ?? [];
      
      // Validate each extraction with Zod
      const validatedExtractions: ValidatedExtraction[] = [];
      for (const ext of rawExtractions) {
        const result = FreerollExtractionSchema.safeParse(ext);
        if (result.success) {
          validatedExtractions.push(result.data);
        } else {
          parserLogger.debug({ error: result.error.format(), extraction: ext }, "Extraction validation failed");
        }
      }

      // Convert validated extractions
      for (const ext of validatedExtractions) {
        const converted = validateAndConvertExtraction(ext, url, sourceType);
        if (converted) extractions.push(converted);
      }

      if (extractions.length === 0 && validatedExtractions.length === 0) {
        // No valid extractions from LLM, try deterministic
        parserLogger.info({ documentId }, "LLM returned no valid extractions, trying deterministic parser");
        return await extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
      }
    } catch (parseError) {
      parserLogger.warn({ error: parseError, content: content.slice(0, 500) }, "Failed to parse LLM response, falling back to deterministic");
      return await extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
    }

    parserLogger.info({ documentId, count: extractions.length }, "Extractions received");

    const now = new Date();
    let processed = 0;
    let validPasswords = 0;

    for (const ext of extractions) {
      try {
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
        const parsedDate = parseDate(ext.date, now, ext.timezone);
        const parsedTime = parseTime(ext.time);
        const startsAt = combineDateTime(parsedDate, parsedTime, ext.timezone);
        if (!roomId || !ext.tournamentName || !startsAt) continue;
        const password = ext.password && rawText.includes(ext.password) ? ext.password : null;

        // Generate fingerprint for deduplication
        const fingerprint = generateFingerprint(
          ext.room,
          ext.tournamentName,
          startsAt
        );

        // Upsert freeroll
        const { id, isNew } = await upsertFreeroll({
          roomId,
          tournamentName: ext.tournamentName,
          password,
          entryType: ext.entryType,
          startsAt,
          timezone: ext.timezone,
          prizePool: ext.prizePool,
          currency: ext.currency,
          buyIn: ext.buyIn,
          registrationUrl: ext.registrationUrl,
          sourceDocumentId: documentId,
          confidence: ext.confidence,
          fingerprint,
        });

        parserLogger.debug({ freerollId: id, isNew, confidence: ext.confidence }, "Freeroll processed");

        // If password found, store in password history
        if (ext.entryType === EntryType.Password && password) {
          validPasswords++;
          await insertTournamentPassword({
            freerollId: id,
            password,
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
    parserLogger.error({ error, documentId }, "AI extraction failed, falling back to deterministic");
    return await extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
  }
}

async function extractWithDeterministicParser(
  documentId: string,
  sourceId: string,
  url: string,
  rawText: string,
  sourceType: string
): Promise<{ extractions: number; validPasswords: number }> {
  parserLogger.debug({ documentId, url }, "Running deterministic parser");

  const detExtractions = deterministicParse(rawText);
  let processed = 0;
  let validPasswords = 0;
  const now = new Date();

  for (const ext of detExtractions) {
    try {
      if (!ext.tournamentName && !ext.password) continue;
      if (ext.confidence < 0.3) continue;

      let roomId: string | null = null;
      if (ext.room) {
        const normalized = normalizeRoomName(ext.room);
        if (normalized) {
          const room = await getRoomByAlias(normalized);
          if (room) roomId = room.id;
          else roomId = await upsertRoom({ name: normalized, aliases: [ext.room.toLowerCase()] });
        }
      }

      const parsedDate = parseDate(ext.date, now, ext.timezone);
      const parsedTime = parseTime(ext.time);
      const startsAt = combineDateTime(parsedDate, parsedTime, ext.timezone);
      if (!roomId || !ext.tournamentName || !startsAt) continue;

      const fingerprint = generateFingerprint(
        ext.room,
        ext.tournamentName,
        startsAt
      );

      const { id, isNew } = await upsertFreeroll({
        roomId,
        tournamentName: ext.tournamentName,
        password: ext.password,
        entryType: ext.entryType,
        startsAt,
        timezone: ext.timezone,
        prizePool: ext.prizePool,
        currency: ext.currency,
        buyIn: ext.buyIn,
        registrationUrl: ext.registrationUrl,
        sourceDocumentId: documentId,
        confidence: ext.confidence,
        fingerprint,
      });

      parserLogger.debug({ freerollId: id, isNew, confidence: ext.confidence }, "Deterministic freeroll processed");

      if (ext.entryType === EntryType.Password && ext.password?.trim()) {
        validPasswords++;
        await insertTournamentPassword({
          freerollId: id,
          password: ext.password.trim(),
          sourceId,
          confidence: ext.confidence,
        });
      }

      processed++;
      await addDeduplicateJob({ freerollId: id });

    } catch (extError) {
      parserLogger.error({ error: extError, extraction: ext }, "Failed to process deterministic extraction");
    }
  }

  return { extractions: processed, validPasswords };
}
