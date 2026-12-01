import { IParser } from "../../domain";
import { ParseDocumentInput, ParseDocumentOutput } from "../dto/parse-document.dto";

export class ParseDocumentUseCase {
  constructor(private readonly parser: IParser) {}

  async execute(input: ParseDocumentInput): Promise<ParseDocumentOutput> {
    await this.parser.extract(
      input.documentId,
      input.sourceId,
      input.url,
      input.rawText,
      input.sourceType,
    );

    return {
      documentId: input.documentId,
      extractionsCount: 0,
    };
  }
}
