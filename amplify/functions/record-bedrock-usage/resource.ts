import { defineFunction } from '@aws-amplify/backend';

export const recordBedrockUsageFn = defineFunction({
  name: 'record-bedrock-usage',
  entry: './handler.ts',
  resourceGroupName: 'data',
  logging: { retention: '1 month' }
});
