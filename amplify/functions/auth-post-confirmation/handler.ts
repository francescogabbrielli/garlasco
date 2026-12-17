import type { PostConfirmationTriggerHandler } from 'aws-lambda';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { sendEmail, loadEmailBody } from '../../utils/mailer';

const eventBridge = new EventBridgeClient({});

export const handler: PostConfirmationTriggerHandler = async (event) => {
 
    const pkg = await import("../../package.json")

    const attrs = event.request.userAttributes

    const adminTitle = 'Richiesta nuova registrazione al sito!'
    
    try {
        
        const email = `${attrs.given_name} ${attrs.family_name} <${attrs.email}>`

        await sendEmail(
            email,
            undefined,
            "Benvenuti!",
            await loadEmailBody('registration', {
                email,
                siteTitle: pkg.displayName, 
                website: pkg.website,
                salutation: attrs.given_name
            }),
            {
                operation: adminTitle,
                message: `
                    <p>${attrs.given_name} ${attrs.family_name} <a href="mailto:${attrs.email}">${attrs.email}</a> ha effettuato la registrazione.</p>
                    <p><b>Motivo</b>: ${attrs['custom:reason']}</p>
                    <p><a href="${pkg.website}admin/users" target="_blank">Vai alla gestione utenti</a></p>
                `
            }
        )

    } catch (error) {

        console.error("Errore nell'invocazione della lambda sendMail nel trigger auth-post-confirmation:", error)

    } finally {

        try {
            const result = await eventBridge.send(new PutEventsCommand({
                Entries: [{
                    Source: 'garlasco.auth',
                    DetailType: 'post-confirmation.notification',
                    Detail: JSON.stringify({
                        title: adminTitle,
                        message: `${attrs.given_name} ${attrs.family_name} ha appena effettuato la registrazione: ${attrs['custom:reason']}`,
                        link: '/admin/users'
                    }),
                    EventBusName: 'default'
                }]
            }));

            if (result.FailedEntryCount) {
                const failedEntry = result.Entries?.find(entry => entry.ErrorCode);
                throw new Error(
                    `EventBridge rejected the post-confirmation notification: ${failedEntry?.ErrorMessage ?? 'unknown error'}`
                );
            }
        } catch (error) {
            console.error("Error while publishing admin notification event", error)
        }
    }

    return event
}