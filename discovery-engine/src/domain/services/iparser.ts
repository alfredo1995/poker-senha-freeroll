import { FreerollExtraction } from "../entities";

export interface IParser {
  extract(
    documentId: string,
    sourceId: string,
    url: string,
    rawText: string,
    sourceType: string,
  ): Promise<void>;

  deterministicParse(text: string): FreerollExtraction[];
}
