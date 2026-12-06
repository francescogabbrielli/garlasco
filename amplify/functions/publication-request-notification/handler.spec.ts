import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Client } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';

const { amplifyConfigure, generateClient, getAmplifyDataClientConfig, cognitoSend, loadEmailBody } = vi.hoisted(() => ({
  amplifyConfigure: vi.fn(),
  generateClient: vi.fn(),
  getAmplifyDataClientConfig: vi.fn(),
  cognitoSend: vi.fn(),
  loadEmailBody: vi.fn()
}));

vi.mock('../../utils/mailer', () => ({ loadEmailBody }));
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
    loadEmailBody.mockResolvedValue('<html>publication decision</html>');

    const sendAppNotification = vi.fn()
      .mockResolvedValueOnce({ data: { sent: 2 } })
      .mockResolvedValueOnce({ data: { sent: 1 } })
      .mockResolvedValueOnce({ data: null, errors: [{ message: 'notification failed' }] })
      .mockResolvedValueOnce({ data: { sent: 1 } });
    const sendAdminEmail = vi.fn().mockResolvedValue({ data: { success: true } });
    const sendEmail = vi.fn().mockResolvedValue({ data: { success: true } });
    const client = {
      mutations: { sendAppNotification },
      queries: { sendAdminEmail, sendEmail }
    } as unknown as Client<Schema>;
    generateClient.mockReturnValue(client);

    const result = await handler({
      Records: [
        {
          eventName: 'INSERT',
          dynamodb: {
            SequenceNumber: '101',
            NewImage: { id: { S: 'request-1' }, owner: { S: 'requester-1::requester-1' } }
          }
        },
        {
          eventName: 'MODIFY',
          dynamodb: {
            SequenceNumber: '102',
            OldImage: { status: { S: 'pending' } },
            NewImage: {
              id: { S: 'request-2' },
              owner: { S: 'requester-1::requester-1' },
              status: { S: 'approved' }
            }
          }
        },
        {
          eventName: 'MODIFY',
          dynamodb: {
            SequenceNumber: '104',
            OldImage: { status: { S: 'approved' } },
            NewImage: {
              id: { S: 'request-2' },
              owner: { S: 'requester-1::requester-1' },
              status: { S: 'approved' }
            }
          }
        },
        {
          eventName: 'INSERT',
          dynamodb: {
            SequenceNumber: '103',
            NewImage: { id: { S: 'request-3' }, owner: { S: 'requester-1::requester-1' } }
          }
        },
        {
          eventName: 'MODIFY',
          dynamodb: {
            SequenceNumber: '105',
            OldImage: { status: { S: 'pending' } },
            NewImage: {
              id: { S: 'request-4' },
              owner: { S: 'requester-1::requester-1' },
              status: { S: 'rejected' }
            }
          }
        }
      ]
    } as Parameters<typeof handler>[0], {} as Parameters<typeof handler>[1], vi.fn() as Parameters<typeof handler>[2]);

    expect(sendAppNotification).toHaveBeenCalledTimes(4);
    expect(sendAppNotification).toHaveBeenNthCalledWith(1, expect.objectContaining({
      sendToAll: false,
      sendToAdmins: true,
      idempotencyKey: 'publication-request:request-1',
      message: expect.stringContaining('Mario Rossi <mario@example.com>'),
      link: '/admin/publication-requests'
    }));
    expect(sendAppNotification).toHaveBeenNthCalledWith(2, expect.objectContaining({
      recipientId: 'requester-1',
      sendToAll: false,
      idempotencyKey: 'publication-request:request-2:approved',
      title: 'Richiesta di pubblicazione',
      message: 'La tua richiesta di pubblicazione è stata approvata.',
      link: '/analysis'
    }));
    expect(sendAppNotification).toHaveBeenNthCalledWith(4, expect.objectContaining({
      recipientId: 'requester-1',
      sendToAll: false,
      idempotencyKey: 'publication-request:request-4:rejected',
      title: 'Richiesta di pubblicazione',
      message: 'La tua richiesta di pubblicazione è stata rifiutata. Contattare gli amministratori',
      link: '/analysis'
    }));
    expect(cognitoSend).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ Filter: 'sub = "requester-1"' }) })
    );
    expect(sendAdminEmail).toHaveBeenCalledWith(expect.objectContaining({
      replyTo: 'mario@example.com',
      subject: 'Nuova richiesta di pubblicazione',
      message: expect.stringContaining('Email: mario@example.com')
    }));
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'mario@example.com',
      subject: 'Richiesta di pubblicazione',
      message: '<html>publication decision</html>'
    }));
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'mario@example.com',
      subject: 'Richiesta di pubblicazione',
      message: '<html>publication decision</html>'
    }));
    expect(loadEmailBody).toHaveBeenNthCalledWith(1,
    'publication-approval',
    {
      case: "",
      color: "#2e7d32",
      description: "La tua richiesta di pubblicazione è stata approvata.",
      email: "Mario Rossi <mario@example.com>",
      hypothesis: "",
      remarks: "L&apos;ipotesi è ora pubblicata e visibile agli altri utenti.",
      salutation: "Mario Rossi",
      siteTitle: "I fatti di Garlasco",
      title: "Richiesta Approvata",
      website: "https://garlasco.francescogabbrielli.it/",
    })
    expect(loadEmailBody).toHaveBeenNthCalledWith(2,
    'publication-approval',
    {
      case: "",
      color: "#a12622",
      description: "La tua richiesta di pubblicazione non è stata approvata.",
      email: "Mario Rossi <mario@example.com>",
      hypothesis: "",
      remarks: "Si prega di contattare gli amministratori per maggiori dettagli.",
      salutation: "Mario Rossi",
      siteTitle: "I fatti di Garlasco",
      title: "Richiesta Rifiutata",
      website: "https://garlasco.francescogabbrielli.it/",
    })
    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: '103' }] });
  });
});
