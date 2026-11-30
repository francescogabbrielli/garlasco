import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_CLIENT } from './chat-client';
import { BotChatService } from './bot-chat.service';

describe('BotChatService', () => {
  let service: BotChatService;
  let addEstimatedBedrockOutputTokens: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    addEstimatedBedrockOutputTokens = vi.fn().mockResolvedValue({
      data: true,
      errors: undefined
    });

    TestBed.configureTestingModule({
      providers: [{
        provide: CHAT_CLIENT,
        useValue: {
          mutations: { addEstimatedBedrockOutputTokens }
        }
      }]
    });

    service = TestBed.inject(BotChatService);
  });

  it('estimates output tokens from the completed text', () => {
    expect(service.estimateOutputTokens('Hello!')).toBe(2);
  });

  it('sends the estimate to the backend', async () => {
    await expect(service.recordEstimatedOutputTokens('Risposta')).resolves.toBe(2);
    expect(addEstimatedBedrockOutputTokens).toHaveBeenCalledWith({
      estimatedTokens: 2
    });
  });

  it('does not report empty output', async () => {
    await expect(service.recordEstimatedOutputTokens('  \n')).resolves.toBe(0);
    expect(addEstimatedBedrockOutputTokens).not.toHaveBeenCalled();
  });
});
