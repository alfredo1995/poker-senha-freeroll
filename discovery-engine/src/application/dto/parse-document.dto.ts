export interface ParseDocumentInput {
  documentId: string;
  sourceId: string;
  url: string;
  rawText: string;
  sourceType: string;
}

export interface ParseDocumentOutput {
  documentId: string;
  extractionsCount: number;
}
