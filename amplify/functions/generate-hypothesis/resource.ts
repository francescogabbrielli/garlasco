import { defineFunction, secret } from '@aws-amplify/backend';

export const generateHypothesisFn = defineFunction({
  name: 'generate-hypothesis',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  resourceGroupName: 'data',
  logging: { retention: '1 month' },
  environment: {
    TAVILY_API_KEY: secret('TAVILY_API_KEY'),
  },
});
