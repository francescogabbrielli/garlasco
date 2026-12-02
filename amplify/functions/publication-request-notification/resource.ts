import { defineFunction } from '@aws-amplify/backend';

export const publicationRequestNotificationFn = defineFunction({
  name: 'publication-request-notification',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 30,
  logging: { retention: '1 month' }
});
