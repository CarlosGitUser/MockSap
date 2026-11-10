import { Routes } from '@angular/router';
import { AccountPage, SignInPage } from './features/auth/auth-pages';
import { authGuard } from './core/auth/auth';

export const routes: Routes = [
  { path: 'login', component: SignInPage },
  { path: 'account', component: AccountPage, canActivate: [authGuard] },
  { path: '', redirectTo: 'account', pathMatch: 'full' },
  { path: '**', redirectTo: 'account' },
];
