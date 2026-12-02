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
  ListUsersInGroupCommand: class {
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

type Args = Schema['sendAppNotification']['args'];

function invokeHandler(args: Args): ReturnType<typeof handler> {
  return handler(
    { arguments: args } as Parameters<typeof handler>[0],
    {} as Parameters<typeof handler>[1],
    vi.fn() as Parameters<typeof handler>[2]
  );
}

describe('send-notification handler', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('supports all-user, admin-only, and specific-user targets with idempotent retries', async () => {
    for (const [key, value] of Object.entries({
      AWS_ACCESS_KEY_ID: 'access-key',
      AWS_SECRET_ACCESS_KEY: 'secret-key',
      AWS_SESSION_TOKEN: 'session-token',
      AWS_REGION: 'us-east-1',
      AMPLIFY_DATA_DEFAULT_NAME: 'data',
      AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME: 'bucket',
      AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY: 'schema.json',
      AMPLIFY_DATA_GRAPHQL_ENDPOINT: 'https://example.test/graphql',
      AUTH_USERPOOL_ID: 'pool-id'
    })) {
      vi.stubEnv(key, value);
    }

    getAmplifyDataClientConfig.mockResolvedValue({
      resourceConfig: {},
      libraryOptions: {}
    });

    const create = vi.fn().mockImplementation(async (notification: { recipientId: string }) => ({
      data: { id: notification.recipientId }
    }));
    const get = vi.fn();
    const client = {
      models: { AppNotification: { create, get } }
    } as unknown as Client<Schema>;
    generateClient.mockReturnValue(client);

    const activeUser = (sub: string) => ({
      Enabled: true,
      UserStatus: 'CONFIRMED',
      Attributes: [{ Name: 'sub', Value: sub }]
    });

    cognitoSend
      .mockResolvedValueOnce({ Users: [activeUser('user-1'), activeUser('user-2')] })
      .mockResolvedValueOnce({ Users: [activeUser('user-1'), activeUser('user-3')] })
      .mockResolvedValueOnce({
        Users: [
          { ...activeUser('disabled-user'), Enabled: false },
          { ...activeUser('pending-user'), UserStatus: 'UNCONFIRMED' }
        ]
      })
      .mockResolvedValueOnce({ Users: [activeUser('user-2')] });

    await expect(invokeHandler({
      sendToAll: true,
      title: 'Avviso',
      message: 'Messaggio per gli utenti'
    })).resolves.toEqual({ sent: 3 });
    expect(create.mock.calls.map(([notification]) => notification.recipientId))
      .toEqual(['user-1', 'user-2', 'user-3']);

    await expect(invokeHandler({
      recipientId: 'user-2',
      sendToAll: false,
      title: 'Messaggio privato',
      message: 'Solo per il destinatario'
    })).resolves.toEqual({ sent: 1 });
    expect(create.mock.calls.at(-1)?.[0].recipientId).toBe('user-2');

    cognitoSend.mockReset().mockResolvedValue({
      Users: [activeUser('admin-1'), activeUser('admin-2')]
    });
    const adminCreateCount = create.mock.calls.length;
    await expect(invokeHandler({
      sendToAll: false,
      sendToAdmins: true,
      title: 'Nuova richiesta',
      message: 'Richiesta da revisionare',
      link: '/admin/publication-requests'
    })).resolves.toEqual({ sent: 2 });
    expect(cognitoSend).toHaveBeenCalledTimes(1);
    expect(cognitoSend.mock.calls[0][0].input).toMatchObject({ GroupName: 'Admin' });
    expect(create.mock.calls.slice(adminCreateCount).map(([notification]) => notification.recipientId))
      .toEqual(['admin-1', 'admin-2']);

    cognitoSend.mockReset().mockResolvedValue({ Users: [activeUser('admin-1')] });
    create.mockResolvedValueOnce({ errors: [{ message: 'record already exists' }] });
    get.mockResolvedValueOnce({
      data: {
        recipientId: 'admin-1',
        title: 'Nuova richiesta',
        message: 'Richiesta da revisionare',
        link: '/admin/publication-requests'
      }
    });
    await expect(invokeHandler({
      sendToAll: false,
      sendToAdmins: true,
      idempotencyKey: 'publication-request:request-1',
      title: 'Nuova richiesta',
      message: 'Richiesta da revisionare',
      link: '/admin/publication-requests'
    })).resolves.toEqual({ sent: 0 });
    expect(create.mock.calls.at(-1)?.[0].id).toMatch(/^notification-/);
    expect(get).toHaveBeenCalledWith({ id: create.mock.calls.at(-1)?.[0].id });

    await expect(invokeHandler({
      sendToAll: false,
      title: 'Destinatario mancante',
      message: 'Non deve essere inviato'
    })).rejects.toThrow('Specify exactly one notification target');
    await expect(invokeHandler({
      sendToAll: true,
      sendToAdmins: true,
      title: 'Target non valido',
      message: 'Non deve essere inviato'
    })).rejects.toThrow('Specify exactly one notification target');
  });
});
