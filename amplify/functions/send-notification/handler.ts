import { env } from 'process';
import { createHash } from 'node:crypto';
import type { AppSyncResolverHandler } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  ListUsersInGroupCommand,
  type UserType
} from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient, type Client } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';

import type { Schema } from '../../data/resource';

type Args = Schema['sendAppNotification']['args'];
type DataClient = Client<Schema>;
type DispatchResult = { sent: number };

const groups = ['Member', 'Editor', 'Admin'] as const;
const cognito = new CognitoIdentityProviderClient({});

interface DataClientEnv {
  [key: string]: unknown;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_SESSION_TOKEN: string;
  AWS_REGION: string;
  AMPLIFY_DATA_DEFAULT_NAME: string;
  AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME: string;
  AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY: string;
  AMPLIFY_DATA_GRAPHQL_ENDPOINT: string;
}

let dataClientPromise: Promise<DataClient> | undefined;

function getDataClientEnvironment(): DataClientEnv {
  const required = (key: string): string => {
    const value = env[key];
    if (!value) throw new Error(`Missing required environment variable: ${key}`);
    return value;
  };

  return {
    AWS_ACCESS_KEY_ID: required('AWS_ACCESS_KEY_ID'),
    AWS_SECRET_ACCESS_KEY: required('AWS_SECRET_ACCESS_KEY'),
    AWS_SESSION_TOKEN: required('AWS_SESSION_TOKEN'),
    AWS_REGION: required('AWS_REGION'),
    AMPLIFY_DATA_DEFAULT_NAME: required('AMPLIFY_DATA_DEFAULT_NAME'),
    AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME:
      required('AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME'),
    AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY:
      required('AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY'),
    AMPLIFY_DATA_GRAPHQL_ENDPOINT: required('AMPLIFY_DATA_GRAPHQL_ENDPOINT')
  };
}

function getDataClient(): Promise<DataClient> {
  dataClientPromise ??= getAmplifyDataClientConfig(getDataClientEnvironment()).then(
    ({ resourceConfig, libraryOptions }) => {
      Amplify.configure(resourceConfig, libraryOptions);
      return generateClient<Schema>();
    }
  );
  return dataClientPromise;
}

function getUserSub(user: UserType): string | undefined {
  return user.Attributes?.find(attribute => attribute.Name === 'sub')?.Value;
}

function isActiveAppUser(user: UserType): boolean {
  return user.Enabled === true && user.UserStatus === 'CONFIRMED' && Boolean(getUserSub(user));
}

async function findRecipients(
  targetUserId?: string,
  targetGroups: readonly string[] = groups
): Promise<string[]> {
  const userPoolId = env['AUTH_USERPOOL_ID'];
  if (!userPoolId) throw new Error('Missing required environment variable: AUTH_USERPOOL_ID');

  const recipients = new Set<string>();

  for (const group of targetGroups) {
    let nextToken: string | undefined;
    do {
      const response = await cognito.send(new ListUsersInGroupCommand({
        UserPoolId: userPoolId,
        GroupName: group,
        NextToken: nextToken
      }));

      for (const user of response.Users ?? []) {
        if (!isActiveAppUser(user)) continue;
        const sub = getUserSub(user)!;
        if (!targetUserId || sub === targetUserId) recipients.add(sub);
      }

      nextToken = response.NextToken;
      if (targetUserId && recipients.has(targetUserId)) return [targetUserId];
    } while (nextToken);
  }

  if (targetUserId && !recipients.has(targetUserId)) {
    throw new Error('The requested recipient is not an active app user.');
  }

  return [...recipients];
}

function normalizeText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maxLength) {
    throw new Error(`Invalid ${field}: expected non-empty text of at most ${maxLength} characters.`);
  }
  return value.trim();
}

function normalizeLink(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    throw new Error('Invalid notification link: only an internal application path is allowed.');
  }
  return value;
}

function normalizeIdempotencyKey(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 256) {
    throw new Error('Invalid idempotency key: expected non-empty text of at most 256 characters.');
  }
  return value.trim();
}

function getNotificationId(idempotencyKey: string, recipientId: string): string {
  const hash = createHash('sha256')
    .update(`${idempotencyKey}\u0000${recipientId}`)
    .digest('hex');
  return `notification-${hash}`;
}

async function createNotification(
  client: DataClient,
  recipientId: string,
  title: string,
  message: string,
  link: string | undefined,
  createdOn: string,
  idempotencyKey: string | undefined
): Promise<boolean> {
  const id = idempotencyKey ? getNotificationId(idempotencyKey, recipientId) : undefined;
  const { data, errors } = await client.models.AppNotification.create({
    ...(id ? { id } : {}),
    recipientId,
    title,
    message,
    link,
    createdOn
  });

  if (!errors?.length && data) return true;

  if (id) {
    const { data: existing, errors: lookupErrors } = await client.models.AppNotification.get({ id });
    if (
      !lookupErrors?.length &&
      existing?.recipientId === recipientId &&
      existing.title === title &&
      existing.message === message &&
      (existing.link ?? undefined) === link
    ) {
      return false;
    }
  }

  throw new Error(`Unable to create notification: ${errors?.[0]?.message ?? 'no record was returned.'}`);
}

export const handler: AppSyncResolverHandler<Args, DispatchResult> = async event => {
  const { recipientId, sendToAll } = event.arguments;
  const targetUserId = typeof recipientId === 'string' ? recipientId.trim() : '';
  const sendToAdmins = event.arguments.sendToAdmins === true;

  if (
    typeof sendToAll !== 'boolean' ||
    (event.arguments.sendToAdmins != null && typeof event.arguments.sendToAdmins !== 'boolean') ||
    Number(Boolean(targetUserId)) + Number(sendToAll) + Number(sendToAdmins) !== 1
  ) {
    throw new Error('Specify exactly one notification target: recipientId, sendToAll=true, or sendToAdmins=true.');
  }

  const title = normalizeText(event.arguments.title, 'title', 150);
  const message = normalizeText(event.arguments.message, 'message', 4000);
  const link = normalizeLink(event.arguments.link);
  const idempotencyKey = normalizeIdempotencyKey(event.arguments.idempotencyKey);
  const recipients = await findRecipients(
    sendToAll || sendToAdmins ? undefined : targetUserId,
    sendToAdmins ? ['Admin'] : groups
  );
  const client = await getDataClient();
  const createdOn = new Date().toISOString();
  const batchSize = 10;
  let sent = 0;

  for (let index = 0; index < recipients.length; index += batchSize) {
    const batch = recipients.slice(index, index + batchSize);
    const created = await Promise.all(batch.map(recipient =>
      createNotification(client, recipient, title, message, link, createdOn, idempotencyKey)
    ));
    sent += created.filter(Boolean).length;
  }

  return { sent };
};
