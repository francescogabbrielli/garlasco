import { defineFunction } from '@aws-amplify/backend';

export const postConfirmationNotificationFn = defineFunction({
  name: 'post-confirmation-notification',
  entry: './handler.ts',
  resourceGroupName: 'data',
  logging: { retention: '1 month' }
});
