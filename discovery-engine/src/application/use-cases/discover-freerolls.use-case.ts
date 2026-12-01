import {
  IDiscoveryQueryRepository,
  ISearchProvider,
  ISourceRepository,
} from "../../domain";
import { DiscoverFreerollsInput, DiscoverFreerollsOutput } from "../dto/discover-freerolls.dto";

export class DiscoverFreerollsUseCase {
  constructor(
    private readonly searchProvider: ISearchProvider,
    private readonly discoveryQueryRepository: IDiscoveryQueryRepository,
    private readonly sourceRepository: ISourceRepository,
  ) {}

  async execute(input: DiscoverFreerollsInput = {}): Promise<DiscoverFreerollsOutput> {
    const maxQueries = input.maxQueries ?? 20;
    const queries = await this.discoveryQueryRepository.getActive(maxQueries);

    let totalResults = 0;
    let totalNewSources = 0;

    for (const query of queries) {
      const results = await this.searchProvider.search(query.query, 20);
      totalResults += results.length;

      for (const result of results) {
        await this.sourceRepository.upsert({
          url: result.url,
          domain: this.extractDomain(result.url),
          sourceType: "web",
          discoveryOrigin: `search:${query.query}`,
          relevanceScore: 10,
        });
        totalNewSources++;
      }

      await this.discoveryQueryRepository.updateRun(query.id, true);
    }

    return { totalResults, totalNewSources };
  }

  private extractDomain(url: string): string {
    try {
      return new URL(url).hostname.replace("www.", "");
    } catch {
      return "";
    }
  }
}
