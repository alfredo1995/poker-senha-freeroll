import OpenAI from "openai";
import { config } from "../../../shared/config";
import { logger } from "../../../shared/logger";
import { IParser, FreerollExtraction } from "../../../domain";
import { Fingerprint } from "../../../domain/value-objects/fingerprint";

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

      const response = await this.openai.chat.completions.create({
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
      });

      const content = response.choices[0]?.message?.content;
      if (!content) {
        parserLogger.warn({ documentId }, "Empty response from LLM");
        return;
      }

      let extractions: FreerollExtraction[];
      try {
        const parsed = JSON.parse(content);
        extractions = Array.isArray(parsed) ? parsed : parsed.extractions ?? [];
      } catch (parseError) {
        parserLogger.error(
          { error: parseError, content: content.slice(0, 500) },
          "Failed to parse LLM response",
        );
        return;
      }

      parserLogger.info({ documentId, count: extractions.length }, "Extractions received");

      const now = new Date();

      for (const ext of extractions) {
        try {
          if (!ext.tournamentName && !ext.password) continue;
          if (ext.confidence < 0.3) continue;

          const parsedDate = this.parseDate(ext.date, now);
          const parsedTime = this.parseTime(ext.time);
          const startsAt = this.combineDateTime(parsedDate, parsedTime, ext.timezone);

          const fingerprint = Fingerprint.generate({
            room: ext.room,
            tournamentName: ext.tournamentName,
            date: startsAt,
            prizePool: ext.prizePool,
          });

          parserLogger.debug(
            { freerollFingerprint: fingerprint.toString(), confidence: ext.confidence },
            "Freeroll processed",
          );
        } catch (extError) {
          parserLogger.error(
            { error: extError, extraction: ext },
            "Failed to process extraction",
          );
        }
      }
    } catch (error) {
      parserLogger.error({ error, documentId }, "AI extraction failed");
      throw error;
    }
  }

  deterministicParse(text: string): FreerollExtraction[] {
    const results: FreerollExtraction[] = [];

    const roomPattern = /\b(GGPoker|ACR|PokerStars|PartyPoker|WPT|CoinPoker|888poker|RedStar|PPPoker|Suprema|7K Poker|ChampionPoker|KKPoker|PokerKing|Ignition|YaPoker|BetOnline|TigerGaming)\b/gi;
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
        sourceType: "web",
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

  private parseDate(dateStr: string | null, fallbackDate: Date): Date | null {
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

  private parseTime(timeStr: string | null): { hours: number; minutes: number } | null {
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

  private combineDateTime(date: Date | null, time: { hours: number; minutes: number } | null, timezone: string | null): Date | null {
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
}