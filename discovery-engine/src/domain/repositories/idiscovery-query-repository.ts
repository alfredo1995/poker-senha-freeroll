import { DiscoveryQuery } from "../entities";

export interface IDiscoveryQueryRepository {
  upsert(query: {
    query: string;
    language: string;
    category: string;
    room?: string | null;
    nextRunAt?: Date;
  }): Promise<string>;

  getActive(limit?: number): Promise<DiscoveryQuery[]>;

  updateRun(
    queryId: string,
    success: boolean,
  ): Promise<void>;
}
