import { env } from 'process';
import { createHash } from 'node:crypto';
import type { AppSyncResolverHandler } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  ListUsersInGroupCommand,
  type UserType
} from '@aws-sdk/client-cognito-identity-provider';

import type { Schema } from '../../data/resource';
import { DataClient, getDataClient } from '../../utils/data-client';

type Args = Schema['sendAppNotification']['args'];
type DispatchResult = { sent: number };

const groups = ['Member', 'Editor', 'Admin'] as const;
const cognito = new CognitoIdentityProviderClient({});

function getUserSub(user: UserType): string | undefined {
  return user.Attributes?.find(attribute => attribute.Name === 'sub')?.Value;
}

function isActiveAppUser(user: UserType): boolean {
  return user.Enabled === true && user.UserStatus === 'CONFIRMED' && Boolean(getUserSub(user));
}

/**
 * ATTENTION! AUTH_USERPOOL_ID should be injected in the Lambda before calling this! (TODO: create a new helper function instead of this)
 * 
 * @param targetUserId the user to be notified, or undefined if groups are specified
 * @param targetGroups the groups to be notified
 * @returns the full list of recipients ids
 */
export async function findRecipients(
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

export async function createNotification(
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
