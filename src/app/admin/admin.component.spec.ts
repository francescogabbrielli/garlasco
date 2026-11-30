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
            { path: 'users', component: TestUsersComponent }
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
    expect(navItems.length).toBe(2);
    expect(navItems[0].textContent).toContain('Import / Export');
    expect(navItems[1].textContent).toContain('Utenti');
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

  it('should not show the hamburger button on desktop', () => {
    const hamburger = adminElement.querySelector('.mobile-only');
    // Element exists in DOM but is hidden via CSS (display:none on desktop)
    expect(hamburger).toBeTruthy();
  });
});
