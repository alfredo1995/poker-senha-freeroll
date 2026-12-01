export interface FreerollExtraction {
  room: string | null;
  tournamentName: string | null;
  password: string | null;
  date: string | null;
  time: string | null;
  timezone: string | null;
  prizePool: number | null;
  currency: string | null;
  buyIn: number | null;
  registrationUrl: string | null;
  sourceUrl: string;
  sourceType: string;
  confidence: number;
  evidence: string;
  rawFields: Record<string, string>;
}
