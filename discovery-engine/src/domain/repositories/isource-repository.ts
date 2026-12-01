import { Source } from "../entities";

export interface ISourceRepository {
  upsert(source: {
    url: string;
    domain: string;
    sourceType: string;
    discoveryOrigin: string;
    relevanceScore?: number;
    checkIntervalMinutes?: number;
    metadata?: Record<string, unknown>;
  }): Promise<string>;

  getForMonitoring(limit?: number): Promise<Source[]>;

  updateCheck(
    sourceId: string,
    success: boolean,
    relevanceDelta?: number,
  ): Promise<void>;
}
