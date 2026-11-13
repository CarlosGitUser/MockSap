import { Routes } from '@angular/router';
import { AccountPage, SignInPage } from './features/auth/auth-pages';
import { authGuard } from './core/auth/auth';
import { ChatPage } from './features/chat/chat-page';

export const routes: Routes = [
  { path: 'login', component: SignInPage },
  { path: 'account', component: AccountPage, canActivate: [authGuard] },
  { path: 'chat', component: ChatPage, canActivate: [authGuard] },
  { path: '', redirectTo: 'chat', pathMatch: 'full' },
  { path: '**', redirectTo: 'chat' },
];
