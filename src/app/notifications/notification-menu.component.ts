import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { NotificationService, type AppNotification } from './notification.service';

@Component({
  selector: 'app-notification-menu',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './notification-menu.component.html',
  styleUrl: './notification-menu.component.css'
})
export class NotificationMenuComponent {
  readonly notifications = inject(NotificationService);
  readonly isOpen = signal(false);

  toggle(): void {
    this.isOpen.update(open => !open);
  }

  close(): void {
    this.isOpen.set(false);
  }

  async openNotification(notification: AppNotification): Promise<void> {
    this.close();
    await this.notifications.markAsRead(notification);
  }
}
