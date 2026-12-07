import { env } from 'process';
import type { DynamoDBStreamHandler } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  ListUsersCommand
} from '@aws-sdk/client-cognito-identity-provider';
import { Amplify } from 'aws-amplify';
import { generateClient, type Client } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { loadEmailBody } from '../../utils/mailer';

import type { Schema } from '../../data/resource';
import { Hypothesis } from '../../data/models';

type DataClient = Client<Schema>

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

let dataClientPromise: Promise<DataClient> | undefined
const cognito = new CognitoIdentityProviderClient({})

function getDataClientEnvironment(): DataClientEnv {
  const required = (key: string): string => {
    const value = env[key]
    if (!value) throw new Error(`Missing required environment variable: ${key}`)
    return value
  }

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
  }
}

function getDataClient(): Promise<DataClient> {
  dataClientPromise ??= getAmplifyDataClientConfig(getDataClientEnvironment()).then(
    ({ resourceConfig, libraryOptions }) => {
      Amplify.configure(resourceConfig, libraryOptions)
      return generateClient<Schema>()
    }
  )
  return dataClientPromise
}

async function getRequester(ownerId: string): Promise<{ sub: string; name: string; email: string }> {
  const userPoolId = env['AUTH_USERPOOL_ID']
  if (!userPoolId) throw new Error('Missing required environment variable: AUTH_USERPOOL_ID')

  const requesterSub = ownerId.split('::', 1)[0]
  if (!requesterSub) throw new Error(`Invalid owner ID for publication requester: ${ownerId}.`)

  const response = await cognito.send(new ListUsersCommand({
    UserPoolId: userPoolId,
    Filter: `sub = "${requesterSub}"`,
    Limit: 1
  }))
  const attributes = Object.fromEntries(
    (response.Users?.[0]?.Attributes ?? []).map(attribute => [attribute.Name, attribute.Value])
  )
  const email = attributes['email']
  if (!email) throw new Error(`No email address found for publication requester ${ownerId}.`)

  const name = [attributes['given_name'], attributes['family_name']]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(' ')

  return { sub: requesterSub, name, email }
}

export const handler: DynamoDBStreamHandler = async event => {
  const client = await getDataClient()
  const batchItemFailures: { itemIdentifier: string }[] = []

  for (const record of event.Records) {
    if (record.eventName !== 'INSERT' && record.eventName !== 'MODIFY') continue

    const sequenceNumber = record.dynamodb?.SequenceNumber
    const newImage = record.dynamodb?.NewImage
    const requestId = newImage?.id?.S
    const ownerId = newImage?.owner?.S
    const status = newImage?.status?.S
    const previousStatus = record.dynamodb?.OldImage?.status?.S ?? 'pending'
    const isReviewDecision = record.eventName === 'MODIFY'
      && (status === 'approved' || status === 'rejected')
      && previousStatus !== status

    if (record.eventName === 'MODIFY' && !isReviewDecision) continue

    if (!sequenceNumber || !requestId || !ownerId) {
      throw new Error('Publication request stream record is missing its sequence number, request ID, or owner ID.')
    }

    try {
      const requester = await getRequester(ownerId)
      if (isReviewDecision) {
        const approved = status === 'approved'
        const title = 'Richiesta di pubblicazione'
        const message = approved
          ? 'La tua richiesta di pubblicazione è stata approvata.'
          : 'La tua richiesta di pubblicazione è stata rifiutata. ' + (newImage?.remarks?.S || 'Contattare gli amministratori')

        const { data: notificationData, errors: notificationErrors } =
          await client.mutations.sendAppNotification({
            recipientId: requester.sub,
            sendToAll: false,
            idempotencyKey: `publication-request:${requestId}:${status}`,
            title,
            message,
            link: '/analysis/' + (newImage?.id?.S || '')
          })

        if (notificationErrors?.length || !notificationData) {
          throw new Error(
            `Unable to notify requester about publication request ${requestId}: ${notificationErrors?.[0]?.message ?? 'no result returned'}`
          )
        }

        const pkg = await import('../../package.json');
        const emailMessage = await loadEmailBody('publication-approval',
          {
            email: `${requester.name} <${requester.email}>`,
            title: approved ? 'Richiesta Approvata' : 'Richiesta Rifiutata',
            siteTitle: pkg.displayName,
            website: pkg.website,
            salutation: requester.name,
            color: approved ? '#2e7d32' : '#a12622',
            case: newImage?.eventName?.S || '',
            hypothesis: newImage?.hypothesisName?.S || '',
            remarks: approved
              ? 'L&apos;ipotesi è ora pubblicata e visibile agli altri utenti.'
              : newImage?.remarks?.S || 'Si prega di contattare gli amministratori per maggiori dettagli.',
            description: approved
              ? 'La tua richiesta di pubblicazione è stata approvata.'
              : 'La tua richiesta di pubblicazione non è stata approvata.'
          }
        )
        const { data: emailData, errors: emailErrors } = await client.queries.sendEmail({
          to: requester.email,
          subject: title,
          message: emailMessage
        })

        if (emailErrors?.length || !emailData?.success) {
          throw new Error(
            `Unable to email requester about publication request ${requestId}: ${emailErrors?.[0]?.message ?? emailData?.message ?? 'no successful result returned'}`
          )
        }

        continue
      }

      const title = 'Nuova richiesta di pubblicazione'
      const message =
        `È stata inviata una nuova richiesta di pubblicazione da ${requester.name} <${requester.email}>.`

      const { data: notificationData, errors: notificationErrors } =
        await client.mutations.sendAppNotification({
          sendToAll: false,
          sendToAdmins: true,
          idempotencyKey: `publication-request:${requestId}`,
          title,
          message,
          link: '/admin/publication-requests'
        })

      if (notificationErrors?.length || !notificationData) {
        throw new Error(
          `Unable to notify admins about publication request ${requestId}: ${notificationErrors?.[0]?.message ?? 'no result returned'}`
        )
      }

      const emailMessage = [
        message,
        `Richiedente: ${requester.name}`,
        `Email: ${requester.email}`,
        `ID richiesta: ${requestId}`
      ].join('\n')
      const { data: emailData, errors: emailErrors } = await client.queries.sendAdminEmail({
        replyTo: requester.email,
        subject: title,
        message: emailMessage
      })

      if (emailErrors?.length || !emailData?.success) {
        throw new Error(
          `Unable to email admins about publication request ${requestId}: ${emailErrors?.[0]?.message ?? emailData?.message ?? 'no successful result returned'}`
        )
      }
    } catch (error) {
      console.error('Unable to process a publication request stream record.', {
        requestId,
        sequenceNumber,
        error
      })
      batchItemFailures.push({ itemIdentifier: sequenceNumber })
    }
  }

  return { batchItemFailures }
}
