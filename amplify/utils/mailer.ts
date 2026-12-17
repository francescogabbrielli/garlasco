import { SendEmailCommand, SESClient } from "@aws-sdk/client-ses";
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from 'process';

const s3Client = new S3Client();

const sesClient = new SESClient({ region: env.AWS_REGION })

const EMAIL_PATTERN = /^(.*?)\s*<([^<>]+)>$/

async function streamToString(stream: any): Promise<string> {
    return new Promise((resolve, reject) => {
        const chunks: any[] = [];
        stream.on("data", (chunk: any) => chunks.push(chunk));
        stream.on("error", reject);
        stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    });
}

/** TODO: IMPLEMENT IN PLACE OF NAMED PARAMETERS */
export interface EmailData {
    to?: string,
    replyTo?: string,
    subject: string,
    body: string,
    adminData?: AdminData
}

export interface AdminData {
    operation: string
    message?: string
}

export async function loadEmailBody(template: string, params: Record<string, string>) {

    const s3command = new GetObjectCommand({
        Bucket: env.TEMPLATES_BUCKET_NAME,
        Key: `mail/${template}.html`
    });

    const email = params['email']
    if (!email)
        throw new Error("Email should be specified as a parameter when loading template '" + template + "'")
    
    const matchEmail = email.match(EMAIL_PATTERN)
    const s3response = await s3Client.send(s3command)
    let body = await streamToString(s3response.Body)
    params['salutation'] = params['salutation'] || (matchEmail ? matchEmail[1].trim() : email)
    params['email'] = matchEmail ? matchEmail[2].trim() : email
    for(const key in params)
        body = body.replaceAll('${' + key+ '}', params[key])
    return body
}

function isSameEmail(email1: string, email2: string) {
    const match1 = email1.trim().match(EMAIL_PATTERN)
    const match2 = email2.trim().match(EMAIL_PATTERN)
    if (match1) email1 = match1[2]
    if (match2) email2 = match2[2]
    return email1.trim().toLowerCase() === email2.trim().toLowerCase()
}

export async function sendEmail(to: string | undefined, replyTo: string | undefined, subject: string, body: string, adminData: AdminData | null = null) {
    const pkg = await import("../package.json")
    const adminEmail = `${pkg.displayName} <${pkg.author.email}>`

    if (!to || isSameEmail(to, adminEmail)) {
        if (!replyTo)
            throw new Error("Reply-to address is required when sending to the admin email!");
        return sendEmailInternal(adminEmail, replyTo, subject, body)
            .then(() => loadEmailBody('request', {
                email: replyTo, 
                siteTitle: pkg.displayName,
                website: pkg.website
            }))
            .then((requestBody) => sendEmailInternal(replyTo, undefined, "La tua richiesta è stata ricevuta [" + subject + "]", requestBody))
    }

    if (!adminData) {
        return sendEmailInternal(to, replyTo, subject, body)
    }

    const adminMessage = adminData.message || `L'utente ${to} ha effettuato l'operazione '${adminData.operation}'`

    return sendEmailInternal(to, replyTo, subject, body)
        .then(() => sendEmailInternal(adminEmail, undefined, adminData.operation, adminMessage))
        .catch(async (e) => {
            console.error(`Errore nell'invio dell'email a '${to}' per l'operazione '${adminData.operation}':`, e)
            return sendEmailInternal(adminEmail, undefined, adminData.operation + ' (errore invio mail)', adminMessage)
                .catch(e => {throw e})
        })

}

async function sendEmailInternal(to: string, replyTo: string | undefined, subject: string, body: string) {

    const pkg = await import("../package.json")
    const email = `${pkg.displayName} <${pkg.author.email}>`
    const isHTML = body.trim().startsWith('<')
    const command = new SendEmailCommand({
        Source: email.replace('@', '@mail.'),
        Destination: {
            ToAddresses: [to],
        },
        ReplyToAddresses: replyTo ? [replyTo] : [email],
        Message: {
            Subject: { 
                Charset: "UTF-8",
                Data: subject 
            },
            Body: {
                Html: isHTML ? { 
                    Charset: "UTF-8",
                    Data: body 
                } : undefined,
                Text: !isHTML ? { 
                    Charset: "UTF-8",
                    Data: body 
                } : {
                    Charset: "UTF-8",
                    //strip body of HTML tags for plain text version
                    Data: body.replace(/<[^>]*>/g, '')
                },
            },
        },
    })

    console.log(`Invio email to`, to)

    return sesClient.send(command)

}