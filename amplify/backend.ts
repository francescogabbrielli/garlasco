import { defineBackend } from '@aws-amplify/backend';
import { CfnResource, Duration, Stack } from 'aws-cdk-lib';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { CfnEventSourceMapping, Function as LambdaFunction, StartingPosition } from 'aws-cdk-lib/aws-lambda';
import { Queue } from 'aws-cdk-lib/aws-sqs';
import { Rule as EventRule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction as LambdaTarget } from 'aws-cdk-lib/aws-events-targets';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { inferenceModelId } from './data/bots-defs';
import { storage } from './storage/resource';
import { generateEventFn } from './functions/generate-event/resource';
import { generateHypothesisFn } from './functions/generate-hypothesis/resource';
import { sendEmailFn } from './functions/send-email/resource';
import { authPostConfirmationFn } from './functions/auth-post-confirmation/resource';
import { getTableCountFn } from './functions/get-table-count/resource';
import { listUsersFn } from './functions/list-users/resource';
import { updateUserGroupsFn } from './functions/update-user-groups/resource';
import { reportClientErrorFn } from './functions/report-client-error/resource';
import { createBotEventFn } from './functions/create-bot-event/resource';
import { searchEventsByPersonFn } from './functions/search-events-by-person/resource';
import { sendNotificationFn } from './functions/send-notification/resource';
import { postConfirmationNotificationFn } from './functions/post-confirmation-notification/resource';
import { publicationRequestNotificationFn } from './functions/publication-request-notification/resource';
import { searchWebFn } from './functions/tavily/search-web/resource';
import { mapWebsiteFn } from './functions/tavily/map-website/resource';
import { extractWebContentFn } from './functions/tavily/extract-web/resource';
import { recordBedrockUsageFn } from './functions/record-bedrock-usage/resource';
import { configureConversationRetention } from './data/conversation-retention';

const backend = defineBackend({
  
  auth,
  data,
  storage,

  //lambdas
  generateEventFn,
  generateHypothesisFn,
  sendEmailFn,
  authPostConfirmationFn,
  getTableCountFn,
  listUsersFn,
  updateUserGroupsFn,
  reportClientErrorFn,
  createBotEventFn,
  searchEventsByPersonFn,
  sendNotificationFn,
  postConfirmationNotificationFn,
  publicationRequestNotificationFn,
  searchWebFn,
  mapWebsiteFn,
  extractWebContentFn,
  recordBedrockUsageFn,
})

const postConfirmationNotificationRule = new EventRule(
  Stack.of(backend.postConfirmationNotificationFn.resources.lambda),
  'PostConfirmationNotificationRule',
  {
    eventPattern: {
      source: ['garlasco.auth'],
      detailType: ['post-confirmation.notification'],
    },
  }
);
postConfirmationNotificationRule.addTarget(
  new LambdaTarget(backend.postConfirmationNotificationFn.resources.lambda)
);

configureConversationRetention(backend.data);

const publicationRequestsTable = backend.data.resources.tables['PublicationRequest'];
const publicationRequestNotificationStreamArn = publicationRequestsTable.tableStreamArn;
if (!publicationRequestNotificationStreamArn) {
  throw new Error('DynamoDB Streams are not enabled for the PublicationRequest table.');
}

const publicationRequestNotificationLambda =
  backend.publicationRequestNotificationFn.resources.lambda;
const publicationRequestNotificationStack = Stack.of(publicationRequestNotificationLambda);
const publicationRequestNotificationFailures = new Queue(
  publicationRequestNotificationStack,
  'PublicationRequestNotificationFailures',
  { retentionPeriod: Duration.days(14) }
);
publicationRequestNotificationLambda.addToRolePolicy(
  new PolicyStatement({
    actions: [
      'dynamodb:DescribeStream',
      'dynamodb:GetRecords',
      'dynamodb:GetShardIterator',
      'dynamodb:ListStreams',
    ],
    resources: [`${publicationRequestsTable.tableArn}/stream/*`],
  })
);
publicationRequestNotificationLambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['sqs:SendMessage'],
    resources: [publicationRequestNotificationFailures.queueArn],
  })
);

new CfnEventSourceMapping(publicationRequestNotificationStack, 'PublicationRequestNotificationStream', {
  eventSourceArn: publicationRequestNotificationStreamArn,
  functionName: publicationRequestNotificationLambda.functionArn,
  startingPosition: StartingPosition.TRIM_HORIZON,
  batchSize: 10,
  maximumRetryAttempts: 5,
  maximumRecordAgeInSeconds: 86400,
  functionResponseTypes: ['ReportBatchItemFailures'],
  filterCriteria: {
    filters: [{ pattern: JSON.stringify({ eventName: ['INSERT', 'MODIFY'] }) }],
  },
  destinationConfig: {
    onFailure: { destination: publicationRequestNotificationFailures.queueArn },
  },
});

const dailyAiUsageTable = backend.data.resources.tables['DailyAiUsage'];
for (const toolFunction of [
  backend.searchWebFn,
  backend.mapWebsiteFn,
  backend.extractWebContentFn,
  backend.generateEventFn,
  backend.generateHypothesisFn,
]) {
  dailyAiUsageTable.grant(
    toolFunction.resources.lambda,
    'dynamodb:GetItem',
    'dynamodb:UpdateItem'
  );
  toolFunction.resources.cfnResources.cfnFunction.addPropertyOverride(
    'Environment.Variables.DAILY_AI_USAGE_TABLE_NAME',
    dailyAiUsageTable.tableName
  );
}
dailyAiUsageTable.grant(
  backend.recordBedrockUsageFn.resources.lambda,
  'dynamodb:UpdateItem'
);
backend.recordBedrockUsageFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.DAILY_AI_USAGE_TABLE_NAME',
  dailyAiUsageTable.tableName
);

const dailyAiUsageTableResource = backend.data.node.findAll().find(
  (construct) =>
    construct instanceof CfnResource &&
    construct.cfnResourceType === 'Custom::AmplifyDynamoDBTable' &&
    construct.node.path.includes('/DailyAiUsage/') &&
    construct.node.path.endsWith('Table/Default/Default')
);
if (!(dailyAiUsageTableResource instanceof CfnResource)) {
  throw new Error('Could not find the daily AI usage DynamoDB table.');
}
dailyAiUsageTableResource.addPropertyOverride('timeToLiveSpecification', {
  attributeName: 'expiresAt',
  enabled: true,
});

backend.generateEventFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: [
      'bedrock:InvokeModel',
      'bedrock:InvokeModelWithResponseStream',
      'aws-marketplace:ViewSubscriptions',
      'aws-marketplace:Subscribe'
    ],
    resources: ['*'], // È consigliabile limitare la risorsa all'ARN SES in produzione
  }),
)

backend.generateHypothesisFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: [
      'bedrock:InvokeModel',
      'bedrock:InvokeModelWithResponseStream',
      'aws-marketplace:ViewSubscriptions',
      'aws-marketplace:Subscribe'
    ],
    resources: ['*'],
  }),
)

const conversationHandler = backend.data.node.findAll().find(
  (construct) => construct.node.path.endsWith(
    'AnalystConversationDirectiveLambdaStack/AnalystDefaultConversationHandler/conversationHandlerFunction'
  )
);
if (!(conversationHandler instanceof LambdaFunction)) {
  throw new Error('Could not find the analyst conversation handler Lambda.');
}

const foundationModelId = inferenceModelId.replace(/^eu\./, '');
const backendStack = Stack.of(backend.data);
conversationHandler.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
    resources: [
      backendStack.formatArn({
        service: 'bedrock',
        resource: 'inference-profile',
        resourceName: inferenceModelId,
      }),
      backendStack.formatArn({
        service: 'bedrock',
        region: '*',
        account: '',
        resource: 'foundation-model',
        resourceName: foundationModelId,
      }),
    ],
  })
);

// Aggiunge i permessi SES alla Lambda
backend.sendEmailFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: ['*'], // È consigliabile limitare la risorsa all'ARN SES in produzione
  })
)

backend.publicationRequestNotificationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: ['*'],
  })
)

backend.authPostConfirmationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: ['*'], // È consigliabile limitare la risorsa all'ARN SES in produzione
  })
)
const authPostConfirmationStack = Stack.of(backend.authPostConfirmationFn.resources.lambda);
backend.authPostConfirmationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['events:PutEvents'],
    resources: [
      `arn:${authPostConfirmationStack.partition}:events:${authPostConfirmationStack.region}:${authPostConfirmationStack.account}:event-bus/default`,
    ],
  })
)


// 1. Recupera il riferimento alla tabella DynamoDB generata dal modello 'Event'
const eventTable = backend.data.resources.tables['Event'];
// 2. Concedi alla Lambda i permessi di lettura per i metadati della tabella
eventTable.grant(backend.getTableCountFn.resources.lambda, 'dynamodb:DescribeTable');
// 3. Inietta il nome REALE nel environment della Lambda usando la chiave che preferisci
backend.getTableCountFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.EVENT_TABLE_NAME',
  eventTable.tableName
)

// 4. Grant Cognito permissions to user management Lambdas
const userPoolArn = backend.auth.resources.userPool.userPoolArn;

backend.listUsersFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:ListUsers', 'cognito-idp:ListUsersInGroup'],
    resources: [userPoolArn],
  })
)

backend.updateUserGroupsFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminRemoveUserFromGroup', 'cognito-idp:AdminUserGlobalSignOut'],
    resources: [userPoolArn],
  })
)
backend.updateUserGroupsFn.resources.lambda.addToRolePolicy(  
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: ['*'], // È consigliabile limitare la risorsa all'ARN SES in produzione
  })
)

backend.sendNotificationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:ListUsersInGroup'],
    resources: [userPoolArn],
  })
)
backend.postConfirmationNotificationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:ListUsersInGroup'],
    resources: [userPoolArn],
  })
)
backend.publicationRequestNotificationFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:ListUsers'],
    resources: [userPoolArn],
  })
)

// 5. Inject the User Pool ID into Lambdas
const userPoolId = backend.auth.resources.userPool.userPoolId;
backend.listUsersFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.AUTH_USERPOOL_ID',
  userPoolId
);
backend.updateUserGroupsFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.AUTH_USERPOOL_ID',
  userPoolId
)
backend.sendNotificationFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.AUTH_USERPOOL_ID',
  userPoolId
)
backend.publicationRequestNotificationFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.AUTH_USERPOOL_ID',
  userPoolId
)
backend.postConfirmationNotificationFn.resources.cfnResources.cfnFunction.addPropertyOverride(
  'Environment.Variables.AUTH_USERPOOL_ID',
  userPoolId
)
// Permetti alla Lambda di invocare l'API GraphQL
backend.data.resources.graphqlApi.grantQuery(backend.searchEventsByPersonFn.resources.lambda)
backend.data.resources.graphqlApi.grantQuery(backend.createBotEventFn.resources.lambda)
backend.data.resources.graphqlApi.grantMutation(backend.createBotEventFn.resources.lambda)
backend.data.resources.graphqlApi.grantMutation(
  backend.publicationRequestNotificationFn.resources.lambda,
  'sendAppNotification'
)
backend.data.resources.graphqlApi.grantQuery(
  backend.publicationRequestNotificationFn.resources.lambda,
  'sendAdminEmail'
)
backend.data.resources.graphqlApi.grantQuery(
  backend.publicationRequestNotificationFn.resources.lambda,
  'sendEmail'
)