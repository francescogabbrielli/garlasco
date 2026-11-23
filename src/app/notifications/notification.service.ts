import { computed, effect, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { generateClient, type Client } from 'aws-amplify/data';

import type { Schema } from '../../../amplify/data/resource';
import { UserProfileService } from '../user-profile.service';
import { LogService } from '../log.service';

export const NOTIFICATION_CLIENT = new InjectionToken<Client<Schema>>(
  'NOTIFICATION_CLIENT',
  {
    providedIn: 'root',
    factory: () => generateClient<Schema>()
  }
);

export type AppNotification = Schema['AppNotification']['type'];

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly client = inject(NOTIFICATION_CLIENT)
  private readonly userProfile = inject(UserProfileService)
  private readonly logService = inject(LogService)

  readonly notifications = signal<AppNotification[]>([])
  readonly isLoading = signal(false)
  readonly error = signal('')
  readonly unreadCount = computed(() =>
    this.notifications().filter(notification => !notification.readAt).length
  )
  readonly recentNotifications = computed(() => this.notifications().slice(0, 5))

  constructor() {
    effect(onCleanup => {
      const recipientId = this.userProfile.user().getId()
      this.notifications.set([])
      this.error.set('')

      if (!recipientId) {
        this.isLoading.set(false)
        return
      }

      this.isLoading.set(true)
      const subscription = this.client.models.AppNotification.observeQuery().subscribe({
        next: ({ items }) => {
          this.notifications.set(
            [...items].sort((a, b) => b.createdOn.localeCompare(a.createdOn))
          )
          this.isLoading.set(false)
        },
        error: (error: unknown) => {
          this.isLoading.set(false)
          this.error.set('Impossibile caricare le notifiche.')
          console.error('Unable to observe app notifications.', error)
        }
      })

      onCleanup(() => subscription.unsubscribe());
    })
  }

  async markAsRead(notification: AppNotification): Promise<void> {
    if (notification.readAt) return

    this.error.set('')
    try {
      const { data, errors } = await this.client.models.AppNotification.update({
        id: notification.id,
        readAt: new Date().toISOString()
      });

      if (errors?.length) {
        throw new Error(errors[0]?.message ?? 'Errore sconosciuto.')
      }
      if (!data) throw new Error('Il server non ha aggiornato la notifica.')
    } catch (error: unknown) {
      this.error.set('Impossibile aggiornare la notifica.')
      console.error('Unable to mark app notification as read.', error)
    }
  }

  async markAllAsRead(): Promise<void> {
    const unread = this.notifications().filter(notification => !notification.readAt)
    await Promise.all(unread.map(notification => this.markAsRead(notification)))
  }

  /** Self-notification (only admin) */
  async notify(title: string, message: string, link: string): Promise<void> {
    this.client.mutations.sendAppNotification({
        title,
        message,
        link,
        sendToAll: false,
        recipientId: this.userProfile.user().getId()!
    }).catch(error => {
        this.logService.report(error)
        console.error('Unable to send app notification.', error)
    })
  }

}
