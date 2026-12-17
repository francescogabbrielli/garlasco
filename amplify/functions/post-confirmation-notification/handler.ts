import type { EventBridgeHandler } from 'aws-lambda';
import { createNotification, findRecipients } from '../send-notification/handler';
import { getDataClient } from '../../utils/data-client';

type NotificationDetail = {
  title: string;
  message: string;
  link: string;
};

export const handler: EventBridgeHandler<
  'post-confirmation.notification',
  NotificationDetail,
  void
> = async event => {
  const { title, message, link } = event.detail;
  const recipients = await findRecipients(undefined, ['Admin']);
  const client = await getDataClient();
  const createdOn = event.time;
  const batchSize = 10;

  for (let index = 0; index < recipients.length; index += batchSize) {
    const batch = recipients.slice(index, index + batchSize);
    await Promise.all(batch.map(recipient =>
      createNotification(
        client,
        recipient,
        title,
        message,
        link,
        createdOn,
        `post-confirmation:${event.id}`
      )
    ));
  }
};
