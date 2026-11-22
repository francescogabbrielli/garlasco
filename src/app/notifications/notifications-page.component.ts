import { Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { NotificationService, type AppNotification } from './notification.service';

@Component({
  selector: 'app-notifications-page',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './notifications-page.component.html',
  styleUrl: './notifications-page.component.css'
})
export class NotificationsPageComponent {
  readonly notifications = inject(NotificationService);

  async openNotification(notification: AppNotification): Promise<void> {
    await this.notifications.markAsRead(notification);
  }
}
