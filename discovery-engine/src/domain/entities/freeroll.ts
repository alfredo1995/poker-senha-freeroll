export enum FreerollStatus {
  Upcoming = "upcoming",
  Live = "live",
  Completed = "completed",
  Expired = "expired",
  Cancelled = "cancelled",
}

export interface Freeroll {
  id: string;
  roomId: string | null;
  tournamentName: string | null;
  password: string | null;
  startsAt: Date | null;
  timezone: string | null;
  prizePool: number | null;
  currency: string | null;
  buyIn: number | null;
  registrationUrl: string | null;
  sourceDocumentId: string;
  confidence: number;
  status: FreerollStatus;
  fingerprint: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TournamentPassword {
  id: string;
  freerollId: string;
  password: string;
  sourceId: string;
  observedAt: Date;
  confidence: number;
  isCurrent: boolean;
}
