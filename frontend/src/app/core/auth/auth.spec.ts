import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, authGuard, authInterceptor } from './auth';

describe('Angular auth', () => {
  let auth: AuthService;
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  it('restores a session from the refresh cookie and unlocks the guard', async () => {
    const guard = () => TestBed.runInInjectionContext(() => authGuard(
      {} as Parameters<typeof authGuard>[0], {} as Parameters<typeof authGuard>[1],
    ));
    expect(TestBed.inject(Router).serializeUrl(guard() as UrlTree)).toBe('/login');
    const startup = auth.restoreSession();
    const refresh = requests.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush({ accessToken: 'restored' });
    await startup;
    expect(guard()).toBe(true);
  });

  it('shares one refresh across two 401 responses and retries with the new access token', async () => {
    const login = firstValueFrom(auth.login('usuario', 'clave'));
    const loginRequest = requests.expectOne('/api/auth/login');
    expect(loginRequest.request.withCredentials).toBe(true);
    loginRequest.flush({ accessToken: 'old' });
    await login;

    const http = TestBed.inject(HttpClient);
    const responses = [
      firstValueFrom(http.get('/api/users/me')),
      firstValueFrom(http.get('/api/conversations')),
    ];
    for (const url of ['/api/users/me', '/api/conversations']) {
      const request = requests.expectOne(url);
      expect(request.request.headers.get('Authorization')).toBe('Bearer old');
      request.flush(null, { status: 401, statusText: 'Unauthorized' });
    }
    requests.expectOne('/api/auth/refresh').flush({ accessToken: 'new' });
    for (const url of ['/api/users/me', '/api/conversations']) {
      const retry = requests.expectOne(url);
      expect(retry.request.headers.get('Authorization')).toBe('Bearer new');
      retry.flush({});
    }
    await Promise.all(responses);
  });

  it('sends the logout cookie and clears the in-memory token after 204', async () => {
    const login = firstValueFrom(auth.login('usuario', 'clave'));
    requests.expectOne('/api/auth/login').flush({ accessToken: 'logged-in' });
    await login;
    const logout = auth.logout();
    const request = requests.expectOne('/api/auth/logout');
    expect(request.request.withCredentials).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    expect(auth.accessToken()).toBeNull();
  });
});
