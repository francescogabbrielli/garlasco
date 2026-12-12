import { env } from 'process';
import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { MAX_USER_AI_USAGE } from '../data/constants';
import { BotServiceError } from '../data/bots';

const dynamodb = new DynamoDBClient({});
const usageRetentionSeconds = 35 * 24 * 60 * 60;

function dailyAiLimitError(): BotServiceError {
  return new BotServiceError({
    source: 'APPLICATION',
    code: 'DAILY_AI_LIMIT_REACHED',
    message: 'Hai raggiunto il limite giornaliero di crediti AI.',
    retryable: false,
  });
}

export async function assertDailyAiUsageBelowLimit(userId: string): Promise<void> {
  const tableName = env['DAILY_AI_USAGE_TABLE_NAME'];
  if (!tableName) throw new Error('Daily AI usage table is not configured.');
  if (!userId) throw new Error('Authenticated user identity is required.');

  const result = await dynamodb.send(new GetItemCommand({
    TableName: tableName,
    Key: { id: { S: `${userId}#${new Date().toISOString().slice(0, 10)}` } },
    ConsistentRead: true,
    ProjectionExpression: '#credits',
    ExpressionAttributeNames: { '#credits': 'credits' },
  }));
  const credits = Number(result.Item?.['credits']?.N ?? '0');
  if (!Number.isFinite(credits) || credits >= MAX_USER_AI_USAGE) {
    throw dailyAiLimitError();
  }
}

export async function incrementDailyAiUsage(
  userId: string,
  credits: number
): Promise<void> {
  const tableName = env['DAILY_AI_USAGE_TABLE_NAME'];
  if (!tableName) throw new Error('Daily AI usage table is not configured.');
  if (!userId) throw new Error('Authenticated user identity is required.');

  if (!Number.isFinite(credits) || credits <= 0) {
    throw new Error('Invalid daily AI credit increment.');
  }
  const creditIncrement = Number(credits.toFixed(3));
  if (creditIncrement > MAX_USER_AI_USAGE) throw dailyAiLimitError();

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const nowIso = now.toISOString();
  const expiresAt = Math.floor(now.getTime() / 1000) + usageRetentionSeconds;

  try {
    await dynamodb.send(new UpdateItemCommand({
      TableName: tableName,
      Key: { id: { S: `${userId}#${date}` } },
      UpdateExpression:
        'SET #owner = if_not_exists(#owner, :owner), ' +
        '#date = if_not_exists(#date, :date), ' +
        '#createdAt = if_not_exists(#createdAt, :now), ' +
        '#updatedAt = :now, #expiresAt = :expiresAt, ' +
        '#typename = if_not_exists(#typename, :typename), ' +
        '#credits = if_not_exists(#credits, :zero) + :credits',
      ConditionExpression:
        'attribute_not_exists(#credits) OR #credits <= :maxCredits',
      ExpressionAttributeNames: {
        '#owner': 'owner',
        '#date': 'date',
        '#createdAt': 'createdAt',
        '#updatedAt': 'updatedAt',
        '#expiresAt': 'expiresAt',
        '#typename': '__typename',
        '#credits': 'credits',
      },
      ExpressionAttributeValues: {
        ':owner': { S: userId },
        ':date': { S: date },
        ':now': { S: nowIso },
        ':expiresAt': { N: String(expiresAt) },
        ':typename': { S: 'DailyAiUsage' },
        ':zero': { N: '0' },
        ':credits': { N: String(creditIncrement) },
        ':maxCredits': { N: String(MAX_USER_AI_USAGE - creditIncrement) },
      },
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') {
      throw dailyAiLimitError();
    }
    throw error;
  }
}
