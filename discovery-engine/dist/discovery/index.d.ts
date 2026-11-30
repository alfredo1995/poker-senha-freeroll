import { DiscoveryQueryCategory } from "../shared/types.js";
export declare function generateDiscoveryQueries(): Array<{
    query: string;
    language: string;
    category: DiscoveryQueryCategory;
    room?: string;
}>;
export declare function initializeDiscoveryQueries(): Promise<void>;
export declare function runDiscoveryCycle(): Promise<void>;
export declare function runSourceExpansion(): Promise<void>;
//# sourceMappingURL=index.d.ts.map