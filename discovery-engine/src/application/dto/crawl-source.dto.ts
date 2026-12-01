export interface CrawlSourceInput {
  sourceId: string;
  url: string;
  sourceType: string;
}

export interface CrawlSourceOutput {
  sourceId: string;
  newDocuments: number;
  totalResults: number;
}
