import { Component, computed, inject, signal } from '@angular/core';
import { UsersComponent } from './users/users.component';
import { MainComponent } from '../main/main.component';
import { RouterOutlet, RouterLink, RouterLinkActive, Router, ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

type AdminSection = 'data' | 'users' | 'publication-requests'

@Component({
  selector: 'app-admin',
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css',
})
export class AdminComponent {

  private readonly route = inject(ActivatedRoute)

  mainComponent = inject(MainComponent)

  readonly sections: { id: AdminSection; label: string; icon: string }[] = [
    { id: 'data', label: 'Import / Export', icon: '⇄' },
    { id: 'users', label: 'Utenti', icon: '👤' },
    { id: 'publication-requests', label: 'Richieste di pubblicazione', icon: '◉' },
  ]

  menuOpen = signal(false)

  currentUrl = signal(this.route.firstChild)

  onClick() {
    this.currentUrl.set(this.route.firstChild)
    this.menuOpen.set(false)
  }

}
