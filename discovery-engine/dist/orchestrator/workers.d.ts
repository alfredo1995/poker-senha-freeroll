import { Worker } from "bullmq";
export declare const discoveryWorker: Worker<any, any, string>;
export declare const crawlWorker: Worker<any, any, string>;
export declare const parseWorker: Worker<any, any, string>;
export declare const deduplicateWorker: Worker<any, any, string>;
export declare const publishWorker: Worker<any, any, string>;
export declare const expireWorker: Worker<any, any, string>;
export declare const sourceExpansionWorker: Worker<any, any, string>;
export declare const recheckWorker: Worker<any, any, string>;
export declare function closeWorkers(): Promise<void>;
//# sourceMappingURL=workers.d.ts.map