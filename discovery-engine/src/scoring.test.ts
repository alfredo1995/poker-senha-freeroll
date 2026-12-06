import { describe, expect, it } from "vitest";
import {
  computeSourceCheckState,
  scoreDiscoveredSourceLink,
} from "./scoring.js";

describe("discovered source scoring", () => {
  it("accepts public tournament signals and rejects irrelevant or local targets", () => {
    expect(scoreDiscoveredSourceLink("https://poker.example/freerolls", null)).toBeGreaterThan(30);
    expect(scoreDiscoveredSourceLink("https://example.com/about", null)).toBe(0);
    expect(scoreDiscoveredSourceLink("http://127.0.0.1/freeroll", "freeroll")).toBe(0);
    expect(scoreDiscoveredSourceLink("javascript:alert(1)", "freeroll")).toBe(0);
  });
});

describe("source retry scheduling", () => {
  const now = new Date("2026-12-06T12:00:00.000Z");

  it("backs off repeated failures and makes failed sources eligible for later recovery", () => {
    const failed = computeSourceCheckState(9, 720, false, now);
    expect(failed).toMatchObject({
      failureCount: 10,
      intervalMinutes: 1440,
      status: "failed",
    });

    const recovered = computeSourceCheckState(
      failed.failureCount,
      failed.intervalMinutes,
      true,
      now,
    );
    expect(recovered).toMatchObject({
      failureCount: 0,
      intervalMinutes: 1296,
      status: "active",
    });
  });
});
