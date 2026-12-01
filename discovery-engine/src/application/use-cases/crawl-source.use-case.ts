import {
  ICrawler,
  ISourceDocumentRepository,
  ISourceLinkRepository,
  ISourceRepository,
} from "../../domain";
import { CrawlSourceInput, CrawlSourceOutput } from "../dto/crawl-source.dto";

export class CrawlSourceUseCase {
  constructor(
    private readonly crawler: ICrawler,
    private readonly sourceRepository: ISourceRepository,
    private readonly sourceDocumentRepository: ISourceDocumentRepository,
    private readonly sourceLinkRepository: ISourceLinkRepository,
  ) {}

  async execute(input: CrawlSourceInput): Promise<CrawlSourceOutput> {
    await this.crawler.crawl(
      input.sourceId,
      input.url,
      input.sourceType,
    );

    return {
      sourceId: input.sourceId,
      newDocuments: 0,
      totalResults: 0,
    };
  }
}
