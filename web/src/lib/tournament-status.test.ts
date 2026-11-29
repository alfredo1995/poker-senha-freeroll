import { describe, expect, it } from "vitest";
import {
  getPasswordAvailabilityInfo,
  getTournamentStatus,
  isTournamentActiveOrUpcoming,
} from "./tournament-status";

describe("tournament-status", () => {
  it("marks tournaments started within 60 minutes as late_registration", () => {
    const now = new Date("2026-11-29T20:25:00.000Z");
    const started25mAgo = "2026-11-29T20:00:00.000Z";

    expect(isTournamentActiveOrUpcoming(started25mAgo, now)).toBe(true);
    expect(getTournamentStatus(started25mAgo, now)).toEqual({
      status: "late_registration",
      label: "Registro tardio",
      detail: "~35 min restantes",
      remainingMinutes: 35,
    });
  });

  it("excludes tournaments started more than 60 minutes ago", () => {
    const now = new Date("2026-11-29T21:05:00.000Z");
    const started65mAgo = "2026-11-29T20:00:00.000Z";

    expect(isTournamentActiveOrUpcoming(started65mAgo, now)).toBe(false);
  });

  it("marks tournaments starting within 30 minutes as starting_soon", () => {
    const now = new Date("2026-11-29T19:45:00.000Z");
    const startsIn15m = "2026-11-29T20:00:00.000Z";

    expect(getTournamentStatus(startsIn15m, now)).toEqual({
      status: "starting_soon",
      label: "Começa em 15 min",
    });
  });

  it("informs expected release window when password is unknown or pending ahead of start", () => {
    const now = new Date("2026-11-29T15:00:00.000Z"); // 12:00 BRT
    const startAt = "2026-11-29T23:00:00.000Z"; // 20:00 BRT

    const info = getPasswordAvailabilityInfo(
      { startAt, passwordStatus: "unknown" },
      now,
    );

    expect(info.primary).toBe("Prevista às 19:00–19:30 BRT");
    expect(info.detail).toContain("30 a 60 min antes");
  });

  it("informs imminent release when within the 60-minute pre-start window", () => {
    const now = new Date("2026-11-29T22:20:00.000Z"); // 19:20 BRT
    const startAt = "2026-11-29T23:00:00.000Z"; // 20:00 BRT

    const info = getPasswordAvailabilityInfo(
      { startAt, passwordStatus: "pending" },
      now,
    );

    expect(info.primary).toBe("Disponível em breve (até 20:00 BRT)");
  });

  it("informs late registration window when tournament started without a published password", () => {
    const now = new Date("2026-11-29T23:15:00.000Z"); // 20:15 BRT
    const startAt = "2026-11-29T23:00:00.000Z"; // 20:00 BRT

    const info = getPasswordAvailabilityInfo(
      { startAt, passwordStatus: "unknown" },
      now,
    );

    expect(info.primary).toBe("Aguardando divulgação");
    expect(info.detail).toBe("Registro tardio aberto até ~21:00 BRT");
  });
});
