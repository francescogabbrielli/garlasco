import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Client } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';

const { amplifyConfigure, generateClient, getAmplifyDataClientConfig, cognitoSend } = vi.hoisted(() => ({
  amplifyConfigure: vi.fn(),
  generateClient: vi.fn(),
  getAmplifyDataClientConfig: vi.fn(),
  cognitoSend: vi.fn()
}));

vi.mock('@aws-sdk/client-cognito-identity-provider', () => ({
  CognitoIdentityProviderClient: class {
    send = cognitoSend;
  },
  ListUsersCommand: class {
    constructor(readonly input: unknown) {}
  }
}));
vi.mock('aws-amplify', () => ({
  Amplify: { configure: amplifyConfigure }
}));
vi.mock('aws-amplify/data', () => ({ generateClient }));
vi.mock('@aws-amplify/backend/function/runtime', () => ({
  getAmplifyDataClientConfig
}));

import { handler } from './handler';

describe('publication-request-notification handler', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('notifies admins for inserted requests and reports failed records for retry', async () => {
    for (const key of [
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
      'AWS_SESSION_TOKEN',
      'AWS_REGION',
      'AMPLIFY_DATA_DEFAULT_NAME',
      'AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME',
      'AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY',
      'AMPLIFY_DATA_GRAPHQL_ENDPOINT',
      'AUTH_USERPOOL_ID'
    ]) {
      vi.stubEnv(key, 'test');
    }

    getAmplifyDataClientConfig.mockResolvedValue({
      resourceConfig: {},
      libraryOptions: {}
    });

    cognitoSend.mockResolvedValue({
      Users: [{
        Attributes: [
          { Name: 'sub', Value: 'requester-1' },
          { Name: 'given_name', Value: 'Mario' },
          { Name: 'family_name', Value: 'Rossi' },
          { Name: 'email', Value: 'mario@example.com' }
        ]
      }]
    });

    const sendAppNotification = vi.fn()
      .mockResolvedValueOnce({ data: { sent: 2 } })
      .mockResolvedValueOnce({ data: null, errors: [{ message: 'notification failed' }] });
    const sendAdminEmail = vi.fn().mockResolvedValue({ data: { success: true } });
    const client = {
      mutations: { sendAppNotification },
      queries: { sendAdminEmail }
    } as unknown as Client<Schema>;
    generateClient.mockReturnValue(client);

    const result = await handler({
      Records: [
        {
          eventName: 'INSERT',
          dynamodb: {
            SequenceNumber: '101',
            NewImage: { id: { S: 'request-1' }, owner: { S: 'requester-1' } }
          }
        },
        {
          eventName: 'MODIFY',
          dynamodb: {
            SequenceNumber: '102',
            NewImage: { id: { S: 'request-2' }, owner: { S: 'requester-1' } }
          }
        },
        {
          eventName: 'INSERT',
          dynamodb: {
            SequenceNumber: '103',
            NewImage: { id: { S: 'request-3' }, owner: { S: 'requester-1' } }
          }
        }
      ]
    } as Parameters<typeof handler>[0], {} as Parameters<typeof handler>[1], vi.fn() as Parameters<typeof handler>[2]);

    expect(sendAppNotification).toHaveBeenCalledTimes(2);
    expect(sendAppNotification).toHaveBeenNthCalledWith(1, expect.objectContaining({
      sendToAll: false,
      sendToAdmins: true,
      idempotencyKey: 'publication-request:request-1',
      message: expect.stringContaining('Mario Rossi <mario@example.com>'),
      link: '/admin/publication-requests'
    }));
    expect(cognitoSend).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ Filter: 'sub = "requester-1"' }) })
    );
    expect(sendAdminEmail).toHaveBeenCalledWith({
      replyTo: 'mario@example.com',
      subject: 'Nuova richiesta di pubblicazione',
      message: expect.stringContaining('Email: mario@example.com'),
      operation: 'Nuova richiesta di pubblicazione'
    });
    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: '103' }] });
  });
});
