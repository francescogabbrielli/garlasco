import { env } from 'process';
import { DynamoDBClient, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const dynamodb = new DynamoDBClient({});
const usageRetentionSeconds = 35 * 24 * 60 * 60;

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

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const nowIso = now.toISOString();
  const expiresAt = Math.floor(now.getTime() / 1000) + usageRetentionSeconds;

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
      ':credits': { N: String(Number(credits.toFixed(3))) },
    },
  }));
}
