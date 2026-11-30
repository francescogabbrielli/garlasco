import { env } from 'process';
import { type BotError, BotServiceError } from '../../data/bots';
import { incrementDailyAiUsage } from '../../utils/daily-ai-usage';

type TavilyEndpoint = 'search' | 'crawl' | 'map' | 'extract';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function resultCount(response: unknown): number {
  if (!isRecord(response) || !Array.isArray(response['results'])) return 0;
  return response['results'].length;
}

export function calculateTavilyCredits(
  path: TavilyEndpoint,
  body: unknown,
  response: unknown
): number {
  const request = isRecord(body) ? body : {};

  if (path === 'search') {
    return request['search_depth'] === 'advanced' ? 2 : 1;
  }

  const successfulResults = resultCount(response);
  if (path === 'extract') {
    return successfulResults * (request['extract_depth'] === 'advanced' ? 0.4 : 0.2);
  }
  if (path === 'map') {
    return successfulResults * (request['instructions'] ? 0.2 : 0.1);
  }

  const mappingCredits = successfulResults * (request['instructions'] ? 0.2 : 0.1);
  const extractionCredits = successfulResults *
    (request['extract_depth'] === 'advanced' ? 0.4 : 0.2);
  return mappingCredits + extractionCredits;
}

export function classifyTavilyError(status: number): BotError {
  switch (status) {
    case 429:
      return {
        source: 'TAVILY',
        code: 'TAVILY_RATE_LIMITED',
        message: 'Il servizio web è temporaneamente al limite.',
        retryable: true
      };

    case 432:
    case 433:
      return {
        source: 'TAVILY',
        code: 'TAVILY_QUOTA_EXCEEDED',
        message: 'La quota del servizio di ricerca web è esaurita.',
        retryable: false
      };

    case 401:
    case 403:
      return {
        source: 'TAVILY',
        code: 'TAVILY_ACCESS_DENIED',
        message: 'Il servizio di ricerca web non è disponibile.',
        retryable: false
      };

    default:
      return {
        source: 'TAVILY',
        code: 'TAVILY_REQUEST_FAILED',
        message: 'Impossibile completare la richiesta web.',
        retryable: status >= 500
      };
  }
}

export async function requestTavily(
  path: TavilyEndpoint,
  body: unknown,
  context: any,
  userId?: string
): Promise<unknown> {
  let response: Response

  try {
    response = await fetch(`https://api.tavily.com/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env['TAVILY_API_KEY']}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(path === 'search' ? 20_000 : path === 'map' ? 90_000 : 45_000),
      body: JSON.stringify(body)
    })
  } catch (cause) {
    const timeout =
      cause instanceof Error &&
      (cause.name === 'TimeoutError' || cause.name === 'AbortError')

    throw new BotServiceError({
      source: 'TAVILY',
      code: timeout ? 'TAVILY_TIMEOUT' : 'TAVILY_NETWORK_ERROR',
      message: timeout ? 'Richiesta web scaduta (ha richiesto troppo tempo).' : 'Impossibile contattare il servizio web.',
      retryable: true
    })
  }

  if (!response.ok) {
    console.warn('Tavily request rejected', {
      httpStatus: response.status,
      lambdaRequestId: context.awsRequestId
    })
    throw new BotServiceError(classifyTavilyError(response.status))
  }

  let data: unknown;
  try {
    data = await response.json() as unknown;
  } catch (cause) {
    console.error('Errore nel parsing della risposta Tavily:', cause)
    throw new BotServiceError({
      source: 'TAVILY',
      code: 'TAVILY_INVALID_RESPONSE',
      message: 'Impossibile interpretare la risposta del servizio web.',
      retryable: true
    })
  }

  const credits = calculateTavilyCredits(path, body, data);
  if (credits > 0) {
    try {
      if (!userId) throw new Error('Authenticated user identity is required.');
      await incrementDailyAiUsage(userId, credits);
    } catch (cause) {
      console.error('Failed to record Tavily usage', {
        lambdaRequestId: context.awsRequestId,
        cause,
      });
      throw new BotServiceError({
        source: 'APPLICATION',
        code: 'AI_USAGE_RECORD_FAILED',
        message: 'Impossibile registrare l’utilizzo del servizio web.',
        retryable: true
      });
    }
  }

  return data;
}
