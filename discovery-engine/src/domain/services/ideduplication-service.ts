export interface IDeduplicationService {
  check(freerollId: string): Promise<void>;
}
