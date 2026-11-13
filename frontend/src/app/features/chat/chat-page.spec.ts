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

  async function openComposer() {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([
      conversation,
      { ...conversation, id: 'direct-2', name: 'Otro chat' },
    ]);
    const page = await render(harness);
    const chats = page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button');
    chats[0].click();
    await render(harness);
    return { harness, page, chats };
  }

  function draftField(page: HTMLElement) {
    return page.querySelector<HTMLTextAreaElement>('#message-draft')!;
  }

  function enterDraft(page: HTMLElement, value: string) {
    const field = draftField(page);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function submitMessage(page: HTMLElement) {
    draftField(page).form!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  const messagesUrl = '/api/conversations/direct-1/messages';

  it('blocks blank and repeated submissions and only shows the confirmed message', async () => {
    const { harness, page } = await openComposer();
    const sendButton = draftField(page).form!.querySelector('button')!;
    expect(sendButton.disabled).toBe(true);
    enterDraft(page, '  \n ');
    submitMessage(page);
    requests.expectNone(messagesUrl);

    enterDraft(page, 'Hola');
    submitMessage(page);
    submitMessage(page);
    await render(harness);
    expect(sendButton.disabled).toBe(true);
    expect(page.querySelector('[aria-label="Mensajes enviados"]')).toBeNull();
    const send = requests.expectOne({ method: 'POST', url: messagesUrl });
    expect(send.request.body).toEqual({ content: 'Hola' });
    send.flush({
      id: 'message-1', conversationId: conversation.id, senderId: user.id,
      content: 'Hola', createdAt: conversation.createdAt,
    }, { status: 201, statusText: 'Created' });
    await render(harness);
    expect(page.querySelector('[aria-label="Mensajes enviados"]')?.textContent).toBe('Hola');
    expect(draftField(page).value).toBe('');
  });

  it('keeps a failed draft in its original chat and lets the user retry', async () => {
    const { harness, page, chats } = await openComposer();
    enterDraft(page, 'Reintentar');
    submitMessage(page);
    const send = requests.expectOne(messagesUrl);
    chats[1].click();
    await render(harness);
    send.flush(null, { status: 500, statusText: 'Server error' });
    await render(harness);
    expect(page.querySelector('[role="alert"]')).toBeNull();

    chats[0].click();
    await render(harness);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No se pudo enviar');
    expect(draftField(page).value).toBe('Reintentar');
    submitMessage(page);
    const retry = requests.expectOne({ method: 'POST', url: messagesUrl });
    expect(retry.request.body).toEqual({ content: 'Reintentar' });
    retry.flush({
      id: 'message-retry', conversationId: conversation.id, senderId: user.id,
      content: 'Reintentar', createdAt: conversation.createdAt,
    }, { status: 201, statusText: 'Created' });
    await render(harness);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(draftField(page).value).toBe('');
  });

  it('routes a late confirmation to the original chat without clearing the other draft', async () => {
    const { harness, page, chats } = await openComposer();
    enterDraft(page, 'Para el primer chat');
    submitMessage(page);
    const send = requests.expectOne(messagesUrl);
    chats[1].click();
    await render(harness);
    enterDraft(page, 'Borrador del segundo chat');
    submitMessage(page);
    requests.expectNone('/api/conversations/direct-2/messages');
    send.flush({
      id: 'message-late', conversationId: conversation.id, senderId: user.id,
      content: 'Para el primer chat', createdAt: conversation.createdAt,
    }, { status: 201, statusText: 'Created' });
    await render(harness);
    expect(page.querySelector('[aria-label="Mensajes enviados"]')).toBeNull();
    expect(draftField(page).value).toBe('Borrador del segundo chat');

    chats[0].click();
    await render(harness);
    expect(page.querySelector('[aria-label="Mensajes enviados"]')?.textContent).toBe('Para el primer chat');
    expect(draftField(page).value).toBe('');
  });
});
