import { a } from "@aws-amplify/backend";
import { generateEventFn } from '../functions/generate-event/resource';
import { generateHypothesisFn } from '../functions/generate-hypothesis/resource';

// AI generation can't return required AWSDateTime fields, so dates are ISO 8601 strings
export const GeneratedEvent = a.customType({
  type: a.ref('EventType').required(),
  name: a.string().required(),
  description: a.string().required(),
  startDate: a.string().required(),
  startPosition: a.ref('Coordinates'),
  sources: a.string().required().array(),
})

export const generateEvent = a.query()
  .arguments({
    description: a.string().required(),
  })
  .returns(a.ref('GeneratedEvent'))
  .handler(a.handler.function(generateEventFn))
  .authorization((allow) => allow.authenticated())

export const GeneratedHypothesis = a.customType({
  name: a.string().required(),
  description: a.string().required(),
  startDate: a.string().required(),
  endDate: a.string(),
  startPosition: a.ref('Coordinates'),
  endPosition: a.ref('Coordinates'),
  sources: a.string().required().array(),
})

export const generateHypothesis = a.query()
  .arguments({
    description: a.string().required(),
    eventName: a.string().required(),
    eventDescription: a.string().required(),
    eventStartDate: a.string().required(),
  })
  .returns(a.ref('GeneratedHypothesis'))
  .handler(a.handler.function(generateHypothesisFn))
  .authorization((allow) => allow.authenticated())
