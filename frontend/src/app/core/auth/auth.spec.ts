import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, authGuard, authInterceptor } from './auth';

const userId = '4db3cbf1-bcfe-448a-9e07-b6fc2333064e';

function tokenWithPayload(payload: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const base64url = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/u, '');
  return `eyJhbGciOiJIUzI1NiJ9.${base64url}.c2ln`;
}

function tokenExpiringIn(seconds: number) {
  return tokenWithPayload({ sub: userId, exp: Math.floor(Date.now() / 1000) + seconds });
}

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

  async function signInWithToken(accessToken: string) {
    const login = firstValueFrom(auth.login('usuario', 'clave'));
    requests.expectOne('/api/auth/login').flush({ accessToken });
    await login;
  }

  it('restores a session from the refresh cookie and unlocks the guard', async () => {
    const guard = () => TestBed.runInInjectionContext(() => authGuard(
      {} as Parameters<typeof authGuard>[0], {} as Parameters<typeof authGuard>[1],
    ));
    expect(TestBed.inject(Router).serializeUrl(guard() as UrlTree)).toBe('/login');
    expect(auth.currentUserId()).toBeNull();
    const startup = auth.restoreSession();
    const refresh = requests.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush({ accessToken: tokenWithPayload({ sub: userId.toUpperCase(), name: 'Ángela 🧪' }) });
    await startup;
    expect(guard()).toBe(true);
    expect(auth.currentUserId()).toBe(userId);
  });

  it.each([
    ['opaque token', 'restored-token'],
    ['malformed encoding', 'eyJhbGciOiJIUzI1NiJ9.Y.c2ln'],
    ['invalid JSON', 'eyJhbGciOiJIUzI1NiJ9.bm90LWpzb24.c2ln'],
    ['null claims', tokenWithPayload(null)],
    ['missing subject', tokenWithPayload({})],
    ['non-string subject', tokenWithPayload({ sub: 123 })],
    ['non-UUID subject', tokenWithPayload({ sub: 'another-user' })],
  ])('exposes no visual identity for a %s', async (_, accessToken) => {
    const startup = auth.restoreSession();
    requests.expectOne('/api/auth/refresh').flush({ accessToken });
    await startup;

    expect(auth.currentUserId()).toBeNull();
    expect(auth.accessToken()).toBe(accessToken);
  });

  it('uses the replacement access token and clears the identity if refresh fails', async () => {
    const login = firstValueFrom(auth.login('usuario', 'clave'));
    requests.expectOne('/api/auth/login').flush({ accessToken: tokenWithPayload({ sub: userId }) });
    await login;
    expect(auth.currentUserId()).toBe(userId);

    const replacementId = 'b75cc7bc-b273-4c60-a43b-704fac861317';
    const refresh = firstValueFrom(auth.refresh());
    requests.expectOne('/api/auth/refresh').flush({ accessToken: tokenWithPayload({ sub: replacementId }) });
    await refresh;
    expect(auth.currentUserId()).toBe(replacementId);

    const retry = auth.restoreSession();
    requests.expectOne('/api/auth/refresh').flush(null, { status: 401, statusText: 'Unauthorized' });
    await retry;
    expect(auth.currentUserId()).toBeNull();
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

  it('reuses an access token with enough time left to connect', async () => {
    const token = tokenExpiringIn(120);
    await signInWithToken(token);

    expect(await auth.getValidAccessToken()).toBe(token);
    requests.expectNone('/api/auth/refresh');
  });

  it.each([
    ['expired', () => tokenExpiringIn(-60)],
    ['about to expire', () => tokenExpiringIn(15)],
    ['missing exp', () => tokenWithPayload({ sub: userId })],
  ])('shares a refresh when the access token is %s', async (_, createToken) => {
    await signInWithToken(createToken());
    const renewed = tokenExpiringIn(900);

    const accessTokens = Promise.all([auth.getValidAccessToken(), auth.getValidAccessToken()]);
    const refresh = requests.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    refresh.flush({ accessToken: renewed });

    expect(await accessTokens).toEqual([renewed, renewed]);
    expect(auth.accessToken()).toBe(renewed);
  });

  it('returns no access token for an absent session', async () => {
    expect(await auth.getValidAccessToken()).toBeNull();
    requests.expectNone('/api/auth/refresh');
  });

  it('propagates a failed refresh and clears the session', async () => {
    await signInWithToken(tokenExpiringIn(-60));

    const result = expect(auth.getValidAccessToken()).rejects.toMatchObject({ status: 401 });
    requests.expectOne('/api/auth/refresh').flush(null, { status: 401, statusText: 'Unauthorized' });

    await result;
    expect(await auth.getValidAccessToken()).toBeNull();
  });

  it('withholds the refreshed access token when logout is pending', async () => {
    await signInWithToken(tokenExpiringIn(-60));
    const token = auth.getValidAccessToken();
    const refresh = requests.expectOne('/api/auth/refresh');
    const logout = auth.logout();
    expect(await auth.getValidAccessToken()).toBeNull();

    refresh.flush({ accessToken: tokenExpiringIn(900) });

    expect(await token).toBeNull();
    const logoutRequest = await vi.waitFor(() => requests.expectOne('/api/auth/logout'));
    logoutRequest.flush(null, { status: 204, statusText: 'No Content' });
    await logout;
  });

  it('sends the logout cookie and clears the in-memory token and identity after 204', async () => {
    const login = firstValueFrom(auth.login('usuario', 'clave'));
    requests.expectOne('/api/auth/login').flush({ accessToken: tokenWithPayload({ sub: userId }) });
    await login;
    expect(auth.currentUserId()).toBe(userId);
    const logout = auth.logout();
    const request = requests.expectOne('/api/auth/logout');
    expect(request.request.withCredentials).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    expect(auth.accessToken()).toBeNull();
    expect(auth.currentUserId()).toBeNull();
  });
});
