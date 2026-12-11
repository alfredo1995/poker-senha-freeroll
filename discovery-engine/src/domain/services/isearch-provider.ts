export interface SearchResult {
  url: string;
  title: string;
  description: string;
  hubResult?: { searchId: string; url: string };
}

export interface ISearchProvider {
  search(query: string, count?: number): Promise<SearchResult[]>;
}
