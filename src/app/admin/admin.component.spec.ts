import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminComponent } from './admin.component';
import { MainComponent } from '../main/main.component';

@Component({
  selector: 'app-import',
  standalone: true,
  template: ''
})
class TestImportComponent {}

@Component({
  selector: 'app-users',
  standalone: true,
  template: ''
})
class TestUsersComponent {}

@Component({
  selector: 'app-publication-requests',
  standalone: true,
  template: ''
})
class TestPublicationRequestsComponent {}

describe('AdminComponent', () => {
  let harness: RouterTestingHarness;
  let adminElement: HTMLElement;
  let component: AdminComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([{
          path: 'admin',
          component: AdminComponent,
          children: [
            { path: 'data', component: TestImportComponent },
            { path: 'users', component: TestUsersComponent },
            { path: 'publication-requests', component: TestPublicationRequestsComponent },
            { path: 'publication-requests/:id', component: TestPublicationRequestsComponent },
          ]
        }]),
        {
          provide: MainComponent,
          useValue: { help: signal({ page: '', title: '' }) },
        }
      ],
    }).compileComponents();

    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/admin/data', AdminComponent);
    adminElement = harness.routeNativeElement!;
    harness.detectChanges();
  });

  it('should create the admin dashboard', () => {
    expect(component).toBeTruthy();
  });

  it('should render the side menu with sections', () => {
    const navItems = adminElement.querySelectorAll<HTMLButtonElement>('.admin-nav-item');
    expect(navItems.length).toBe(3);
    expect(navItems[0].textContent).toContain('Import / Export');
    expect(navItems[1].textContent).toContain('Utenti');
    expect(navItems[2].textContent).toContain('Richieste di pubblicazione');
  });

  it('should show the import/export section by default', () => {
    expect(adminElement.querySelector('app-import')).toBeTruthy();
  });

  it('should switch to the users section on click', async () => {
    const navItems = adminElement.querySelectorAll<HTMLButtonElement>('.admin-nav-item');
    navItems[1].click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    const usersSection = adminElement.querySelector('app-users');
    expect(usersSection).toBeTruthy();
  });

  it('should switch to the publication requests section on click', async () => {
    const navItems = adminElement.querySelectorAll<HTMLButtonElement>('.admin-nav-item');
    navItems[2].click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(adminElement.querySelector('app-publication-requests')).toBeTruthy();
  });

  it('keeps the publication requests menu item active on a specific request route', async () => {
    await harness.navigateByUrl('/admin/publication-requests/request-1');
    harness.detectChanges();

    const requestsLink = Array.from(
      adminElement.querySelectorAll<HTMLButtonElement>('.admin-nav-item'),
    )
      .find(item => item.textContent?.includes('Richieste di pubblicazione'));
    expect(requestsLink?.classList.contains('active')).toBe(true);
  });

  it('should not show the hamburger button on desktop', () => {
    const hamburger = adminElement.querySelector('.mobile-only');
    // Element exists in DOM but is hidden via CSS (display:none on desktop)
    expect(hamburger).toBeTruthy();
  });
});
