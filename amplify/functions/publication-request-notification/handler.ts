import { env } from 'process';
import type { DynamoDBStreamHandler } from 'aws-lambda';
import { CognitoIdentityProviderClient, ListUsersCommand} from '@aws-sdk/client-cognito-identity-provider';
import { loadEmailBody, sendEmail } from '../../utils/mailer';

import { getDataClient } from '../../utils/data-client';

const cognito = new CognitoIdentityProviderClient({})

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

    const pkg = await import('../../package.json');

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
            link: '/analysis/' + (newImage?.hypothesisId?.S || '')
          })

        if (notificationErrors?.length || !notificationData) {
          throw new Error(`Unable to notify requester about publication request ${requestId}: ${notificationErrors?.[0]?.message ?? 'no result returned'}`)
        }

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

        await sendEmail(
          requester.email,
          undefined,
          title,
          emailMessage
        )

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
          link: `/admin/publication-requests/${requestId}`
        })

      if (notificationErrors?.length || !notificationData) {
        throw new Error(
          `Unable to notify admins about publication request ${requestId}: ${notificationErrors?.[0]?.message ?? 'no result returned'}`
        )
      }

      const emailMessage = 
        `<p>${message}</p>` +
        "<pre>" +
        `<p>Richiedente: ${requester.name}</p>` +
        `<p>Email: ${requester.email}</p>` +
        `<p>ID richiesta: <a href="${pkg.website}admin/publication-requests/${requestId}" target="_blank">${requestId}</a></p>` +
        "</pre>"
    
      await sendEmail(undefined, requester.email, title, emailMessage)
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
