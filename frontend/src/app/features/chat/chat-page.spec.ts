import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService, authInterceptor } from '../../core/auth/auth';
import type { Conversation } from '../../core/chat/chat-api';
import { ChatPage } from './chat-page';

const user = { id: 'user-1', username: 'ana', displayName: 'Ana' };
const conversation: Conversation = {
  id: 'direct-1',
  type: 'DIRECT',
  name: '',
  avatarUrl: '',
  directKey: 'user-1:user-2',
  createdBy: user,
  createdAt: '2026-11-13T20:00:00Z',
};

describe('Chat routes', () => {
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  async function restoreSession() {
    const restore = TestBed.inject(AuthService).restoreSession();
    const refresh = requests.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    refresh.flush({ accessToken: 'restored-token' });
    await restore;
  }

  async function render(harness: RouterTestingHarness) {
    await Promise.resolve();
    harness.detectChanges();
    await harness.fixture.whenStable();
    return harness.routeNativeElement!;
  }

  async function search(harness: RouterTestingHarness, prefix: string) {
    const input = harness.routeNativeElement!.querySelector<HTMLInputElement>('#user-prefix')!;
    input.value = prefix;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
    harness.detectChanges();
    return requests.expectOne({ method: 'GET', url: '/api/users?search=' + prefix.trim() });
  }

  it('redirects /chat and the root to login without requesting conversations when signed out', async () => {
    const harness = await RouterTestingHarness.create('/chat');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Iniciar sesión');

    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/login');
    requests.expectNone('/api/conversations');
  });

  it('opens chat from the root with a restored session and links to the protected account page', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/');
    expect(TestBed.inject(Router).url).toBe('/chat');
    expect(harness.routeNativeElement?.textContent).toContain('Cargando conversaciones');
    const list = requests.expectOne('/api/conversations');
    expect(list.request.headers.get('Authorization')).toBe('Bearer restored-token');
    list.flush([]);
    const page = await render(harness);
    expect(page.textContent).toContain('Busca un usuario para iniciar');

    page.querySelector<HTMLAnchorElement>('a[href="/account"]')!.click();
    const account = await render(harness);
    expect(TestBed.inject(Router).url).toBe('/account');
    requests.expectOne('/api/users/me').flush(user);
    expect(account.textContent).toContain('Cerrar sesión');
    expect(account.querySelector('a[href="/chat"]')).not.toBeNull();
  });

  it('selects listed conversations and keeps one entry when opening the same direct chat twice', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/chat', ChatPage);
    requests.expectOne('/api/conversations').flush([conversation]);
    let page = await render(harness);
    const listSelector = 'ul[aria-labelledby="conversations-title"] button';
    page.querySelector<HTMLButtonElement>(listSelector)!.click();
    page = await render(harness);
    expect(page.querySelector(listSelector)?.getAttribute('aria-pressed')).toBe('true');

    const lookup = await search(harness, ' an ');
    expect(page.textContent).toContain('Buscando usuarios');
    lookup.flush([user]);
    page = await render(harness);

    for (let attempt = 0; attempt < 2; attempt++) {
      page.querySelector<HTMLButtonElement>('ul[aria-label="Resultados de búsqueda"] button')!.click();
      const direct = requests.expectOne({ method: 'POST', url: '/api/conversations/direct' });
      expect(direct.request.body).toEqual({ username: 'ana' });
      direct.flush(conversation);
      page = await render(harness);
      expect(page.querySelectorAll(listSelector)).toHaveLength(1);
      expect(page.querySelector(listSelector)?.getAttribute('aria-pressed')).toBe('true');
      expect(page.querySelector('section[aria-live] h2')?.textContent).toBe('Ana');
    }
  });

  it('keeps a newly created direct chat when the initial list finishes later', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    const initialList = requests.expectOne('/api/conversations');
    const lookup = await search(harness, 'ana');
    lookup.flush([user]);
    const page = await render(harness);
    page.querySelector<HTMLButtonElement>('ul[aria-label="Resultados de búsqueda"] button')!.click();
    requests.expectOne('/api/conversations/direct').flush(conversation, {
      status: 201,
      statusText: 'Created',
    });
    await render(harness);

    initialList.flush([]);
    await render(harness);
    expect(page.querySelector('ul[aria-labelledby="conversations-title"] button')?.getAttribute('aria-pressed'))
      .toBe('true');
    expect(page.querySelector('section[aria-live] h2')?.textContent).toBe('Ana');
  });

  it('shows listing and search errors and distinguishes empty search results', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush(null, { status: 500, statusText: 'Server error' });
    let page = await render(harness);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar');

    const failedSearch = await search(harness, 'ana');
    failedSearch.flush(null, { status: 500, statusText: 'Server error' });
    page = await render(harness);
    expect(page.textContent).toContain('No se pudo buscar usuarios');

    const emptySearch = await search(harness, 'nadie');
    emptySearch.flush([]);
    page = await render(harness);
    expect(page.textContent).toContain('No se encontraron usuarios');
  });
});
