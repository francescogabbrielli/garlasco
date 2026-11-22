import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { vi } from 'vitest';

import { NOTIFICATION_CLIENT, NotificationService, type AppNotification } from './notification.service';
import { UserData, UserProfileService } from '../user-profile.service';

describe('NotificationService', () => {
  const signedInUser = signal(new UserData({ sub: 'user-123' }, ['Member']));
  const olderNotification = {
    id: 'older',
    recipientId: 'user-123',
    title: 'Older notification',
    message: 'Older message',
    createdOn: '2026-01-01T10:00:00.000Z',
    readAt: null
  } as AppNotification;
  const newerNotification = {
    id: 'newer',
    recipientId: 'user-123',
    title: 'Newer notification',
    message: 'Newer message',
    createdOn: '2026-01-02T10:00:00.000Z',
    readAt: '2026-01-02T11:00:00.000Z'
  } as AppNotification;

  let observeQuery: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let unsubscribe: ReturnType<typeof vi.fn>;
  let service: NotificationService;

  beforeEach(() => {
    signedInUser.set(new UserData({ sub: 'user-123' }, ['Member']));
    unsubscribe = vi.fn();
    observeQuery = vi.fn(() => ({
      subscribe: (observer: { next: (value: { items: AppNotification[] }) => void }) => {
        observer.next({ items: [olderNotification, newerNotification] });
        return { unsubscribe };
      }
    }));
    update = vi.fn().mockResolvedValue({ data: { id: 'older' } });

    TestBed.configureTestingModule({
      providers: [
        NotificationService,
        { provide: NOTIFICATION_CLIENT, useValue: { models: { AppNotification: { observeQuery, update } } } },
        { provide: UserProfileService, useValue: { user: signedInUser } }
      ]
    });

    service = TestBed.inject(NotificationService);
    TestBed.flushEffects();
  });

  it('observes only the signed-in user and sorts notifications newest first', () => {
    expect(observeQuery).toHaveBeenCalledOnce();
    expect(service.notifications().map(notification => notification.id)).toEqual(['newer', 'older']);
    expect(service.unreadCount()).toBe(1);
    expect(service.recentNotifications()).toHaveLength(2);
  });

  it('marks a notification read through the Amplify model', async () => {
    await service.markAsRead(olderNotification);

    expect(update).toHaveBeenCalledWith({
      id: 'older',
      readAt: expect.any(String)
    });
  });
});
