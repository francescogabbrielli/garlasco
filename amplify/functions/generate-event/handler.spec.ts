import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { send, dynamodbSend } = vi.hoisted(() => {
  process.env['DAILY_AI_USAGE_TABLE_NAME'] = 'daily-usage-test';
  return { send: vi.fn(), dynamodbSend: vi.fn().mockResolvedValue({}) };
});

vi.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: class {
    send = send;
  },
  ConverseCommand: class {
    constructor(public input: any) {}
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
  arguments: { description: 'Il ritrovamento del corpo' },
  identity: { sub: 'test-user' },
};
const context = { awsRequestId: 'req-1' };

describe('generate-event handler', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      results: [{ title: 'T', url: 'http://u', content: 'C' }]
    })));
    send.mockReset();
    dynamodbSend.mockReset().mockResolvedValue({});
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('returns the event produced by the model tool call', async () => {
    const generated = { type: 'Fatto', name: 'n', description: 'd', startDate: '2007-08-13T00:00:00+01:00', sources: [] };
    send.mockResolvedValue({
      output: { message: { content: [{ text: 'x' }, { toolUse: { input: generated } }] } },
      usage: { outputTokens: 400 },
    });

    expect(await handler(event, context)).toEqual(generated);

    const input = send.mock.calls[0][0].input;
    expect(input.toolConfig.toolChoice).toEqual({ tool: { name: 'save_event' } });
    expect(input.messages[0].content[0].text).toContain('Il ritrovamento del corpo');
    expect(input.messages[0].content[0].text).toContain('[1] T (http://u)');
    expect(dynamodbSend).toHaveBeenCalledTimes(4);
    expect(dynamodbSend.mock.calls[1][0].input.ExpressionAttributeValues[':credits']).toEqual({ N: '1' });
    expect(dynamodbSend.mock.calls[3][0].input.ExpressionAttributeValues[':credits']).toEqual({ N: '0.4' });
  });

  it('tells the model when no search results are available', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ results: [] })));
    send.mockResolvedValue({
      output: { message: { content: [{ toolUse: { input: {} } }] } },
      usage: { outputTokens: 400 },
    });

    await handler(event, context);

    expect(send.mock.calls[0][0].input.messages[0].content[0].text).toContain('(none)');
  });

  it('fails when the search request is rejected', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }));

    await expect(handler(event, context)).rejects.toMatchObject({
      details: expect.objectContaining({ code: 'TAVILY_REQUEST_FAILED' }),
    });
    expect(send).not.toHaveBeenCalled();
    expect(dynamodbSend).toHaveBeenCalledOnce();
  });

  it('fails when the model returns no tool use', async () => {
    send.mockResolvedValue({
      output: { message: { content: [{ text: 'no' }] } },
      usage: { outputTokens: 100 },
    });

    await expect(handler(event, context)).rejects.toThrow('The model returned no event');
  });
});
