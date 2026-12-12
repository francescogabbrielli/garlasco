import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { BotServiceError } from '../../data/bots';
import { assertDailyAiUsageBelowLimit, incrementDailyAiUsage } from '../../utils/daily-ai-usage';
import { isTavilySearchResponse, requestTavily } from '../tavily/tavily-utils';

const MODEL_ID = 'global.anthropic.claude-haiku-4-5-20251001-v1:0';

const bedrock = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
});

const SYSTEM_PROMPT =
  'Sei un investigatore scrupoloso che aiuta a formulare ipotesi relative al delitto di Garlasco. ' +
  'Usa il contesto dell’evento, la richiesta dell’utente e i risultati della ricerca web. ' +
  'Un’ipotesi è una ricostruzione da verificare, non un fatto accertato: distingui chiaramente le deduzioni dai fatti documentati e non attribuire responsabilità come certe. ' +
  'Non inventare elementi fattuali o fonti. La startDate deve essere una data e ora ISO 8601 con timezone CET; usa la data dell’evento se pertinente. ' +
  'Le coordinate devono essere espresse in gradi decimali con sei cifre decimali; radius è espresso in metri, zero per una posizione precisa, altrimenti una stima del raggio. ' +
  'Inserisci endDate e endPosition solo se sono supportate dal contesto. Includi nelle sources solo fonti pertinenti ai fatti citati.'
  ;

const coordinates = {
  type: 'object',
  properties: {
    latitude: { type: 'number' },
    longitude: { type: 'number' },
    radius: { type: 'number', description: 'meters' },
  },
  required: ['latitude', 'longitude', 'radius'],
};

const HYPOTHESIS_TOOL = {
  name: 'save_hypothesis',
  description: 'Return the generated hypothesis',
  inputSchema: {
    json: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        startDate: { type: 'string', description: 'ISO 8601 date-time' },
        endDate: { type: 'string', description: 'ISO 8601 date-time when supported' },
        startPosition: coordinates,
        endPosition: coordinates,
        sources: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'description', 'startDate', 'sources'],
    },
  },
};

interface GenerationEvent {
  arguments: {
    description: string;
    eventName: string;
    eventDescription: string;
    eventStartDate: string;
  };
  identity?: { sub?: unknown };
}

export const handler = async (
  event: GenerationEvent,
  context: { awsRequestId: string }
) => {
  const { description, eventName, eventDescription, eventStartDate } = event.arguments;
  const response = await requestTavily('search', {
    query: `${eventName} delitto Garlasco ${description}`,
    search_depth: 'basic',
    max_results: 6,
  }, context, typeof event.identity?.sub === 'string' ? event.identity.sub : undefined);
  const userId = typeof event.identity?.sub === 'string' ? event.identity.sub : '';
  await assertDailyAiUsageBelowLimit(userId);
  if (!isTavilySearchResponse(response)) {
    throw new BotServiceError({
      source: 'TAVILY',
      code: 'TAVILY_INVALID_RESPONSE',
      message: 'La risposta del servizio di ricerca web non rispetta il formato atteso.',
      retryable: true,
    });
  }
  const results = response.results;
  const sources = results
    .map((result, index) => `[${index + 1}] ${result.title} (${result.url})\n${result.content}`)
    .join('\n\n');

  const out = await bedrock.send(new ConverseCommand({
    modelId: MODEL_ID,
    system: [{ text: SYSTEM_PROMPT }],
    messages: [{
      role: 'user',
      content: [{
        text:
          `Evento: ${eventName}\n` +
          `Descrizione dell’evento: ${eventDescription}\n` +
          `Data dell’evento: ${eventStartDate}\n` +
          `Richiesta: ${description}\n\n` +
          `Risultati della ricerca web:\n${sources || '(nessuno)'}`,
      }],
    }],
    toolConfig: {
      tools: [{ toolSpec: HYPOTHESIS_TOOL as never }],
      toolChoice: { tool: { name: HYPOTHESIS_TOOL.name } },
    },
  }));

  if (!out.usage?.outputTokens) throw new Error('The model returned no output token usage');
  await incrementDailyAiUsage(userId, out.usage.outputTokens / 1000);
  const block = out.output?.message?.content?.find((content) => content.toolUse);
  if (!block?.toolUse?.input) throw new Error('The model returned no hypothesis');
  return block.toolUse.input;
};
