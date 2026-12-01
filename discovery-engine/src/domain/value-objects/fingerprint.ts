import { createHash } from "node:crypto";

export class Fingerprint {
  private readonly value: string;

  private constructor(value: string) {
    this.value = value;
  }

  static generate(params: {
    room: string | null;
    tournamentName: string | null;
    date: Date | null;
    prizePool: number | null;
  }): Fingerprint {
    const parts = [
      (params.room ?? "unknown").toLowerCase(),
      (params.tournamentName ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""),
      params.date ? params.date.toISOString().split("T")[0] : "nodate",
      params.prizePool?.toString() ?? "noprize",
    ];
    const hash = createHash("sha256")
      .update(parts.join("|"))
      .digest("hex")
      .slice(0, 24);
    return new Fingerprint(hash);
  }

  toString(): string {
    return this.value;
  }

  equals(other: Fingerprint): boolean {
    return this.value === other.value;
  }
}
