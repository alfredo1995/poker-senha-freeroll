import { createHash } from "node:crypto";
import OpenAI from "openai";
import { config } from "../../shared/config";
import { logger } from "../../shared/logger";
import { IParser } from "../../domain";
import { normalizeRoomName } from "../../shared/poker-rooms";
import { EntryType, FreerollExtraction, SourceType } from "../../shared/types";
import { inferEntryType } from "../../shared/entry-type";
import {
  upsertFreeroll,
  insertTournamentPassword,
  getRoomByAlias,
  upsertRoom,
} from "../../db/supabase";

const parserLogger = logger.child({ component: "openai-parser" });

const EXTRACTION_PROMPT = `You are an expert at extracting poker freeroll information from unstructured text.
Analyze the provided text and extract any freeroll tournament information.

Return a JSON object with this exact schema:
{
  "extractions": [
    {
      "room": "string|null",
      "tournament_name": "string|null",
      "password": "string|null",
      "date": "string|null",
      "time": "string|null",
      "timezone": "string|null",
      "prize_pool": "number|null",
      "currency": "string|null",
      "buy_in": "number|null",
      "registration_url": "string|null",
      "confidence": "number",
      "evidence": "string"
    }
  ]
}

Rules:
1. Only extract information explicitly present in the text. Do not hallucinate.
2. If multiple tournaments in text, return array with multiple objects.
3. Password must be explicitly stated - do not guess codes.
4. Recognize poker room names and aliases.
5. Parse relative dates like "today", "tomorrow", "tonight" based on current date.
6. Prize pool: extract numbers with $ or currency symbols.
7. Freerolls have buy_in = 0 or null.
8. Confidence: 0.9+ for clear extractions, 0.5-0.8 for partial, <0.5 for uncertain.
9. Evidence: quote the exact relevant text segment (max 200 chars).

Current date: {{CURRENT_DATE}}
Current time: {{CURRENT_TIME}} ({{TIMEZONE}})

Text to analyze:
{{TEXT}}`;

const LLM_MAX_ATTEMPTS = 3;
const LLM_BASE_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizePassword(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 20) return null;
  if (!/^[A-Za-z0-9]+$/.test(trimmed)) return null;
  if (/^(none|nopass(?:word)?|no|open|ticket|invite|pending|unknown)$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function repairJson(raw: string): string | null {
  let text = raw.trim();
  text = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    JSON.parse(text);
    return text;
  } catch {}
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

function generateFingerprint(room: string | null, name: string | null, date: Date | null, prizePool: number | null): string {
  const parts = [
    (room ?? "unknown").toLowerCase(),
    (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""),
    date ? date.toISOString().split("T")[0] : "nodate",
    prizePool?.toString() ?? "noprize",
  ];
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

function parseDate(dateStr: string | null, fallbackDate: Date): Date | null {
  if (!dateStr) return null;
  try {
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) return parsed;
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
    }
    const match2 = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match2) {
      return new Date(parseInt(match2[3], 10), parseInt(match2[2], 10) - 1, parseInt(match2[1], 10));
    }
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
  if (timezone) {
    const tzOffsets: Record<string, number> = { UTC: 0, GMT: 0, EST: -5, EDT: -4, PST: -8, PDT: -7, CET: 1, CEST: 2, BRT: -3, BRST: -2, MSK: 3 };
    const offset = tzOffsets[timezone.toUpperCase()];
    if (offset !== undefined) {
      result.setHours(result.getHours() - offset);
    }
  }
  return result;
}

export class OpenAIParser implements IParser {
  private readonly openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({
      apiKey: config.llm.apiKey,
      baseURL: config.llm.baseUrl,
    });
  }

  async extract(
    documentId: string,
    sourceId: string,
    url: string,
    rawText: string,
    sourceType: string,
  ): Promise<void> {
    parserLogger.debug({ documentId, url }, "Starting AI extraction");

    try {
      const prompt = this.buildPrompt(rawText);

      let content: string | null = null;
      let llmError: unknown = null;
      let useResponseFormat = true;

      for (let attempt = 1; attempt <= LLM_MAX_ATTEMPTS; attempt++) {
        try {
          const createParams: Record<string, unknown> = {
            model: config.llm.model,
            temperature: config.llm.temperature,
            max_tokens: config.llm.maxTokens,
            messages: [
              {
                role: "system",
                content: "You are a precise data extraction assistant. Return only valid JSON.",
              },
              { role: "user", content: prompt },
            ],
            response_format: { type: "json_object" },
          };
          if (!useResponseFormat) delete createParams.response_format;
          const response = await this.openai.chat.completions.create(createParams as never);
          content = response.choices[0]?.message?.content ?? null;
          break;
        } catch (error) {
          llmError = error;
          const status = (error as { status?: number })?.status;
          if (status === 400 && useResponseFormat) {
            parserLogger.warn({ documentId, attempt }, "response_format unsupported, retrying without it");
            useResponseFormat = false;
            continue;
          }
          const retryable = status === 429 || (typeof status === "number" && status >= 500);
          if (!retryable || attempt === LLM_MAX_ATTEMPTS) {
            parserLogger.error({ documentId, attempt, status, error }, "LLM request failed");
            break;
          }
          const delay = LLM_BASE_DELAY_MS * Math.pow(2, attempt - 1);
          parserLogger.warn({ documentId, attempt, status, delay }, "LLM rate limited; backing off");
          await sleep(delay);
        }
      }

      if (!content) {
        parserLogger.info({ documentId }, "LLM unavailable, using deterministic parser");
        await this.extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
        return;
      }

      let extractions: FreerollExtraction[] = [];
      let usedDeterministic = false;

      try {
        const repaired = repairJson(content);
        const parsed = JSON.parse(repaired ?? content);
        const rawExtractions = Array.isArray(parsed) ? parsed : parsed.extractions ?? [];

        for (const ext of rawExtractions) {
          try {
            if (!ext.tournament_name && !ext.password) continue;
            if (typeof ext.confidence !== "number" || ext.confidence < 0.3) continue;

            const sanitizedPassword = sanitizePassword(ext.password);
            const entryType = inferEntryType(
              ext.tournament_name,
              ext.evidence ?? "",
              ext.entry_type as EntryType | undefined,
              Boolean(sanitizedPassword),
            );
            const password = entryType === EntryType.Password ? sanitizedPassword : null;

            const parsedDate = parseDate(ext.date, new Date());
            const parsedTime = parseTime(ext.time);
            const startsAt = combineDateTime(parsedDate, parsedTime, ext.timezone);

            const fingerprint = generateFingerprint(
              ext.room,
              ext.tournament_name,
              startsAt,
              ext.prize_pool,
            );

            let roomId: string | null = null;
            if (ext.room) {
              const normalized = normalizeRoomName(ext.room);
              if (normalized) {
                const room = await getRoomByAlias(normalized);
                if (room) {
                  roomId = room.id;
                } else {
                  roomId = await upsertRoom({ name: normalized, aliases: [ext.room.toLowerCase()] });
                }
              }
            }

            const { id } = await upsertFreeroll({
              roomId,
              tournamentName: ext.tournament_name,
              password,
              entryType,
              startsAt,
              timezone: ext.timezone,
              prizePool: ext.prize_pool,
              currency: ext.currency ?? "USD",
              buyIn: ext.buy_in ?? 0,
              registrationUrl: ext.registration_url,
              sourceDocumentId: documentId,
              confidence: ext.confidence,
              fingerprint,
            });

            if (entryType === EntryType.Password && password?.trim()) {
              await insertTournamentPassword({
                freerollId: id,
                password: password.trim(),
                sourceId,
                confidence: ext.confidence,
              });
            }

            extractions.push({
              room: ext.room,
              tournamentName: ext.tournament_name,
              password,
              entryType,
              date: ext.date,
              time: ext.time,
              timezone: ext.timezone,
              prizePool: ext.prize_pool,
              currency: ext.currency ?? "USD",
              buyIn: ext.buy_in ?? 0,
              registrationUrl: ext.registration_url,
              sourceUrl: url,
              sourceType: sourceType as SourceType,
              confidence: ext.confidence,
              evidence: ext.evidence ?? "",
              rawFields: {},
            });

            parserLogger.debug({ freerollId: id, confidence: ext.confidence }, "Freeroll processed");
          } catch (extError) {
            parserLogger.error({ error: extError, extraction: ext }, "Failed to process extraction");
          }
        }

        if (extractions.length === 0 && rawExtractions.length > 0) {
          parserLogger.info({ documentId }, "LLM returned no valid extractions, trying deterministic parser");
          usedDeterministic = true;
        }
      } catch (parseError) {
        parserLogger.warn({ error: parseError, content: content.slice(0, 500) }, "Failed to parse LLM response, falling back to deterministic");
        usedDeterministic = true;
      }

      if (usedDeterministic || extractions.length === 0) {
        await this.extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
        return;
      }

      parserLogger.info({ documentId, count: extractions.length }, "Extractions received and persisted");
    } catch (error) {
      parserLogger.error({ error, documentId }, "AI extraction failed, falling back to deterministic");
      await this.extractWithDeterministicParser(documentId, sourceId, url, rawText, sourceType);
    }
  }

  async extractWithDeterministicParser(
    documentId: string,
    sourceId: string,
    url: string,
    rawText: string,
    sourceType: string,
  ): Promise<void> {
    parserLogger.debug({ documentId, url }, "Running deterministic parser");

    const detExtractions = this.deterministicParse(rawText);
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

        const parsedDate = parseDate(ext.date, now);
        const parsedTime = parseTime(ext.time);
        const startsAt = combineDateTime(parsedDate, parsedTime, ext.timezone);

        const fingerprint = generateFingerprint(ext.room, ext.tournamentName, startsAt, ext.prizePool);

        const { id } = await upsertFreeroll({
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

        if (ext.entryType === EntryType.Password && ext.password?.trim()) {
          await insertTournamentPassword({
            freerollId: id,
            password: ext.password.trim(),
            sourceId,
            confidence: ext.confidence,
          });
        }

        parserLogger.debug({ freerollId: id, confidence: ext.confidence }, "Deterministic freeroll processed");
      } catch (extError) {
        parserLogger.error({ error: extError, extraction: ext }, "Failed to process deterministic extraction");
      }
    }
  }

  deterministicParse(text: string): FreerollExtraction[] {
    const results: FreerollExtraction[] = [];

    const roomPattern = /\b(GGPoker|ACR|PokerStars|PartyPoker|WPT|CoinPoker|888poker|RedStar|PPPoker|Suprema|7K Poker|ChampionPoker|KKPoker|PokerKing|Ignition|YaPoker|BetOnline|TigerGaming|JackPoker)\b/gi;
    const prizePattern = /\$?(\d+(?:,\d{3})*(?:\.\d{2})?)\s*(?:USD|EUR|BRL|\$)/gi;
    const datePattern = /\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|today|tomorrow|tonight)\b/gi;
    const timePattern = /\b(\d{1,2}:\d{2})\b/g;

    const passwords = [...text.matchAll(/password[:\\s]+([A-Za-z0-9]{4,20})/gi)].map(
      (m) => m[1],
    );
    const rooms = [...text.matchAll(roomPattern)].map((m) => m[1]);
    const prizes = [...text.matchAll(prizePattern)].map((m) =>
      parseFloat(m[1].replace(/,/g, "")),
    );
    const dates = [...text.matchAll(datePattern)].map((m) => m[1]);
    const times = [...text.matchAll(timePattern)].map((m) => m[1]);

    if (passwords.length > 0 || rooms.length > 0) {
      const entryType = inferEntryType(null, text, undefined, passwords.length > 0);
      results.push({
        room: rooms[0] ?? null,
        tournamentName: null,
        password: passwords[0] ?? null,
        entryType,
        date: dates[0] ?? null,
        time: times[0] ?? null,
        timezone: null,
        prizePool: prizes[0] ?? null,
        currency: "USD",
        buyIn: 0,
        registrationUrl: null,
        sourceUrl: "",
        sourceType: SourceType.Web,
        confidence:
          passwords.length > 0 && rooms.length > 0 ? 0.7 : 0.4,
        evidence: text.slice(0, 200),
        rawFields: {},
      });
    }

    return results;
  }

  private buildPrompt(text: string): string {
    const now = new Date();
    return EXTRACTION_PROMPT
      .replace("{{CURRENT_DATE}}", now.toISOString().split("T")[0])
      .replace("{{CURRENT_TIME}}", now.toTimeString().split(" ")[0].slice(0, 5))
      .replace("{{TIMEZONE}}", config.timezone)
      .replace("{{TEXT}}", text.slice(0, 8000));
  }
}
