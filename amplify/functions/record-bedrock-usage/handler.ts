import { incrementDailyAiUsage } from '../../utils/daily-ai-usage';

const BEDROCK_TOKENS_PER_CREDIT = 1000;

interface RecordBedrockUsageEvent {
  arguments?: {
    estimatedTokens?: unknown;
  };
  identity?: {
    sub?: unknown;
  };
}

export const handler = async (
  event: RecordBedrockUsageEvent
): Promise<boolean> => {
  const userId = typeof event.identity?.sub === 'string'
    ? event.identity.sub
    : '';
  const estimatedTokens = event.arguments?.estimatedTokens;

  if (
    !userId ||
    typeof estimatedTokens !== 'number' ||
    !Number.isInteger(estimatedTokens) ||
    estimatedTokens < 1 ||
    estimatedTokens > 100_000
  ) {
    throw new Error('Invalid estimated Bedrock usage report.');
  }

  await incrementDailyAiUsage(userId, estimatedTokens / BEDROCK_TOKENS_PER_CREDIT);
  return true;
};
