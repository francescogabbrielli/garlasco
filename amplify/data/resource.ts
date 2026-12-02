import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { 
  Coordinates, EventType, PersonType, Person, DailyAiUsage, Event, EventPerson, EventRelated,
  Hypothesis, HypothesisPerson, HypothesisPublished, HypothesisPublishedPerson, PublicationRequest, RequestStatus 
} from './models';
import { 
  searchWeb, mapWebsite, extractWebContent,
  WebSearchResult, WebSearchResponse, 
  // WebsiteCrawlPage, WebsiteCrawlResponse, 
  WebsiteMapResponse 
} from './tavily';
import { analyst, detective, researcher } from './bots-defs';
import { generateEventFn } from '../functions/generate-event/resource';
import { sendEmailFn } from '../functions/send-email/resource';
import { getTableCountFn } from '../functions/get-table-count/resource';
import { listUsersFn } from '../functions/list-users/resource';
import { updateUserGroupsFn } from '../functions/update-user-groups/resource';
import { reportClientErrorFn } from '../functions/report-client-error/resource';
import { createBotEventFn } from '../functions/create-bot-event/resource';
import { searchEventsByPersonFn } from '../functions/search-events-by-person/resource';
import { sendNotificationFn } from '../functions/send-notification/resource';
import { publicationRequestNotificationFn } from '../functions/publication-request-notification/resource';
import { recordBedrockUsageFn } from '../functions/record-bedrock-usage/resource';
import { AppNotification } from './models';

const BotEventCreated = a.customType({
  id: a.id().required(),
  owner: a.string().required(),
  name: a.string().required(),
  linkedPeople: a.integer().required()
})

const NotificationDispatchResult = a.customType({
  sent: a.integer().required()
})

const sendAppNotification = a.mutation()
  .arguments({
    recipientId: a.string(),
    sendToAll: a.boolean().required(),
    sendToAdmins: a.boolean(),
    idempotencyKey: a.string(),
    title: a.string().required(),
    message: a.string().required(),
    link: a.string()
  })
  .returns(a.ref('NotificationDispatchResult'))
  .handler(a.handler.function(sendNotificationFn))
  .authorization(allow => allow.authenticated())

const createBotEvent = a.query()
  .arguments({
    botDefinition: a.id().required(),
    type: a.string().required(),
    name: a.string().required(),
    description: a.string().required(),
    startDate: a.string().required(),
    endDate: a.string(),
    startPosition: a.ref('Coordinates'),
    endPosition: a.ref('Coordinates'),
    actors: a.json().required(),
    sources: a.json(),
  })
  .returns(a.ref('BotEventCreated'))
  .handler(a.handler.function(createBotEventFn))
  .authorization(allow => allow.groups(['Member', 'Editor', 'Admin']))

const PersonEventSearchItem = a.customType({
  eventId: a.id().required(),
  role: a.string().required(),
  owner: a.string(),
  type: a.ref('EventType'),
  name: a.string(),
  description: a.string(),
  startDate: a.datetime(),
  endDate: a.datetime(),
  startPosition: a.ref('Coordinates'),
  endPosition: a.ref('Coordinates'),
  sources: a.string().array()
})

const PersonEventSearchResult = a.customType({
  events: a.ref('PersonEventSearchItem').array().required(),
  nextToken: a.string()
})

const EventStartDateRangeInput = a.customType({
  from: a.string().required(),
  to: a.string().required()
})

const searchEventsByPerson = a.query()
  .arguments({
    personId: a.id().required(),
    eventStartDate: a.ref('EventStartDateRangeInput'),
    limit: a.integer(),
    nextToken: a.string()
  })
  .returns(a.ref('PersonEventSearchResult'))
  .handler(a.handler.function(searchEventsByPersonFn))
  .authorization(allow => allow.groups(['Member', 'Editor', 'Admin']))

// AI generation can't return required AWSDateTime fields, so dates are ISO 8601 strings
const GeneratedEvent = a.customType({
  type: a.ref('EventType').required(),
  name: a.string().required(),
  description: a.string().required(),
  startDate: a.string().required(),
  startPosition: a.ref('Coordinates'),
  sources: a.string().required().array(),
})

const generateEvent = a.query()
  .arguments({
    description: a.string().required(),
  })
  .returns(a.ref('GeneratedEvent'))
  .handler(a.handler.function(generateEventFn))
  .authorization((allow) => allow.authenticated())

const EmailResponse = a.customType({
  success: a.boolean(),
  message: a.string(),
})

const sendEmail = a
    .query()
    .arguments({
      to: a.string(),
      replyTo: a.string(),
      subject: a.string().required(),
      message: a.string().required(),
      operation: a.string()
    })
    .returns(a.ref('EmailResponse'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(sendEmailFn))

const sendAdminEmail = a
    .query()
    .arguments({
      replyTo: a.string().required(),
      subject: a.string().required(),
      message: a.string().required(),
      operation: a.string()
    })
    .returns(a.ref('EmailResponse'))
    .authorization((allow) => [allow.guest()])
    .handler(a.handler.function(sendEmailFn))

const getTableCount = a.query()
  .returns(a.integer())
  .handler(a.handler.function(getTableCountFn))
  .authorization(allow => [allow.guest(), allow.authenticated()])

const reportClientError = a.mutation()
  .arguments({
    fingerprint: a.string().required(),
    message: a.string().required(),
    stack: a.string(),
    url: a.string(),
    count: a.integer().required(),
    occurredAt: a.datetime().required(),
    lastOccurredAt: a.datetime().required()
  })
  .returns(a.boolean())
  .handler(a.handler.function(reportClientErrorFn))
  .authorization(allow => allow.authenticated())

const addEstimatedBedrockOutputTokens = a.mutation()
  .arguments({
    estimatedTokens: a.integer().required(),
  })
  .returns(a.boolean())
  .handler(a.handler.function(recordBedrockUsageFn))
  .authorization(allow => allow.authenticated())

// ---- Cognito user management (Admin only) ----

const CognitoUser = a.customType({
  username: a.string().required(),
  sub: a.string(),
  email: a.string(),
  givenName: a.string(),
  familyName: a.string(),
  status: a.string(),
  enabled: a.boolean(),
  groups: a.string().array(),
})

const listUsers = a.query()
  .returns(a.ref('CognitoUser').array())
  .handler(a.handler.function(listUsersFn))
  .authorization((allow) => allow.group('Admin'))

const updateUserGroups = a.mutation()
  .arguments({
    name: a.string().required(),
    surname: a.string().required(),
    email: a.string().required(),
    username: a.string().required(),
    group: a.string().required(),
    action: a.string().required(),
  })
  .returns(a.boolean())
  .handler(a.handler.function(updateUserGroupsFn))
  .authorization((allow) => allow.group('Admin'))

const schema = a.schema({
  
  Coordinates,
  EventType,
  PersonType,
  Person,
  DailyAiUsage,
  Event,
  EventPerson,
  EventRelated,

  Hypothesis,
  HypothesisPerson,
  HypothesisPublished,
  HypothesisPublishedPerson,
  PublicationRequest,
  RequestStatus,
  AppNotification,

  getTableCount,

  NotificationDispatchResult,
  sendAppNotification,
  reportClientError,
  addEstimatedBedrockOutputTokens,
  BotEventCreated,
  createBotEvent,
  PersonEventSearchItem,
  PersonEventSearchResult,
  EventStartDateRangeInput,
  searchEventsByPerson,

  CognitoUser,
  listUsers,
  updateUserGroups,
  
  GeneratedEvent,
  generateEvent,

  EmailResponse,
  sendEmail,
  sendAdminEmail,
  
  WebSearchResult,
  WebSearchResponse,
  searchWeb,
  // WebsiteCrawlPage,
  // WebsiteCrawlResponse,
  // crawlWebsite,
  WebsiteMapResponse,
  mapWebsite,
  extractWebContent,

  analyst,
  researcher,
  detective
}).authorization(allow => [
  allow.resource(createBotEventFn).to(['query', 'mutate']),
  allow.resource(searchEventsByPersonFn).to(['query']),
  allow.resource(sendNotificationFn).to(['mutate']),
  allow.resource(publicationRequestNotificationFn).to(['query', 'mutate'])
]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
    apiKeyAuthorizationMode: {
      expiresInDays: 30,
    },
  },
});

/*== STEP 2 ===============================================================
Go to your frontend source code. From your client-side code, generate a
Data client to make CRUDL requests to your table. (THIS SNIPPET WILL ONLY
WORK IN THE FRONTEND CODE FILE.)

Using JavaScript or Next.js React Server Components, Middleware, Server 
Actions or Pages Router? Review how to generate Data clients for those use
cases: https://docs.amplify.aws/gen2/build-a-backend/data/connect-to-API/
=========================================================================*/

/*
"use client"
import { generateClient } from "aws-amplify/data";
import type { Schema } from "@/amplify/data/resource";

const client = generateClient<Schema>() // use this Data client for CRUDL requests
*/

/*== STEP 3 ===============================================================
Fetch records from the database and use them in your frontend component.
(THIS SNIPPET WILL ONLY WORK IN THE FRONTEND CODE FILE.)
=========================================================================*/

/* For example, in a React component, you can use this snippet in your
  function's RETURN statement */
// const { data: todos } = await client.models.Todo.list()

// return <ul>{todos.map(todo => <li key={todo.id}>{todo.content}</li>)}</ul>
