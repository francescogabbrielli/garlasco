import { defineFunction } from '@aws-amplify/backend';

export const sendNotificationFn = defineFunction({
  name: 'send-app-notification',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 30,
  logging: { retention: '1 month' }
});
