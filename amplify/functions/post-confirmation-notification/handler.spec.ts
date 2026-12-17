import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createNotification, findRecipients, getDataClient } = vi.hoisted(() => ({
  createNotification: vi.fn(),
  findRecipients: vi.fn(),
  getDataClient: vi.fn()
}));

vi.mock('../send-notification/handler', () => ({ createNotification, findRecipients }));
vi.mock('../../utils/data-client', () => ({ getDataClient }));

import { handler } from './handler';

describe('post-confirmation-notification handler', () => {
  beforeEach(() => {
    createNotification.mockReset().mockResolvedValue(true);
    findRecipients.mockReset().mockResolvedValue(['admin-1', 'admin-2']);
    getDataClient.mockReset().mockResolvedValue({});
  });

  it('creates idempotent notifications for admins from the EventBridge event', async () => {
    const event = {
      id: 'event-1',
      time: '2026-12-17T18:00:00Z',
      detail: {
        title: 'New registration',
        message: 'A new user registered.',
        link: '/admin/users'
      }
    } as Parameters<typeof handler>[0];

    await handler(
      event,
      {} as Parameters<typeof handler>[1],
      vi.fn() as Parameters<typeof handler>[2]
    );

    expect(findRecipients).toHaveBeenCalledWith(undefined, ['Admin']);
    expect(createNotification).toHaveBeenCalledTimes(2);
    expect(createNotification).toHaveBeenNthCalledWith(
      1,
      {},
      'admin-1',
      'New registration',
      'A new user registered.',
      '/admin/users',
      '2026-12-17T18:00:00Z',
      'post-confirmation:event-1'
    );
  });
});
