import { Component, computed, HostListener, inject, OnDestroy, signal, effect, untracked, ViewChild } from '@angular/core';
import { DataService } from '../data.service';
import { EscapeStack } from '../escape-stack.service';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AmplifyAuthenticatorModule, AuthenticatorService } from '@aws-amplify/ui-angular';

import { PREFERENCE_KEY_THEME, UserProfileService } from '../user-profile.service';
import { HelpPopupComponent } from './help-popup/help-popup.component';
import { ContactFormComponent } from './contact-form/contact-form.component';
import { BotChatComponent } from './bot-chat/bot-chat.component';
import { NotificationMenuComponent } from '../notifications/notification-menu.component';
import { SplashDialogComponent } from '../ui/splash-dialog/splash-dialog.component';

const DEFAULT_EXCLUDE_OVERLAYS = {
  notifications: false,
  user: false
}

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [
    AmplifyAuthenticatorModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    HelpPopupComponent,
    ContactFormComponent,
    BotChatComponent,
    NotificationMenuComponent,
    SplashDialogComponent
  ],
  templateUrl: './main.component.html',
  styleUrl: './main.component.css',
})
export class MainComponent implements OnDestroy {


  private readonly escapeStack = inject(EscapeStack)
  private readonly dataService = inject(DataService)

  private readonly router = inject(Router)

  @ViewChild('mainSplash')
  private splash!:SplashDialogComponent;

  returnUrl:string

  version = signal('0.0.0')
  appAuthor = signal('')
  appTitle = signal('')
  appDescription = signal('')
  lastUpdate = signal(new Date('2026-01-01').toISOString())

  authenticator = inject(AuthenticatorService)
  userProfile = inject(UserProfileService)

  isAboutDialogOpen = signal(false)
  isNotificationsMenuOpen = signal(false)
  isUserMenuOpen = signal(false)
  isAdminVisible = false

  help = signal<{page: string, title: string}>({page: '', title: ''})
  contacts = signal(false)

  user = computed(() => this.userProfile.user())
  isLoading = signal(false)
  private readonly systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)')
  private readonly savedTheme = this.userProfile.getPreference<string | null>(PREFERENCE_KEY_THEME, null)
  private hasManualTheme = this.savedTheme === 'dark' || this.savedTheme === 'light'
  isDarkTheme = signal(this.hasManualTheme ? this.savedTheme === 'dark' : this.systemThemeQuery.matches)

  botChatOpened = signal(false)
  tableCount = signal("-")

  constructor() {
    this.returnUrl = this.router.url
    this.applyTheme(this.isDarkTheme())
    this.systemThemeQuery.addEventListener('change', this.onSystemThemeChange)

    effect(() => {
      if (this.isNotificationsMenuOpen()) {
        this.closeOverlays({...DEFAULT_EXCLUDE_OVERLAYS, notifications: true})
      }
    })
  }

  ngOnDestroy(): void {
    this.systemThemeQuery.removeEventListener('change', this.onSystemThemeChange)
  }
  
  ngOnInit(): void {
    this.isLoading.set(true)
    import('../../../package.json').then((p) => {
      this.version.set(p.version)
      this.appAuthor.set(p.author.name)
      this.appTitle.set(p.displayName)
      this.appDescription.set(p.description)
      this.lastUpdate.set(new Date(p.lastUpdate).toLocaleDateString('it-IT'))
    })
      .then(() => this.userProfile.logIn())
      .then(() => this.dataService.getTableCount()) // does not depend on user anymore, can be moved elsewhere
      .then(count => this.tableCount.set(count ? String(count) : "-"))
      // Additional initialization if needed
      .catch((error) => {
        this.splash.show()
        console.error("Errore durante il login automatico", error)
        this.userProfile.logOut()
      })
      .finally(() => this.isLoading.set(false))
  }  

  username(): string {
    const val = this.user().getFullName() || 'Ospite'
    return this.isLoading() ? "..." : val
  }

  toggleEdit(): void {
    this.closeOverlays()
    this.userProfile.setEditEnabled(!this.userProfile.user().editEnabled())
  }

  toggleUserMenu(): void {
    this.closeOverlays({...DEFAULT_EXCLUDE_OVERLAYS, user: true})
    this.isUserMenuOpen.update(val => !val)
  }

  toggleTheme(): void {
    this.isDarkTheme.update(isDark => !isDark)
    this.hasManualTheme = true
    this.applyTheme(this.isDarkTheme())
    this.userProfile.setPreference(PREFERENCE_KEY_THEME, this.isDarkTheme() ? 'dark' : 'light')
  }

  private readonly onSystemThemeChange = (event: MediaQueryListEvent): void => {
    if (!this.hasManualTheme) {
      this.isDarkTheme.set(event.matches)
      this.applyTheme(event.matches)
    }
  }

  private applyTheme(isDark: boolean): void {
    document.documentElement.dataset['theme'] = isDark ? 'dark' : 'light'
  }

  logout(force = false): void {
    this.closeOverlays()
    if (force || confirm('Sei sicuro di voler uscire? Tutte le operazioni non salvate andranno perse.')) {
      this.authenticator.signOut()
      this.userProfile.logOut()
      //setTimeout(() => this.router.navigate(['/']), 1000)
    }
  }

  openContactForm(): void {
    this.isUserMenuOpen.set(false)
    this.isNotificationsMenuOpen.set(false)
    this.contacts.set(true)
  }

  openAboutDialog(): void {
    this.isUserMenuOpen.set(false)
    this.isNotificationsMenuOpen.set(false)
    this.isAboutDialogOpen.set(true)
  }

  closeAboutDialog(): void {  
    this.isAboutDialogOpen.set(false)
  }

  closeHelpPopup(): void {
    this.help.set({page: '', title: ''})
  }

  isHelpPopupOpen = computed(() => {
    const help = this.help()
    return help.page !== '' && help.title !== ''
  })

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.escapeStack.isEmpty()) {
      this.closeAboutDialog()
      this.isUserMenuOpen.set(false)
      this.isNotificationsMenuOpen.set(false)
    } else {
      this.botChatOpened.set(false)
    }
  }

  toggleBotChat(e:Event) {
    this.closeOverlays()
    this.botChatOpened.update(status => !status)
  }

  closeOverlays(exclude = DEFAULT_EXCLUDE_OVERLAYS): void {
    this.isAboutDialogOpen.set(false)
    if (!exclude.notifications)
      this.isNotificationsMenuOpen.set(false)
    if (!exclude.user)
      this.isUserMenuOpen.set(false)
  }

}
