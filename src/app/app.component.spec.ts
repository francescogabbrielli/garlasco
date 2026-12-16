import { TestBed } from '@angular/core/testing';
import { vi, Mock, Mocked } from 'vitest';

import { Router, RouterOutlet } from '@angular/router';
import { AppComponent } from './app.component';
import { AuthenticatorService } from '@aws-amplify/ui-angular';
import { UserData, UserProfileService } from './user-profile.service';
import { Hub } from 'aws-amplify/utils';

describe('AppComponent', () => {
  let userService: Mocked<UserProfileService>;
  let router: { url: string; navigateByUrl: Mock };
  let authListener:
    | ((event: { payload: { event: string } }) => Promise<void>)
    | undefined;

  beforeEach(async () => {
    authListener = undefined;
    userService = {
      logIn: vi.fn(),
      logOut: vi.fn(),
      enableSessionRestore: vi.fn(),
      clearPreferences: vi.fn(),
      user: () => new UserData()
    } as unknown as Mocked<UserProfileService>
    userService.logIn.mockReturnValue(Promise.resolve(new UserData()));
    router = {
      url: '/',
      navigateByUrl: vi.fn().mockName('navigateByUrl').mockResolvedValue(true),
    };

    vi.spyOn(Hub, 'listen').mockImplementation((_channel, listener) => {
      authListener = listener as unknown as NonNullable<typeof authListener>;
      return () => {};
    });

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        {
          provide: AuthenticatorService,
          useValue: { subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })) },
        },
        { provide: UserProfileService, useValue: userService },
        { provide: Router, useValue: router },
      ],
    });
    TestBed.overrideComponent(AppComponent, {
      set: {
        imports: [RouterOutlet],
        template: '<router-outlet />',
      },
    });
    await TestBed.compileComponents();
  });

  async function emitAuthEvent(event: 'signedIn' | 'signedOut'): Promise<void> {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(authListener).toBeDefined();
    await authListener!({ payload: { event } });
  }

  it('should configure the Italian sign-up fields', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    expect(app.title).toBe('Garlasco Home');
    expect(app.signUpAttributes).toEqual(['email', 'given_name', 'family_name']);
    expect(app.formFields.signUp.given_name.label).toBe('Nome');
  });

  it('renders the home route publicly alongside the privacy policy', () => {
    const fixture = TestBed.createComponent(AppComponent);

    router.url = '/';
    expect(fixture.componentInstance.isPublicRoute()).toBe(true);

    router.url = '/privacy-policy';
    expect(fixture.componentInstance.isPublicRoute()).toBe(true);

    router.url = '/analysis';
    expect(fixture.componentInstance.isPublicRoute()).toBe(false);
  });

  it('preserves a requested private URL after sign-in', async () => {
    router.url = '/admin/publication-requests';

    await emitAuthEvent('signedIn');

    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('clears the cached profile after sign-out', async () => {
    await emitAuthEvent('signedOut');

    expect(userService.logOut).toHaveBeenCalledOnce();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
  });

  it('allows profile restoration after a fresh sign-in', async () => {
    await emitAuthEvent('signedIn');

    expect(userService.enableSessionRestore).toHaveBeenCalledOnce();
  });

  // TODO: Move the following tests to proper files where user is loaded and admin access control and sign-out behavior are checked

});