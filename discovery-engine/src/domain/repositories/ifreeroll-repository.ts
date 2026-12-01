import { Freeroll, TournamentPassword } from "../entities";

export interface IFreerollRepository {
  upsert(freeroll: {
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
    fingerprint: string;
  }): Promise<{ id: string; isNew: boolean }>;

  findByFingerprint(fingerprint: string): Promise<{
    id: string;
    password: string | null;
    confidence: number;
  } | null>;

  updateStatus(id: string, status: string): Promise<void>;

  getForPublishing(limit?: number): Promise<Freeroll[]>;
}

export interface ITournamentPasswordRepository {
  insert(password: {
    freerollId: string;
    password: string;
    sourceId: string;
    confidence: number;
  }): Promise<void>;
}
