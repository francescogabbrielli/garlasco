import { beforeEach, describe, expect, it, vi } from 'vitest';

const { send, dynamodbSend } = vi.hoisted(() => {
  process.env['DAILY_AI_USAGE_TABLE_NAME'] = 'daily-usage-test';
  return { send: vi.fn(), dynamodbSend: vi.fn().mockResolvedValue({}) };
});

vi.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: class {
    send = send;
  },
  ConverseCommand: class {
    constructor(public input: unknown) {}
  },
}));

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

import { handler } from './handler';

const event = {
  arguments: {
    description: 'Una ricostruzione alternativa',
    eventName: 'Caso Garlasco',
    eventDescription: 'Evento del caso',
    eventStartDate: '2007-08-13T10:00:00+02:00',
  },
  identity: { sub: 'test-user' },
};
const context = { awsRequestId: 'req-1' };

describe('generate-hypothesis handler', () => {
  beforeEach(() => {
    send.mockReset().mockResolvedValue({
      output: { message: { content: [{ toolUse: { input: { name: 'Ipotesi' } } }] } },
      usage: { outputTokens: 500 },
    });
    dynamodbSend.mockReset().mockResolvedValue({});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      results: [{ title: 'T', url: 'https://example.test', content: 'Fonte' }],
    }))));
  });

  it('uses the shared Tavily metering path for the authenticated user', async () => {
    await expect(handler(event, context)).resolves.toEqual({ name: 'Ipotesi' });

    expect(dynamodbSend).toHaveBeenCalledTimes(4);
    expect(dynamodbSend.mock.calls[0][0].input.Key).toEqual({
      id: { S: `test-user#${new Date().toISOString().slice(0, 10)}` },
    });
    expect(dynamodbSend.mock.calls[1][0].input.ExpressionAttributeValues[':credits']).toEqual({ N: '1' });
    expect(dynamodbSend.mock.calls[3][0].input.ExpressionAttributeValues[':credits']).toEqual({ N: '0.5' });
  });

  it('does not call Bedrock after Tavily usage reaches the daily limit', async () => {
    dynamodbSend
      .mockResolvedValueOnce({ Item: { credits: { N: '9' } } })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ Item: { credits: { N: '10' } } });

    await expect(handler(event, context)).rejects.toMatchObject({
      details: { code: 'DAILY_AI_LIMIT_REACHED' },
    });

    expect(send).not.toHaveBeenCalled();
  });
});
