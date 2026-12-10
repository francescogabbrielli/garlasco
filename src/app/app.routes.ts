import { Routes, Router } from '@angular/router'
import { inject } from '@angular/core'
import { UserProfileService } from './user-profile.service'

const adminAccessGuard = async () => {
	const userService = inject(UserProfileService)
	const router = inject(Router)
	const user = await userService.logIn()
	return user.isAdmin() || router.parseUrl('/')
};

const memberAccessGuard = async () => {
	const userService = inject(UserProfileService)
	const router = inject(Router)
	const user = await userService.logIn()
	return user.isMember() || router.parseUrl('/')
};

export const routes: Routes = [
	{
		path: '',
		loadComponent: () =>
			import('./main/main.component').then(
				({ MainComponent }) => MainComponent,
			),
		children: [
			{
				path: '',
				loadComponent: () =>
					import('./main/home/home.component').then(
						({ HomeComponent }) => HomeComponent
					)
			},
			{
				path: 'published/:hypothesis',
				loadComponent: () =>
					import('./main/home/home.component').then(
						({ HomeComponent }) => HomeComponent
					)
			},
			{
				path: 'login',
				loadComponent: () =>
					import('./main/login-component').then(
						({ LoginComponent }) => LoginComponent
					)
			},
			{
				path: 'welcome',
				loadComponent: () =>
					import('./main/welcome/welcome.component').then(
						({ WelcomeComponent }) => WelcomeComponent
					)
			},
			{
				path: 'dashboard',
				canActivate: [memberAccessGuard],
				loadComponent: () =>
					import('./dashboard/dashboard.component').then(
						({ DashboardComponent }) => DashboardComponent
					)
			},
			{
				path: 'analysis',
				canActivate: [memberAccessGuard],
				loadComponent: () =>
					import('./analysis/analysis.component').then(
						({ AnalysisComponent }) => AnalysisComponent
					),
			},
			{
				path: 'analysis/:hypothesis',
				canActivate: [memberAccessGuard],
				loadComponent: () =>
					import('./analysis/analysis.component').then(
						({ AnalysisComponent }) => AnalysisComponent
					),
			},
			{
				path: 'notifications',
				canActivate: [memberAccessGuard],
				loadComponent: () =>
					import('./notifications/notifications-page.component').then(
						({ NotificationsPageComponent }) => NotificationsPageComponent
					)
			},
			{
				path: 'admin',
				canActivate: [adminAccessGuard],
				loadComponent: () =>
					import('./admin/admin.component').then(
						({ AdminComponent }) => AdminComponent,
					),
				children: [
					{
						path: '',
						redirectTo: 'data',
						pathMatch: 'full'
					},
					{
						path: 'data',
						loadComponent: () =>
							import('./admin/import-export.component').then(
								({ ImportExportComponent }) => ImportExportComponent
							)
					},
					{
						path: 'import/:type',
						redirectTo: 'data/:type'
					},
					{
						path: 'data/:type',
						loadComponent: () =>
							import('./admin/import-export.component').then(
								({ ImportExportComponent }) => ImportExportComponent
							)
					},
					{
						path: 'users',
						loadComponent: () =>
							import('./admin/users/users.component').then(
								({ UsersComponent }) => UsersComponent
							)
					},
					{
						path: 'publication-requests',
						loadComponent: () =>
							import('./admin/publication-requests/publication-requests.component').then(
								({ PublicationRequestsComponent }) => PublicationRequestsComponent
							)
					},
					{
						path: 'publication-requests/:id',
						loadComponent: () =>
							import('./admin/publication-requests/publication-requests.component').then(
								({ PublicationRequestsComponent }) => PublicationRequestsComponent
							)
					}
				]
			},
		],
	},
	{
		path: 'privacy-policy',
		loadComponent: () =>
			import('./privacy-policy/privacy-policy.component').then(
				({ PrivacyPolicyComponent }) => PrivacyPolicyComponent
			)
	},
	{
		path: '**',
		canActivate: [
		() => {
			// Forces the browser to load the raw asset file directly
			window.location.href = '/assets/landing.html';
			return false; // Blocks Angular from trying to resolve a component
		}
		],
		// A dummy component is syntactically required by the compiler, but will never load
		component: class DummyComponent {} 
	},
]
