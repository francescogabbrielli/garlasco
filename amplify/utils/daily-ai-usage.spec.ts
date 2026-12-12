import { beforeEach, describe, expect, it, vi } from 'vitest';

const { dynamodbSend } = vi.hoisted(() => {
  process.env['DAILY_AI_USAGE_TABLE_NAME'] = 'daily-usage-test';
  return { dynamodbSend: vi.fn() };
});

vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: class {
    send = dynamodbSend;
  },
  GetItemCommand: class {
    constructor(public input: unknown) {}
  },
  UpdateItemCommand: class {
    constructor(public input: unknown) {}
  },
}));

import { assertDailyAiUsageBelowLimit, incrementDailyAiUsage } from './daily-ai-usage';

describe('daily AI usage limits', () => {
  beforeEach(() => {
    dynamodbSend.mockReset().mockResolvedValue({});
  });

  it('reads the current daily usage strongly consistently before AI work', async () => {
    await assertDailyAiUsageBelowLimit('user-1');

    expect(dynamodbSend).toHaveBeenCalledOnce();
    expect(dynamodbSend.mock.calls[0][0].input).toMatchObject({
      TableName: 'daily-usage-test',
      ConsistentRead: true,
      ProjectionExpression: '#credits',
    });
  });

  it('throws a specific non-retryable error when the daily limit is reached', async () => {
    dynamodbSend.mockResolvedValueOnce({ Item: { credits: { N: '10' } } });

    await expect(assertDailyAiUsageBelowLimit('user-1')).rejects.toMatchObject({
      details: {
        code: 'DAILY_AI_LIMIT_REACHED',
        retryable: false,
      },
    });
  });

  it('atomically rejects increments that would exceed the daily limit', async () => {
    await incrementDailyAiUsage('user-1', 0.25);

    const update = dynamodbSend.mock.calls[0][0].input;
    expect(update.ConditionExpression).toContain('#credits <= :maxCredits');
    expect(update.ExpressionAttributeValues[':maxCredits']).toEqual({ N: '9.75' });

    const limitError = Object.assign(new Error('limit reached'), {
      name: 'ConditionalCheckFailedException',
    });
    dynamodbSend.mockRejectedValueOnce(limitError);

    await expect(incrementDailyAiUsage('user-1', 0.25)).rejects.toMatchObject({
      details: { code: 'DAILY_AI_LIMIT_REACHED' },
    });
  });
});
