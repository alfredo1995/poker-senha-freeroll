export interface SearchResult {
  url: string;
  title: string;
  description: string;
}

export interface ISearchProvider {
  search(query: string, count?: number): Promise<SearchResult[]>;
}
