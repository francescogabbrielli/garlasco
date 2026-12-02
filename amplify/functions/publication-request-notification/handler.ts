import { env } from 'process';
import type { DynamoDBStreamHandler } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  ListUsersCommand
} from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient, type Client } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';

import type { Schema } from '../../data/resource';

type DataClient = Client<Schema>;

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
const cognito = new CognitoIdentityProviderClient({});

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

async function getRequester(ownerId: string): Promise<{ name: string; email: string }> {
  const userPoolId = env['AUTH_USERPOOL_ID'];
  if (!userPoolId) throw new Error('Missing required environment variable: AUTH_USERPOOL_ID');

  const response = await cognito.send(new ListUsersCommand({
    UserPoolId: userPoolId,
    Filter: `sub = "${ownerId}"`,
    Limit: 1
  }));
  const attributes = Object.fromEntries(
    (response.Users?.[0]?.Attributes ?? []).map(attribute => [attribute.Name, attribute.Value])
  );
  const email = attributes['email'];
  if (!email) throw new Error(`No email address found for publication requester ${ownerId}.`);

  const name = [attributes['given_name'], attributes['family_name']]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(' ') || email;

  return { name, email };
}

export const handler: DynamoDBStreamHandler = async event => {
  const client = await getDataClient();
  const batchItemFailures: { itemIdentifier: string }[] = [];

  for (const record of event.Records) {
    if (record.eventName !== 'INSERT') continue;

    const sequenceNumber = record.dynamodb?.SequenceNumber;
    const requestId = record.dynamodb?.NewImage?.id?.S;
    const ownerId = record.dynamodb?.NewImage?.owner?.S;
    if (!sequenceNumber || !requestId || !ownerId) {
      throw new Error('Publication request stream record is missing its sequence number, request ID, or owner ID.');
    }

    try {
      const requester = await getRequester(ownerId);
      const title = 'Nuova richiesta di pubblicazione';
      const message =
        `È stata inviata una nuova richiesta di pubblicazione da ${requester.name} <${requester.email}>.`;

      const { data: notificationData, errors: notificationErrors } =
        await client.mutations.sendAppNotification({
          sendToAll: false,
          sendToAdmins: true,
          idempotencyKey: `publication-request:${requestId}`,
          title,
          message,
          link: '/admin/publication-requests'
        });

      if (notificationErrors?.length || !notificationData) {
        throw new Error(
          `Unable to notify admins about publication request ${requestId}: ${notificationErrors?.[0]?.message ?? 'no result returned'}`
        );
      }

      const emailMessage = [
        message,
        `Richiedente: ${requester.name}`,
        `Email: ${requester.email}`,
        `ID richiesta: ${requestId}`
      ].join('\n');
      const { data: emailData, errors: emailErrors } = await client.queries.sendAdminEmail({
        replyTo: requester.email,
        subject: title,
        message: emailMessage
      });

      if (emailErrors?.length || !emailData?.success) {
        throw new Error(
          `Unable to email admins about publication request ${requestId}: ${emailErrors?.[0]?.message ?? emailData?.message ?? 'no successful result returned'}`
        );
      }
    } catch (error) {
      console.error('Unable to notify admins about a publication request.', {
        requestId,
        sequenceNumber,
        error
      });
      batchItemFailures.push({ itemIdentifier: sequenceNumber });
    }
  }

  return { batchItemFailures };
};
