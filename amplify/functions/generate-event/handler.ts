import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { BotServiceError } from '../../data/bots';
import { EVENT_TYPES } from '../../data/enums';
import { assertDailyAiUsageBelowLimit, incrementDailyAiUsage } from '../../utils/daily-ai-usage';
import { isTavilySearchResponse, requestTavily } from '../tavily/tavily-utils';

const MODEL_ID = 'global.anthropic.claude-haiku-4-5-20251001-v1:0';

const bedrock = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
});

const SYSTEM_PROMPT =
  'Sei un detective scrupoloso che genera eventi relativi al \'delitto di Garlasco\'. ' +
  'Basati sui risultati della ricerca web forniti e sulla descrizione dell\'utente. ' +
  'Non inventare fatti: quando un dettaglio è sconosciuto, fai la scelta meglio supportata dalle fonti. ' +
  'La startDate (e endDate) devono essere stringhe ISO 8601, timezone CET. Il type deve essere ESATTAMENTE (rispettando le maiuscole) uno dei seguenti tipi di evento: ' + EVENT_TYPES.join(', ') + '. ' +
  'In start_postition e endPosition, latitude e longitude devono essere espresse in gradi decimali con sei cifre decimali; startPosition è obbligatoria solo per eventi di tipo "Fatto"; ' +
  'radius è 0 se si tratta di una location precisa, altrimenti il raggio approssimativo in metri della località citata e in questo caso latitude e longitude si riferiscono al centro della viewport, non al bounding box. ' +
  'Se si tratta di una testimonianza (type "Testimonianza") o deposizione (type deve essere "Indagine") indica la data e il luogo della testimonianza e non dell\'evento testimoniato. ' +
  'Inoltre, includi se possibile le fonti (sources) utilizzate per generare l\'evento, solo se strettamente correlate al caso, come URL dei siti web o video/podcast'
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

const EVENT_TOOL = {
  name: 'save_event',
  description: 'Return the generated event',
  inputSchema: {
    json: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: [...EVENT_TYPES] },
        name: { type: 'string' },
        description: { type: 'string' },
        startDate: { type: 'string', description: 'ISO 8601 date-time' },
        startPosition: coordinates,
        sources: { type: 'array', items: { type: 'string' } }
      },
      required: ['type', 'name', 'description', 'startDate', 'sources'],
    },
  },
};

export const handler = async (
  event: {
    arguments: { description: string };
    identity?: { sub?: unknown };
  },
  context: { awsRequestId: string }
) => {
  const description = event.arguments.description;
  const response = await requestTavily('search', {
    query: description,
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
    .map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.content}`)
    .join('\n\n');

  const out = await bedrock.send(new ConverseCommand({
    modelId: MODEL_ID,
    system: [{ text: SYSTEM_PROMPT }],
    messages: [{
      role: 'user',
      content: [{ text: `Description: ${description}\n\nWeb search results:\n${sources || '(none)'}` }],
    }],
    toolConfig: {
      tools: [{ toolSpec: EVENT_TOOL as never }],
      toolChoice: { tool: { name: EVENT_TOOL.name } },
    },
  }));

  if (!out.usage?.outputTokens) throw new Error('The model returned no output token usage');
  await incrementDailyAiUsage(userId, out.usage.outputTokens / 1000);
  const block = out.output?.message?.content?.find((c) => c.toolUse);
  if (!block?.toolUse?.input) throw new Error('The model returned no event');
  return block.toolUse.input;
};
