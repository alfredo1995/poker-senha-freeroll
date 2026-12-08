import { describe, expect, it } from "vitest";
import {
  deterministicParse,
  sanitizePassword,
  repairJson,
} from "./index.js";

describe("deterministic parser fixtures", () => {
  it("extracts password freeroll with room and password", () => {
    const text = "GGPoker Daily Freeroll - Password: POKER2026 - Today at 20:00 BRT";
    const results = deterministicParse(text);
    expect(results.length).toBeGreaterThan(0);
    const r = results[0];
    expect(r.room).toBe("GGPoker");
    expect(r.password).toBe("POKER2026");
    expect(r.entryType).toBe("password");
    expect(r.confidence).toBeGreaterThan(0.5);
  });

  it("extracts open entry freeroll", () => {
    const text = "PokerStars Open Freeroll - no code needed - tomorrow 15:00";
    const results = deterministicParse(text);
    expect(results.length).toBeGreaterThan(0);
    const r = results[0];
    expect(r.room).toBe("PokerStars");
    expect(r.password).toBeNull();
    expect(r.entryType).toBe("none");
  });

  it("returns empty array for non-poker text", () => {
    const results = deterministicParse("Weather forecast for tomorrow is sunny");
    expect(results.length).toBe(0);
  });

  it("handles multiple poker rooms in text", () => {
    const text = "ACR Poker Freeroll Pass: ABC123 and GGPoker Password: XYZ789 today";
    const results = deterministicParse(text);
    // Should find at least one extraction
    expect(results.length).toBeGreaterThanOrEqual(1);
  });
});

describe("sanitizePassword fixtures", () => {
  it("accepts valid alphanumeric password", () => {
    expect(sanitizePassword("POKER2026")).toBe("POKER2026");
  });

  it("rejects too short password", () => {
    expect(sanitizePassword("abc")).toBeNull();
  });

  it("rejects too long password", () => {
    expect(sanitizePassword("A".repeat(21))).toBeNull();
  });

  it("rejects non-alphanumeric", () => {
    expect(sanitizePassword("pass-word")).toBeNull();
  });

  it("rejects reserved words", () => {
    expect(sanitizePassword("none")).toBeNull();
    expect(sanitizePassword("open")).toBeNull();
    expect(sanitizePassword("ticket")).toBeNull();
    expect(sanitizePassword("invite")).toBeNull();
    expect(sanitizePassword("pending")).toBeNull();
    expect(sanitizePassword("unknown")).toBeNull();
  });

  it("rejects non-string input", () => {
    expect(sanitizePassword(null)).toBeNull();
    expect(sanitizePassword(123)).toBeNull();
  });
});

describe("repairJson fixtures", () => {
  it("parses valid JSON unchanged", () => {
    const result = repairJson('{"extractions":[]}');
    expect(result).toBe('{"extractions":[]}');
  });

  it("strips markdown code fences", () => {
    const result = repairJson("```json\n{\"extractions\":[]}\n```");
    expect(result).toBe('{"extractions":[]}');
  });

  it("fixes trailing commas", () => {
    const result = repairJson('{"extractions":[{"a":1,}]}');
    expect(result).not.toBeNull();
    const parsed = JSON.parse(result!);
    expect(parsed.extractions[0].a).toBe(1);
  });

  it("closes dangling braces", () => {
    const result = repairJson('{"extractions":[{"a":1');
    expect(result).not.toBeNull();
  });

  it("returns null for unrepairable", () => {
    expect(repairJson("not json at all")).toBeNull();
  });
});
