import { SourceDocument } from "../entities";

export interface ISourceDocumentRepository {
  upsert(doc: {
    sourceId: string;
    canonicalUrl: string;
    title: string | null;
    contentHash: string;
    rawText: string;
    publishedAt: Date | null;
    metadata?: Record<string, unknown>;
  }): Promise<{ id: string; isNew: boolean }>;
}

export interface ISourceLinkRepository {
  insert(link: {
    sourceDocumentId: string;
    discoveredUrl: string;
    classification: string | null;
  }): Promise<void>;

  getUnprocessed(limit?: number): Promise<Array<{
    id: string;
    sourceDocumentId: string;
    discoveredUrl: string;
    classification: string | null;
  }>>;

  markProcessed(linkId: string): Promise<void>;
}
