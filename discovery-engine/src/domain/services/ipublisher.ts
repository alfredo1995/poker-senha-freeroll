import { Freeroll } from "../entities";

export interface IPublisher {
  publish(limit?: number): Promise<void>;

  expireOlderThan(olderThanHours?: number): Promise<number>;
}

export interface PublicationLog {
  freerollId: string;
  destination: string;
  result: "success" | "failed" | "skipped";
  error: string | null;
}
