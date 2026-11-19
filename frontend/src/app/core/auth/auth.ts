import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { computed, Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, map, shareReplay, switchMap, tap, throwError } from 'rxjs';

export interface User {
  id: string;
  username: string;
  displayName: string;
}

interface TokenResponse {
  accessToken: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function readAccessTokenUserId(token: string | null): string | null {
  const payload = token?.match(/^[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/u)?.[1];
  if (!payload) return null;

  try {
    const base64 = payload.replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const claims: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!claims || typeof claims !== 'object' || !('sub' in claims)) return null;

    const subject = claims.sub;
    return typeof subject === 'string' && uuidPattern.test(subject) ? subject.toLowerCase() : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly token = signal<string | null>(null);
  readonly accessToken = this.token.asReadonly();
  /** User ID from the current access token for message presentation. */
  readonly currentUserId = computed(() => readAccessTokenUserId(this.accessToken()));
  private pendingRefresh?: Observable<string>;
  private endingSession = false;

  register(username: string, displayName: string, password: string) {
    return this.http.post<User>(
      '/api/auth/register', { username, displayName, password }, { withCredentials: true },
    );
  }

  login(username: string, password: string) {
    return this.http.post<TokenResponse & { user: User }>(
      '/api/auth/login', { username, password }, { withCredentials: true },
    ).pipe(tap(({ accessToken }) => this.token.set(accessToken)));
  }

  refresh(): Observable<string> {
    if (this.endingSession) {
      return throwError(() => new Error('La sesión se está cerrando.'));
    }

    if (!this.pendingRefresh) {
      this.pendingRefresh = this.http.post<TokenResponse>(
        '/api/auth/refresh', null, { withCredentials: true },
      ).pipe(
        map(({ accessToken }) => accessToken),
        tap({
          next: (token) => this.token.set(token),
          error: () => this.token.set(null),
        }),
        finalize(() => this.pendingRefresh = undefined),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }

    return this.pendingRefresh;
  }

  async restoreSession() {
    try {
      await firstValueFrom(this.refresh());
    } catch {
      // A new visitor can start without a session.
    }
  }

  async logout() {
    this.endingSession = true;
    try {
      // Allow an ongoing rotation to finish so logout sends the replacement cookie.
      if (this.pendingRefresh) {
        await firstValueFrom(this.pendingRefresh).catch(() => undefined);
      }
      await firstValueFrom(this.http.post<void>(
        '/api/auth/logout', null, { withCredentials: true },
      ));
      this.token.set(null);
    } finally {
      this.endingSession = false;
    }
  }
}

export const authGuard: CanActivateFn = () =>
  inject(AuthService).accessToken() ? true : inject(Router).createUrlTree(['/login']);

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/') || request.url.startsWith('/api/auth/')) {
    return next(request);
  }

  const auth = inject(AuthService);
  const router = inject(Router);
  const sentToken = auth.accessToken();
  const withToken = (token: string) => request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  return next(sentToken ? withToken(sentToken) : request).pipe(catchError((error: HttpErrorResponse) => {
    if (error.status !== 401 || !sentToken) {
      return throwError(() => error);
    }

    const current = auth.accessToken();
    if (current && current !== sentToken) {
      return next(withToken(current));
    }
    if (!current) {
      return throwError(() => error);
    }

    return auth.refresh().pipe(
      catchError((refreshError: unknown) => {
        if (!auth.accessToken()) void router.navigateByUrl('/login');
        return throwError(() => refreshError);
      }),
      switchMap((token) => next(withToken(token))),
    );
  }));
};
