import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from './handler';

const { dynamodbSend } = vi.hoisted(() => {
  process.env['DAILY_AI_USAGE_TABLE_NAME'] = 'daily-usage-test';
  return { dynamodbSend: vi.fn().mockResolvedValue({}) };
});

vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: class {
    send = dynamodbSend;
  },
  UpdateItemCommand: class {
    constructor(public input: unknown) {}
  }
}));

describe('record-bedrock-usage handler', () => {
  beforeEach(() => {
    dynamodbSend.mockReset().mockResolvedValue({});
  });

  it('adds estimated Bedrock credits to the user daily usage record', async () => {
    await expect(handler({
      identity: { sub: 'user-123' },
      arguments: { estimatedTokens: 1234 }
    })).resolves.toBe(true);

    const command = dynamodbSend.mock.calls[0][0] as {
      input: {
        TableName: string;
        Key: { id: { S: string } };
        UpdateExpression: string;
        ExpressionAttributeValues: Record<string, { N?: string }>;
      };
    };

    expect(command.input.TableName).toBe('daily-usage-test');
    expect(command.input.Key.id.S).toBe(
      `user-123#${new Date().toISOString().slice(0, 10)}`
    );
    expect(command.input.UpdateExpression).toContain(
      '#credits = if_not_exists(#credits, :zero) + :credits'
    );
    expect(command.input.ExpressionAttributeValues[':credits']).toEqual({ N: '1.234' });
  });

  it.each([
    [{ arguments: { estimatedTokens: 1 } }],
    [{ identity: { sub: 'user-123' }, arguments: { estimatedTokens: 0 } }],
    [{ identity: { sub: 'user-123' }, arguments: { estimatedTokens: 1.5 } }],
    [{ identity: { sub: 'user-123' }, arguments: { estimatedTokens: 100_001 } }]
  ])('rejects invalid usage reports', async event => {
    await expect(handler(event)).rejects.toThrow('Invalid estimated Bedrock usage report.');
    expect(dynamodbSend).not.toHaveBeenCalled();
  });
});
