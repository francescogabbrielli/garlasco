import { Injectable, inject } from '@angular/core';
import { CHAT_CLIENT } from './chat-client';

const charactersPerEstimatedToken = 4;

@Injectable({ providedIn: 'root' })
export class BotChatService {
  
  private readonly client = inject(CHAT_CLIENT);

  estimateOutputTokens(text: string): number {
    const characterCount = Array.from(text.trim()).length;
    return characterCount === 0
      ? 0
      : Math.ceil(characterCount / charactersPerEstimatedToken);
  }

  async recordEstimatedOutputTokens(text: string): Promise<number> {
    const estimatedTokens = this.estimateOutputTokens(text);
    if (estimatedTokens === 0) return 0;

    const { data, errors } =
      await this.client.mutations.addEstimatedBedrockOutputTokens({
        estimatedTokens
      });

    if (errors?.length) {
      throw new Error(errors.map(error => error.message).join('\n'));
    }
    if (data !== true) {
      throw new Error('Estimated Bedrock usage was not recorded.');
    }

    return estimatedTokens;
  }
}
