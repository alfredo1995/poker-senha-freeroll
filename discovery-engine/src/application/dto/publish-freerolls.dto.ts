export interface PublishFreerollsInput {
  limit?: number;
}

export interface PublishFreerollsOutput {
  published: number;
  failed: number;
  skipped: number;
}
