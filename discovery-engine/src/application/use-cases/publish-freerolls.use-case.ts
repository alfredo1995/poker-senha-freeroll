import { IPublisher } from "../../domain";
import { PublishFreerollsInput, PublishFreerollsOutput } from "../dto/publish-freerolls.dto";

export class PublishFreerollsUseCase {
  constructor(private readonly publisher: IPublisher) {}

  async execute(input: PublishFreerollsInput = {}): Promise<PublishFreerollsOutput> {
    await this.publisher.publish(input.limit);
    return { published: 0, failed: 0, skipped: 0 };
  }
}
