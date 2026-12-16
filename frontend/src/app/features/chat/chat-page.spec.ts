import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { AuthService, authInterceptor } from '../../core/auth/auth';
import type { Conversation, CreateGroupResponse, GroupDetails, Message, Presence } from '../../core/chat/chat-api';
import { ChatPresence } from '../../core/chat/chat-presence';
import { ChatRealtimeService, type ChatConnectionStatus } from '../../core/chat/chat-realtime';
import { ChatPage } from './chat-page';

const user = { id: 'user-1', username: 'ana', displayName: 'Ana' };
const currentUserId = '4db3cbf1-bcfe-448a-9e07-b6fc2333064e';
const tokenPayload = btoa(JSON.stringify({ sub: currentUserId })).replace(/=+$/u, '');
const currentUserToken = `eyJhbGciOiJIUzI1NiJ9.${tokenPayload}.c2ln`;
const conversation: Conversation = {
  id: 'direct-1',
  type: 'DIRECT',
  name: '',
  avatarUrl: '',
  directKey: 'user-1:user-2',
  createdBy: { id: 'user-2', username: 'carlos', displayName: 'Carlos' },
  createdAt: '2026-11-13T20:00:00Z',
  otherParticipant: user,
  lastMessage: null,
  unreadCount: 0,
};
const createdGroup: Conversation = {
  ...conversation,
  id: 'group-1',
  type: 'GROUP',
  name: 'Equipo',
  directKey: null,
  otherParticipant: null,
};
const groupResponse: CreateGroupResponse = {
  groupId: createdGroup.id,
  name: createdGroup.name,
  avatarUrl: null,
  members: [],
};

describe('Chat routes', () => {
  let requests: HttpTestingController;
  let deliveries: Subject<Message>;
  let presenceChanges: Subject<Presence>;
  const connectionStatus = signal<ChatConnectionStatus>('disconnected');
  const connectRealtime = vi.fn(() => expect(deliveries.observed).toBe(true));

  beforeEach(() => {
    deliveries = new Subject<Message>();
    presenceChanges = new Subject<Presence>();
    connectionStatus.set('disconnected');
    connectRealtime.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.overrideComponent(ChatPage, {
      set: {
        providers: [ChatPresence, {
          provide: ChatRealtimeService,
          useValue: { presence$: presenceChanges, messages$: deliveries.asObservable(), status: connectionStatus, connect: connectRealtime },
        }],
      },
    });
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  async function restoreSession(accessToken = 'restored-token') {
    const restore = TestBed.inject(AuthService).restoreSession();
    const refresh = requests.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    refresh.flush({ accessToken });
    await restore;
  }

  async function render(harness: RouterTestingHarness, confirmReads = true) {
    await Promise.resolve();
    harness.detectChanges();
    await harness.fixture.whenStable();
    if (confirmReads) {
      for (const read of requests.match(req => req.method === 'POST' && req.url.endsWith('/read'))) {
        expect(read.request.body.lastReadMessageId).toBeTruthy();
        if (!read.cancelled) read.flush(null, { status: 204, statusText: 'No Content' });
      }
    }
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

  it.each([
    { label: 'Ana', initials: 'A', item: conversation },
    {
      label: 'Ángela María Núñez',
      initials: 'ÁN',
      item: { ...conversation, otherParticipant: { ...user, displayName: 'Ángela María Núñez' } },
    },
    {
      label: 'ana',
      initials: 'A',
      item: { ...conversation, otherParticipant: { ...user, displayName: '   ' } },
    },
    {
      label: 'Equipo',
      initials: 'E',
      item: { ...conversation, type: 'GROUP' as const, name: 'Equipo', otherParticipant: null },
    },
    { label: 'Chat direct-1', initials: 'CD', item: { ...conversation, otherParticipant: null } },
  ])('shows "$label" with decorative initials from the initial conversation response', async ({ label, initials, item }) => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([item]);
    const page = await render(harness);
    const button = page.querySelector<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button')!;

    expect(button.querySelector('span:not([aria-hidden])')?.textContent).toBe(label);
    expect(button.querySelector('[aria-hidden="true"]')?.textContent).toBe(initials);
    button.click();
    flushEmptyHistory(conversation.id);
    await render(harness);
    const header = page.querySelector('section[aria-live] header')!;
    expect(header.querySelector('h2')?.textContent).toBe(label);
    expect(header.querySelector('[aria-hidden="true"]')?.textContent).toBe(initials);
    expect(header.querySelector('p')?.textContent).toBe(item.type === 'GROUP' ? 'Grupo' : 'Chat directo');
    requests.expectNone((request) => request.url === '/api/users');
  });

  it('keeps the participant name after the chat page is recreated', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([conversation]);
    await render(harness);

    await harness.navigateByUrl('/account');
    requests.expectOne('/api/users/me').flush(user);
    await render(harness);
    await harness.navigateByUrl('/chat');
    requests.expectOne('/api/conversations').flush([conversation]);
    const page = await render(harness);

    expect(page.querySelector('ul[aria-labelledby="conversations-title"] button span:not([aria-hidden])')?.textContent)
      .toBe('Ana');
  });

  it.each([
    {
      item: {
        ...conversation,
        avatarUrl: 'https://example.com/conversation.png',
        otherParticipant: { ...user, avatarUrl: 'https://example.com/ana.png' },
      },
      avatarUrl: 'https://example.com/ana.png',
    },
    {
      item: { ...createdGroup, avatarUrl: 'https://example.com/equipo.png' },
      avatarUrl: 'https://example.com/equipo.png',
    },
  ])('uses the $item.type avatar in both the list and the chat header', async ({ item, avatarUrl }) => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([item]);
    const page = await render(harness);
    const button = page.querySelector<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button')!;

    expect(button.querySelector('app-avatar img')?.getAttribute('src')).toBe(avatarUrl);
    button.click();
    flushEmptyHistory(item.id);
    await render(harness);
    expect(page.querySelector('.conversation-header app-avatar img')?.getAttribute('src')).toBe(avatarUrl);
  });

  it('selects listed conversations and keeps one entry when opening the same direct chat twice', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/chat', ChatPage);
    requests.expectOne('/api/conversations').flush([conversation]);
    let page = await render(harness);
    const listSelector = 'ul[aria-labelledby="conversations-title"] button';
    page.querySelector<HTMLButtonElement>(listSelector)!.click();
    flushEmptyHistory(conversation.id);
    page = await render(harness);
    expect(page.querySelector(listSelector)?.getAttribute('aria-pressed')).toBe('true');

    const lookup = await search(harness, ' an ');
    expect(page.textContent).toContain('Buscando usuarios');
    const avatarUrl = 'https://example.com/ana.png';
    lookup.flush([{ ...user, avatarUrl }]);
    page = await render(harness);
    const result = page.querySelector<HTMLButtonElement>('ul[aria-label="Resultados de búsqueda"] button')!;
    const image = result.querySelector('app-avatar img')!;
    expect(image.getAttribute('src')).toBe(avatarUrl);
    image.dispatchEvent(new Event('error'));
    await render(harness);
    expect(result.querySelector('[aria-hidden="true"]')?.textContent).toBe('A');
    expect(result.textContent).toContain('@ana');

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
    flushEmptyHistory(conversation.id);

    initialList.flush([]);
    await render(harness);
    expect(page.querySelector('ul[aria-labelledby="conversations-title"] button')?.getAttribute('aria-pressed'))
      .toBe('true');
    expect(page.querySelector('section[aria-live] h2')?.textContent).toBe('Ana');
  });

  function newGroupButton(page: HTMLElement) {
    return page.querySelector<HTMLButtonElement>('aside button[aria-expanded]')!;
  }

  async function prepareGroup(
    harness: RouterTestingHarness,
    page: HTMLElement,
    invitees = [user],
  ) {
    newGroupButton(page).click();
    await render(harness);
    const form = page.querySelector<HTMLFormElement>('#group-creator form')!;
    function enterValue(selector: string, value: string) {
      const input = form.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    enterValue('#group-name', createdGroup.name);
    enterValue('#invitee-prefix', 'an');
    await render(harness);
    form.querySelector<HTMLButtonElement>('#invitee-prefix + button')!.click();
    requests.expectOne({ method: 'GET', url: '/api/users?search=an' }).flush(invitees);
    await render(harness);
    for (const button of form.querySelectorAll<HTMLButtonElement>('[aria-label="Resultados de invitación"] button')) {
      button.click();
    }
    await render(harness);
    return form;
  }

  it('creates a group with two invitees, reloads the list and opens its history', async () => {
    const { harness, page, chats } = await openComposer();
    enterDraft(page, 'Borrador del chat directo');
    const form = await prepareGroup(harness, page, [
      user,
      { id: 'user-3', username: 'andres', displayName: 'Andrés' },
    ]);
    expect(newGroupButton(page).getAttribute('aria-expanded')).toBe('true');
    form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const create = requests.expectOne({ method: 'POST', url: '/api/conversations/group' });
    expect(create.request.body).toEqual({ name: 'Equipo', memberUsernames: ['ana', 'andres'] });
    create.flush(groupResponse, { status: 201, statusText: 'Created' });
    const refreshed = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    requests.expectNone('/api/conversations/group-1/messages?limit=30');
    refreshed.flush([conversation, createdGroup]);
    await render(harness);
    requests.expectOne({ method: 'GET', url: '/api/conversations/group-1/messages?limit=30' }).flush({
      items: [historyMessage(7)],
      hasMore: false,
      nextBefore: null,
    });
    await render(harness);

    expect(page.querySelector('#group-creator')).toBeNull();
    const heading = page.querySelector('section[aria-live] h2');
    expect(heading?.textContent).toBe('Equipo');
    expect(document.activeElement).toBe(heading);
    expect(page.querySelector('aside [aria-pressed="true"] span:not([aria-hidden])')?.textContent)
      .toBe('Equipo');
    expect(messageContents(page)).toEqual(['Mensaje 7']);

    backToChats(page);
    await render(harness);
    expect(document.activeElement).toBe(newGroupButton(page));
    chats[0].click();
    await render(harness);
    expect(draftField(page).value).toBe('Borrador del chat directo');
  });

  it.each([true, false])('recovers a created group by retrying only the list when the first refresh fails=%s', async (failedRefresh) => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    const earlierList = requests.expectOne('/api/conversations');
    const page = await render(harness);
    const form = await prepareGroup(harness, page);
    form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    requests.expectOne({ method: 'POST', url: '/api/conversations/group' })
      .flush(groupResponse, { status: 201, statusText: 'Created' });
    const refreshed = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    if (failedRefresh) {
      refreshed.flush(null, { status: 500, statusText: 'Server Error' });
    } else {
      refreshed.flush([conversation]);
    }
    earlierList.flush([conversation]);
    await render(harness);

    const list = page.querySelector('section[aria-labelledby="conversations-title"]')!;
    expect(list.querySelector('[role="alert"]')?.textContent).toContain('El grupo se creó');
    expect(page.querySelector('#group-creator')).toBeNull();
    expect(newGroupButton(page).disabled).toBe(true);
    requests.expectNone('/api/conversations/group-1/messages?limit=30');
    list.querySelector<HTMLButtonElement>('[role="alert"] + button')!.click();
    requests.expectOne({ method: 'GET', url: '/api/conversations' }).flush([conversation, createdGroup]);
    await render(harness);
    flushEmptyHistory(createdGroup.id);
    await render(harness);
    requests.expectNone({ method: 'POST', url: '/api/conversations/group' });
    expect(list.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('section[aria-live] h2')?.textContent).toBe('Equipo');
  });

  it('returns focus to the sidebar button when cancelling group creation', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([]);
    const page = await render(harness);
    const trigger = newGroupButton(page);
    trigger.click();
    await render(harness);
    expect(document.activeElement).toBe(page.querySelector('#group-name'));
    page.querySelector<HTMLButtonElement>('#group-creator button[type="submit"] + button')!.click();
    await render(harness);
    expect(page.querySelector('#group-creator')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    requests.expectNone('/api/conversations/group');
  });

  function membersButton(page: HTMLElement) {
    return page.querySelector<HTMLButtonElement>('section[aria-live] header button[aria-expanded]');
  }

  it('opens and refreshes the members panel on demand from the group header', async () => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([createdGroup]);
    const page = await render(harness);
    page.querySelector<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button')!.click();
    flushEmptyHistory(createdGroup.id);
    await render(harness);

    const url = '/api/conversations/group-1';
    const button = membersButton(page)!;
    expect(button.textContent).toBe('Integrantes');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    requests.expectNone(url);
    button.click();
    await render(harness);
    const request = requests.expectOne({ method: 'GET', url });
    expect(request.request.headers.get('Authorization')).toBe(`Bearer ${currentUserToken}`);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe('group-members-panel');
    const details: GroupDetails = {
      groupName: createdGroup.name,
      avatarUrl: null,
      members: [{
        userId: currentUserId,
        username: 'sofia',
        displayName: 'Sofía',
        avatarUrl: null,
        role: 'MEMBER',
        joinedAt: createdGroup.createdAt,
      }],
    };
    request.flush(details);
    await render(harness);
    const panel = page.querySelector('#group-members-panel')!;
    expect(panel.querySelector('li')?.textContent).toContain('Sofía');
    expect(panel.querySelector('li')?.textContent).toContain('(Tú)');
    expect(panel.querySelector('strong')?.textContent).toBe('Miembro');

    button.click();
    await render(harness);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('#group-members-panel')).toBeNull();
    button.click();
    await render(harness);
    requests.expectOne({ method: 'GET', url }).flush(details);
  });

  it('keeps the members panel and lookup out of direct conversations', async () => {
    const { page } = await openComposer();
    expect(membersButton(page)).toBeNull();
    expect(page.querySelector('#group-members-panel')).toBeNull();
    requests.expectNone('/api/conversations/direct-1');
  });

  it('cancels the previous group lookup and only displays the selected group members', async () => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    const otherGroup: Conversation = { ...createdGroup, id: 'group-2', name: 'Proyecto' };
    requests.expectOne('/api/conversations').flush([createdGroup, otherGroup]);
    const page = await render(harness);
    const chats = page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button');
    chats[0].click();
    flushEmptyHistory(createdGroup.id);
    await render(harness);
    membersButton(page)!.click();
    await render(harness);
    const pending = requests.expectOne({ method: 'GET', url: '/api/conversations/group-1' });

    chats[1].click();
    flushEmptyHistory(otherGroup.id);
    await render(harness);
    expect(pending.cancelled).toBe(true);
    expect(membersButton(page)?.getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('#group-members-panel')).toBeNull();
    requests.expectNone('/api/conversations/group-2');

    membersButton(page)!.click();
    await render(harness);
    const details: GroupDetails = {
      groupName: otherGroup.name,
      avatarUrl: null,
      members: [{
        userId: currentUserId,
        username: 'sofia',
        displayName: 'Sofía',
        avatarUrl: null,
        role: 'ADMIN',
        joinedAt: otherGroup.createdAt,
      }],
    };
    requests.expectOne({ method: 'GET', url: '/api/conversations/group-2' }).flush(details);
    await render(harness);
    expect(page.querySelector('section[aria-live] h2')?.textContent).toBe('Proyecto');
    expect(page.querySelector('#group-members-panel li')?.textContent).toContain('Sofía');
    expect(page.querySelector('#group-members-panel strong')?.textContent).toBe('Administrador');
  });

  const groupDetailsUrl = '/api/conversations/group-1';
  const leaveGroupUrl = `${groupDetailsUrl}/members/${currentUserId}`;

  function leaveButton(page: HTMLElement) {
    return [...page.querySelectorAll<HTMLButtonElement>('#group-members-panel button')]
      .find((button) => button.textContent?.trim() === 'Salir del grupo')!;
  }

  function listedChatNames(page: HTMLElement) {
    return [...page.querySelectorAll('ul[aria-labelledby="conversations-title"] button span:not([aria-hidden])')]
      .map((label) => label.textContent);
  }

  async function openGroupForLeave({
    role = 'MEMBER',
    otherRole = 'ADMIN',
    pendingHistory = false,
  }: {
    role?: 'ADMIN' | 'MEMBER';
    otherRole?: 'ADMIN' | 'MEMBER';
    pendingHistory?: boolean;
  } = {}) {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([createdGroup, conversation]);
    const page = await render(harness);
    const chats = page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button');
    chats[0].click();
    const history = requests.expectOne({ method: 'GET', url: `${groupDetailsUrl}/messages?limit=30` });
    if (!pendingHistory) history.flush({ items: [historyMessage(1)], hasMore: false, nextBefore: null });
    await render(harness);
    const toggle = membersButton(page)!;
    toggle.click();
    await render(harness);
    const details: GroupDetails = {
      groupName: createdGroup.name,
      avatarUrl: null,
      members: [
        { userId: currentUserId, username: 'sofia', displayName: 'Sofía', role,
          avatarUrl: null, joinedAt: createdGroup.createdAt },
        { userId: user.id, username: user.username, displayName: user.displayName, role: otherRole,
          avatarUrl: null, joinedAt: createdGroup.createdAt },
      ],
    };
    requests.expectOne({ method: 'GET', url: groupDetailsUrl }).flush(details);
    await render(harness);
    return { harness, page, chats, history, toggle };
  }

  it.each(['ADMIN', 'MEMBER'] as const)('removes the selected group and returns focus after a successful %s leave', async (role) => {
    const { harness, page } = await openGroupForLeave({ role });
    expect(messageContents(page)).toEqual(['Mensaje 1']);
    enterDraft(page, 'Borrador del grupo');
    const button = leaveButton(page);
    button.click();
    button.click();
    const leave = requests.expectOne({ method: 'DELETE', url: leaveGroupUrl });
    expect(leave.request.headers.get('Authorization')).toBe(`Bearer ${currentUserToken}`);
    await render(harness);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Saliendo');
    expect(listedChatNames(page)).toEqual(['Equipo', 'Ana']);

    leave.flush(null, { status: 204, statusText: 'No Content' });
    await render(harness);
    expect(listedChatNames(page)).toEqual(['Ana']);
    expect(page.querySelector('aside [aria-pressed="true"]')).toBeNull();
    expect(page.querySelector('#group-members-panel')).toBeNull();
    expect(page.querySelector('#message-draft')).toBeNull();
    expect(messageContents(page)).toEqual([]);
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('keeps the group, role and draft when the last admin receives HTTP 409', async () => {
    const { harness, page } = await openGroupForLeave({ role: 'ADMIN', otherRole: 'MEMBER' });
    enterDraft(page, 'Borrador del administrador');
    leaveButton(page).click();
    const message = 'Designa a otro administrador antes de salir del grupo.';
    requests.expectOne({ method: 'DELETE', url: leaveGroupUrl }).flush(
      { status: 409, message }, { status: 409, statusText: 'Conflict' },
    );
    await render(harness);
    expect(listedChatNames(page)).toEqual(['Equipo', 'Ana']);
    expect(page.querySelector('section[aria-live] header h2')?.textContent).toBe('Equipo');
    expect(page.querySelector('#group-members-panel [role="alert"]')?.textContent).toBe(message);
    expect(page.querySelector('#group-members-panel strong')?.textContent).toBe('Administrador');
    expect(draftField(page).value).toBe('Borrador del administrador');
    expect(messageContents(page)).toEqual(['Mensaje 1']);
    expect(leaveButton(page).disabled).toBe(false);
    requests.expectNone({ method: 'GET', url: groupDetailsUrl });
  });

  it('finishes leaving the original group even after switching chats and cancels its pending history', async () => {
    const { harness, page, chats, history } = await openGroupForLeave({ pendingHistory: true });
    leaveButton(page).click();
    const leave = requests.expectOne({ method: 'DELETE', url: leaveGroupUrl });
    chats[1].click();
    flushEmptyHistory(conversation.id);
    await render(harness);
    enterDraft(page, 'Borrador del chat directo');

    expect(leave.cancelled).toBe(false);
    expect(history.cancelled).toBe(false);
    leave.flush(null, { status: 204, statusText: 'No Content' });
    await render(harness);
    expect(history.cancelled).toBe(true);
    expect(listedChatNames(page)).toEqual(['Ana']);
    expect(page.querySelector('section[aria-live] header h2')?.textContent).toBe('Ana');
    expect(draftField(page).value).toBe('Borrador del chat directo');
    expect(page.querySelector('aside [aria-pressed="true"]')).toBe(chats[1]);
  });

  it('ignores a late message for a departed group while applying a pending message for a confirmed group', async () => {
    const { harness, page } = await openGroupForLeave();
    const nextGroup: Conversation = { ...createdGroup, id: 'group-2', name: 'Proyecto' };
    const form = await prepareGroup(harness, page);
    form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    requests.expectOne({ method: 'POST', url: '/api/conversations/group' })
      .flush({ ...groupResponse, groupId: nextGroup.id }, { status: 201, statusText: 'Created' });
    const earlierList = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    deliveries.next(realtimeMessage(4, nextGroup.id));
    await render(harness);

    leaveButton(page).click();
    requests.expectOne({ method: 'DELETE', url: leaveGroupUrl })
      .flush(null, { status: 204, statusText: 'No Content' });
    await render(harness);
    expect(listedChatNames(page)).toEqual(['Ana']);
    deliveries.next(realtimeMessage(3, createdGroup.id));
    requests.expectNone({ method: 'GET', url: '/api/conversations' });

    earlierList.flush([createdGroup, nextGroup, conversation]);
    await render(harness);
    flushEmptyHistory(nextGroup.id);
    await render(harness);
    expect(listedChatNames(page)).toEqual(['Proyecto', 'Ana']);
    expect(page.querySelector('section[aria-live] header h2')?.textContent).toBe('Proyecto');
    expect(messageContents(page)).toEqual(['Mensaje 4']);
  });

  it('removes the group when reopening its detail confirms lost access', async () => {
    const { harness, page, toggle } = await openGroupForLeave();
    toggle.click();
    await render(harness);
    toggle.click();
    await render(harness);
    requests.expectOne({ method: 'GET', url: groupDetailsUrl })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await render(harness);

    expect(listedChatNames(page)).toEqual(['Ana']);
    expect(page.querySelector('section[aria-live] header h2')).toBeNull();
    expect(page.querySelector('aside [role="alert"]')?.textContent).toBe('Ya no tienes acceso al grupo Equipo.');
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('checks detail access after a 404 from the leave request before removing the group', async () => {
    const { harness, page } = await openGroupForLeave();
    leaveButton(page).click();
    requests.expectOne({ method: 'DELETE', url: leaveGroupUrl })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await render(harness);
    const detail = requests.expectOne({ method: 'GET', url: groupDetailsUrl });
    expect(listedChatNames(page)).toEqual(['Equipo', 'Ana']);
    detail.flush(null, { status: 404, statusText: 'Not Found' });
    await render(harness);
    expect(listedChatNames(page)).toEqual(['Ana']);
    expect(page.querySelector('section[aria-live] header h2')).toBeNull();
  });

  it('shows loading and errors, retries the conversation list, and distinguishes empty search results', async () => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush(null, { status: 500, statusText: 'Server error' });
    const page = await render(harness);
    const conversationsPanel = page.querySelector('section[aria-labelledby="conversations-title"]')!;
    const searchPanel = page.querySelector('section[aria-labelledby="search-title"]')!;
    expect(conversationsPanel.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar');
    conversationsPanel.querySelector<HTMLButtonElement>('button')!.click();
    await render(harness);
    expect(conversationsPanel.querySelector('[role="status"]')?.textContent).toBe('Cargando conversaciones…');
    requests.expectOne('/api/conversations').flush([]);
    await render(harness);
    expect(conversationsPanel.textContent).toContain('Busca un usuario para iniciar');
    expect(conversationsPanel.querySelector('[role="alert"]')).toBeNull();

    const failedSearch = await search(harness, 'ana');
    failedSearch.flush(null, { status: 500, statusText: 'Server error' });
    await render(harness);
    expect(searchPanel.querySelector('[role="alert"]')?.textContent).toContain('No se pudo buscar usuarios');

    const emptySearch = await search(harness, 'nadie');
    await render(harness);
    expect(searchPanel.querySelector('[role="status"]')?.textContent).toBe('Buscando usuarios…');
    expect(searchPanel.querySelector('[role="alert"]')).toBeNull();
    emptySearch.flush([]);
    await render(harness);
    expect(searchPanel.querySelector('[role="status"]')?.textContent).toBe('No se encontraron usuarios.');
    expect(searchPanel.querySelector('ul')).toBeNull();
  });

  async function openComposer(accessToken?: string) {
    await restoreSession(accessToken);
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([
      conversation,
      { ...conversation, id: 'direct-2', name: 'Otro chat' },
    ]);
    const page = await render(harness);
    const chats = page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button');
    chats[0].click();
    flushEmptyHistory(conversation.id);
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

  function flushEmptyHistory(conversationId: string) {
    requests.expectOne({ method: 'GET', url: `/api/conversations/${conversationId}/messages?limit=30` })
      .flush({ items: [], hasMore: false, nextBefore: null });
  }

  async function openChatWithPendingHistory(accessToken?: string) {
    await restoreSession(accessToken);
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([
      conversation,
      { ...conversation, id: 'direct-2' },
    ]);
    const page = await render(harness);
    const chats = page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button');
    chats[0].click();
    const initial = requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30` });
    await render(harness);
    return { harness, page, chats, initial };
  }

  function historyMessage(number: number) {
    return {
      messageId: `message-${number}`,
      senderId: user.id,
      senderUsername: user.username,
      content: `Mensaje ${number}`,
      createdAt: `2026-11-13T20:${String(number).padStart(2, '0')}:00Z`,
    };
  }

  function realtimeMessage(number: number, conversationId = conversation.id): Message {
    const { messageId, senderId, content, createdAt } = historyMessage(number);
    return { id: messageId, conversationId, senderId, content, createdAt };
  }

  function messageContents(page: HTMLElement) {
    return [...page.querySelectorAll('[aria-label="Mensajes"] .message-content')]
      .map((element) => element.textContent);
  }

  async function openListedGroup(harness: RouterTestingHarness, page: HTMLElement) {
    const button = [...page.querySelectorAll<HTMLButtonElement>('ul[aria-labelledby="conversations-title"] button')]
      .find((chat) => chat.querySelector('span:not([aria-hidden])')?.textContent === createdGroup.name)!;
    button.click();
    flushEmptyHistory(createdGroup.id);
    await render(harness);
  }

  it('shows live presence on direct avatars and falls back to the chat label during a drop', async () => {
    const { harness, page } = await openComposer(currentUserToken);
    await changeConnectionStatus(harness, 'connected');
    presenceChanges.next({ userId: user.id, online: true, lastSeenAt: null });
    await render(harness);
    expect(page.querySelector('.chat-summary app-avatar.online')).toBeTruthy();
    expect(page.querySelector('.conversation-header p')?.textContent).toBe('En línea');
    presenceChanges.next({ userId: user.id, online: false, lastSeenAt: '2026-11-14T12:00:00Z' });
    await render(harness);
    expect(page.querySelector('.chat-summary app-avatar.online')).toBeNull();
    expect(page.querySelector('.conversation-header p')?.textContent).toContain('Última conexión');
    await changeConnectionStatus(harness, 'reconnecting');
    expect(page.querySelector('.conversation-header p')?.textContent).toBe('Chat directo');
  });

  it('keeps the latest preview for out-of-order messages and refreshes unread counts on reconnect', async () => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    const lastMessage = { ...realtimeMessage(1), type: 'TEXT' as const };
    requests.expectOne('/api/conversations').flush([{ ...conversation, lastMessage, unreadCount: 1 }]);
    const page = await render(harness, false);
    deliveries.next(realtimeMessage(3));
    deliveries.next(realtimeMessage(2));
    deliveries.next(realtimeMessage(1));
    await render(harness, false);
    expect(page.querySelector('.chat-summary small')?.textContent).toBe('Mensaje 3');
    expect(page.querySelector('.chat-summary b')?.textContent).toBe('3');
    deliveries.next({ ...realtimeMessage(4), senderId: currentUserId });
    deliveries.next({ ...realtimeMessage(5), senderId: null, type: 'SYSTEM' });
    await render(harness, false);
    expect(page.querySelector('.chat-summary b')?.textContent).toBe('3');
    await changeConnectionStatus(harness, 'reconnecting');
    connectionStatus.set('connected');
    await render(harness, false);
    requests.expectOne('/api/presence').flush([]);
    requests.expectOne('/api/conversations').flush([{
      ...conversation, lastMessage: { ...realtimeMessage(7), type: 'TEXT' }, unreadCount: 5,
    }]);
    await render(harness, false);
    expect(page.querySelector('.chat-summary small')?.textContent).toBe('Mensaje 7');
    expect(page.querySelector('.chat-summary b')?.textContent).toBe('5');
  });

  it('previews files, deduplicates live events and acknowledges only the visible latest message', async () => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([conversation, createdGroup]);
    const page = await render(harness, false);
    const file = { id: 'a', fileName: 'guía.pdf', contentType: 'application/pdf', sizeBytes: 8 };
    const message: Message = { ...realtimeMessage(3, createdGroup.id), senderUsername: 'ana',
      type: 'ATTACHMENT', attachments: [file], content: '' };
    deliveries.next(message);
    deliveries.next(message);
    await render(harness, false);
    const row = page.querySelector<HTMLButtonElement>('.chat-summary')!;
    expect(row.textContent).toContain('ana: 📎 guía.pdf');
    expect(row.querySelector('b')?.textContent).toBe('1');
    const url = groupDetailsUrl + '/read';
    requests.expectNone(url);
    row.click();
    requests.expectOne(groupDetailsUrl + '/messages?limit=30').flush({
      items: [{ ...message, messageId: message.id }], hasMore: false, nextBefore: null,
    });
    await render(harness, false);
    const first = requests.expectOne({ method: 'POST', url });
    expect(first.request.body).toEqual({ lastReadMessageId: message.id });
    deliveries.next(realtimeMessage(4, createdGroup.id));
    await render(harness, false);
    requests.expectNone(url);
    first.flush(null);
    const second = requests.expectOne(url);
    expect(second.request.body.lastReadMessageId).toBe('message-4');
    second.flush(null, { status: 500, statusText: 'Error' });
    await render(harness, false);
    expect(row.querySelector('b')?.textContent).toBe('1');
    row.click();
    requests.expectOne(url).flush(null);
    await render(harness, false);
    expect(row.querySelector('b')).toBeNull();
  });

  it('reuses the pending initial list to confirm a group mentioned by STOMP', async () => {
    await restoreSession(currentUserToken);
    const harness = await RouterTestingHarness.create('/chat');
    const initial = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    deliveries.next(realtimeMessage(1, createdGroup.id));
    deliveries.next(realtimeMessage(2, createdGroup.id));
    requests.expectNone({ method: 'GET', url: '/api/conversations' });

    initial.flush([conversation, createdGroup]);
    const page = await render(harness);
    expect(listedChatNames(page)).toEqual(['Equipo', 'Ana']);
    await openListedGroup(harness, page);

    expect(messageContents(page)).toEqual(['Mensaje 1', 'Mensaje 2']);
    requests.expectNone({ method: 'GET', url: '/api/conversations' });
  });

  it('makes one list request for a burst and shows pending messages only after confirmation', async () => {
    const { harness, page } = await openComposer(currentUserToken);
    const first = realtimeMessage(1, createdGroup.id);
    const second = realtimeMessage(2, createdGroup.id);
    deliveries.next(second);
    deliveries.next(first);
    deliveries.next(second);
    const reload = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    await render(harness);

    expect(listedChatNames(page)).not.toContain('Equipo');
    expect(messageContents(page)).toEqual([]);
    reload.flush([conversation, createdGroup]);
    await render(harness);

    expect(listedChatNames(page)).toContain('Equipo');
    expect(page.querySelector('section[aria-live] header h2')?.textContent).toBe('Ana');
    await openListedGroup(harness, page);
    expect(messageContents(page)).toEqual([first.content, second.content]);
    requests.expectNone({ method: 'GET', url: '/api/conversations' });
  });

  it('discards messages for a group the list did not confirm', async () => {
    const { harness, page } = await openComposer(currentUserToken);
    deliveries.next(realtimeMessage(1, createdGroup.id));
    requests.expectOne({ method: 'GET', url: '/api/conversations' }).flush([conversation]);
    await render(harness);
    expect(listedChatNames(page)).not.toContain('Equipo');

    deliveries.next(realtimeMessage(2, createdGroup.id));
    requests.expectOne({ method: 'GET', url: '/api/conversations' }).flush([conversation, createdGroup]);
    await render(harness);
    await openListedGroup(harness, page);

    expect(messageContents(page)).toEqual(['Mensaje 2']);
  });

  it('discards pending messages and ignores a confirming list response after logout', async () => {
    const { harness, page } = await openComposer(currentUserToken);
    deliveries.next(realtimeMessage(1, createdGroup.id));
    const reload = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    const logout = TestBed.inject(AuthService).logout();
    requests.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    await logout;

    reload.flush([conversation, createdGroup]);
    deliveries.next(realtimeMessage(2, createdGroup.id));
    await render(harness);

    expect(listedChatNames(page)).not.toContain('Equipo');
    expect(messageContents(page)).toEqual([]);
    requests.expectNone({ method: 'GET', url: '/api/conversations' });
  });

  it.each([true, false])('shows one bubble when STOMP arrives before the POST response=%s', async (stompFirst) => {
    const { harness, page } = await openComposer();
    expect(connectRealtime).toHaveBeenCalledTimes(1);
    const message = realtimeMessage(3);
    enterDraft(page, message.content);
    submitMessage(page);
    const send = requests.expectOne({ method: 'POST', url: messagesUrl });
    await render(harness);

    const confirm = () => send.flush(message, { status: 201, statusText: 'Created' });
    const deliver = () => deliveries.next(message);

    if (stompFirst) {
      deliver();
      await render(harness);
      expect(messageContents(page)).toEqual([message.content]);
      expect(draftField(page).value).toBe(message.content);
      confirm();
    } else {
      confirm();
      await render(harness);
      expect(messageContents(page)).toEqual([message.content]);
      deliver();
    }
    await render(harness);

    expect(messageContents(page)).toEqual([message.content]);
    expect(draftField(page).value).toBe('');

    await harness.navigateByUrl('/login');
    expect(deliveries.observed).toBe(false);
  });

  it('merges live messages with a pending history page and keeps the author from history', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    deliveries.next(realtimeMessage(4));
    deliveries.next(realtimeMessage(3));
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 4']);

    initial.flush({ items: [historyMessage(3), historyMessage(2)], hasMore: false, nextBefore: null });
    await render(harness);
    deliveries.next(realtimeMessage(3));
    await render(harness);

    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3', 'Mensaje 4']);
    expect(page.querySelectorAll('.message-author')[1].textContent).toBe(user.username);
  });

  it('retains a live message for a known chat while another chat is open', async () => {
    const { harness, page, chats } = await openComposer();
    const message = realtimeMessage(3, 'direct-2');
    deliveries.next(message);
    await render(harness);
    expect(messageContents(page)).toEqual([]);

    chats[1].click();
    flushEmptyHistory('direct-2');
    await render(harness);

    expect(messageContents(page)).toEqual([message.content]);
  });

  it('orders live messages by their full timestamps when they arrive out of order within one millisecond', async () => {
    const { harness, page } = await openComposer();
    deliveries.next({ ...realtimeMessage(3), id: 'a', createdAt: '2026-11-13T20:00:00.123456Z' });
    deliveries.next({ ...realtimeMessage(2), id: 'z', createdAt: '2026-11-13T20:00:00.123Z' });
    await render(harness);

    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3']);
  });

  it('scrolls to the latest live message only when the reader is at the bottom', async () => {
    const { harness, page } = await openComposer();
    const viewport = page.querySelector<HTMLElement>('[aria-label="Historial de mensajes"]')!;
    vi.spyOn(viewport, 'clientHeight', 'get').mockReturnValue(100);
    const height = vi.spyOn(viewport, 'scrollHeight', 'get').mockReturnValue(300);
    viewport.scrollTop = 200;
    deliveries.next(realtimeMessage(2));
    height.mockReturnValue(340);
    await render(harness);
    expect(viewport.scrollTop).toBe(340);

    viewport.scrollTop = 40;
    deliveries.next(realtimeMessage(3));
    height.mockReturnValue(380);
    await render(harness);

    expect(viewport.scrollTop).toBe(40);
    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3']);
  });

  it('labels own, received and system messages and shows their creation times in the local time zone', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    const own = { ...historyMessage(1), senderId: currentUserId, senderUsername: null };
    const received = historyMessage(2);
    const system = { ...historyMessage(3), senderId: null, senderUsername: null };
    initial.flush({ items: [system, received, own], hasMore: false, nextBefore: null });
    await render(harness);

    const bubbles = [...page.querySelectorAll('[aria-label="Mensajes"] li')];
    expect(bubbles.map((bubble) => bubble.getAttribute('data-kind'))).toEqual(['own', 'received', 'system']);
    expect(bubbles.map((bubble) => bubble.querySelector('.message-author')?.textContent))
      .toEqual(['Tú', user.username, 'Sistema']);

    const times = [...page.querySelectorAll('[aria-label="Mensajes"] time')];
    const dates = [own.createdAt, received.createdAt, system.createdAt];
    const localClock = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual(dates);
    expect(times.map((time) => time.textContent?.trim()))
      .toEqual(dates.map((date) => localClock.format(new Date(date))));
  });

  it('keeps messages neutral when the current user ID is unavailable and tolerates an invalid date', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory();
    const withUsername = historyMessage(1);
    const withoutUsername = { ...historyMessage(2), senderUsername: null, createdAt: 'invalid date' };
    initial.flush({ items: [withoutUsername, withUsername], hasMore: false, nextBefore: null });
    await render(harness);

    const bubbles = [...page.querySelectorAll('[aria-label="Mensajes"] li')];
    expect(bubbles.map((bubble) => bubble.getAttribute('data-kind'))).toEqual(['unknown', 'unknown']);
    expect(bubbles.map((bubble) => bubble.querySelector('.message-author')?.textContent))
      .toEqual(['ana · Autoría sin confirmar', 'Autoría desconocida']);
    expect(bubbles[1].querySelector('time')).toBeNull();
    expect(messageContents(page)).toEqual(['Mensaje 1', 'Mensaje 2']);
  });

  function historyAction(page: HTMLElement) {
    return page.querySelector<HTMLButtonElement>('[aria-label="Historial de mensajes"] > button')!;
  }

  async function changeConnectionStatus(harness: RouterTestingHarness, status: ChatConnectionStatus) {
    const reconnect = connectionStatus() === 'reconnecting' && status === 'connected';
    connectionStatus.set(status);
    await render(harness);
    if (status === 'connected') requests.expectOne('/api/presence').flush([]);
    if (reconnect) {
      requests.expectOne('/api/conversations').flush([]);
      await render(harness);
    }
  }

  it('recovers multiple pages after a drop, deduplicates STOMP and retains the older history cursor', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    initial.flush({ items: [historyMessage(3), historyMessage(2)], hasMore: true, nextBefore: 'message-2' });
    await changeConnectionStatus(harness, 'connected');
    requests.expectNone({ method: 'GET', url: `${messagesUrl}?limit=30` });
    await changeConnectionStatus(harness, 'reconnecting');
    requests.expectNone({ method: 'GET', url: `${messagesUrl}?limit=30` });

    await changeConnectionStatus(harness, 'connected');
    const latest = requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30` });
    deliveries.next(realtimeMessage(6));
    latest.flush({ items: [historyMessage(6), historyMessage(5)], hasMore: true, nextBefore: 'message-5' });
    await render(harness);
    requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30&before=message-5` }).flush({
      items: [historyMessage(4), historyMessage(3), historyMessage(2), historyMessage(1)],
      hasMore: true,
      nextBefore: 'message-1',
    });
    await render(harness);

    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3', 'Mensaje 4', 'Mensaje 5', 'Mensaje 6']);
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);
    historyAction(page).click();
    requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30&before=message-2` })
      .flush({ items: [historyMessage(1)], hasMore: false, nextBefore: null });
    await render(harness);
    expect(messageContents(page)).toEqual([
      'Mensaje 1', 'Mensaje 2', 'Mensaje 3', 'Mensaje 4', 'Mensaje 5', 'Mensaje 6',
    ]);
  });

  it('recovers a cached background chat only when it is selected', async () => {
    const { harness, page, initial, chats } = await openChatWithPendingHistory(currentUserToken);
    initial.flush({ items: [historyMessage(3)], hasMore: false, nextBefore: null });
    await render(harness);
    chats[1].click();
    const otherMessagesUrl = '/api/conversations/direct-2/messages?limit=30';
    requests.expectOne(otherMessagesUrl).flush({ items: [historyMessage(10)], hasMore: false, nextBefore: null });
    await render(harness);
    chats[0].click();
    await changeConnectionStatus(harness, 'reconnecting');
    await changeConnectionStatus(harness, 'connected');
    requests.expectOne(`${messagesUrl}?limit=30`).flush({
      items: [historyMessage(4), historyMessage(3)], hasMore: false, nextBefore: null,
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 4']);
    requests.expectNone(otherMessagesUrl);

    chats[1].click();
    chats[1].click();
    requests.expectOne(otherMessagesUrl).flush({ items: [historyMessage(11), historyMessage(10)], hasMore: false,
      nextBefore: null });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 10', 'Mensaje 11']);
  });

  it('recovers the gap before a POST that was confirmed during the outage', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    initial.flush({ items: [historyMessage(3)], hasMore: false, nextBefore: null });
    await changeConnectionStatus(harness, 'connected');
    enterDraft(page, 'Mensaje 5');
    submitMessage(page);
    const send = requests.expectOne({ method: 'POST', url: messagesUrl });
    await render(harness);
    connectionStatus.set('reconnecting');
    send.flush(realtimeMessage(5), { status: 201, statusText: 'Created' });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 5']);

    await changeConnectionStatus(harness, 'connected');
    requests.expectOne(`${messagesUrl}?limit=30`).flush({
      items: [historyMessage(5), historyMessage(4), historyMessage(3)], hasMore: false, nextBefore: null,
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 4', 'Mensaje 5']);
  });

  it('uses the first recovered page to initialize the older cursor for an empty chat', async () => {
    const { harness, page } = await openComposer(currentUserToken);
    await changeConnectionStatus(harness, 'reconnecting');
    await changeConnectionStatus(harness, 'connected');
    requests.expectOne(`${messagesUrl}?limit=30`).flush({
      items: [historyMessage(4), historyMessage(3)], hasMore: true, nextBefore: 'message-3',
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 4']);
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);

    historyAction(page).click();
    requests.expectOne(`${messagesUrl}?limit=30&before=message-3`).flush({
      items: [historyMessage(2)], hasMore: false, nextBefore: null,
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3', 'Mensaje 4']);
  });

  it('uses a pending initial history response as the recovery anchor', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    await changeConnectionStatus(harness, 'reconnecting');
    await changeConnectionStatus(harness, 'connected');
    requests.expectNone(`${messagesUrl}?limit=30`);

    initial.flush({ items: [historyMessage(3), historyMessage(2)], hasMore: true, nextBefore: 'message-2' });
    await render(harness);
    requests.expectOne(`${messagesUrl}?limit=30`).flush({
      items: [historyMessage(4), historyMessage(3)], hasMore: true, nextBefore: 'message-3',
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3', 'Mensaje 4']);
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);
  });

  it('cancels recovery on a second drop and still uses the original anchor', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory(currentUserToken);
    initial.flush({ items: [historyMessage(3)], hasMore: false, nextBefore: null });
    await render(harness);
    await changeConnectionStatus(harness, 'reconnecting');
    await changeConnectionStatus(harness, 'connected');
    const interrupted = requests.expectOne(`${messagesUrl}?limit=30`);
    deliveries.next(realtimeMessage(5));
    await changeConnectionStatus(harness, 'reconnecting');
    expect(interrupted.cancelled).toBe(true);

    await changeConnectionStatus(harness, 'connected');
    requests.expectOne(`${messagesUrl}?limit=30`).flush({
      items: [historyMessage(5), historyMessage(4)], hasMore: true, nextBefore: 'message-4',
    });
    await render(harness);
    requests.expectOne(`${messagesUrl}?limit=30&before=message-4`).flush({
      items: [historyMessage(3)], hasMore: false, nextBefore: null,
    });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3', 'Mensaje 4', 'Mensaje 5']);
  });

  it('cancels an in-flight history recovery when leaving a group', async () => {
    const { harness, page } = await openGroupForLeave();
    await changeConnectionStatus(harness, 'reconnecting');
    await changeConnectionStatus(harness, 'connected');
    const recovery = requests.expectOne(`${groupDetailsUrl}/messages?limit=30`);

    leaveButton(page).click();
    requests.expectOne({ method: 'DELETE', url: leaveGroupUrl })
      .flush(null, { status: 204, statusText: 'No Content' });
    await render(harness);

    expect(recovery.cancelled).toBe(true);
    expect(listedChatNames(page)).toEqual(['Ana']);
    expect(messageContents(page)).toEqual([]);
  });

  function backToChats(page: HTMLElement) {
    page.querySelector<HTMLButtonElement>('section[aria-live] header button')!.click();
  }

  it('returns to the conversation list and restores the draft after a late history response', async () => {
    const { harness, page, chats, initial } = await openChatWithPendingHistory();
    const list = page.querySelector('aside')!;
    const panel = page.querySelector('section[aria-live]')!;
    expect(list.classList.contains('hidden')).toBe(true);
    expect(panel.classList.contains('hidden')).toBe(false);
    expect(document.activeElement).toBe(panel.querySelector('h2'));

    enterDraft(page, 'Borrador sin enviar');
    backToChats(page);
    await render(harness);
    expect(list.classList.contains('hidden')).toBe(false);
    expect(panel.classList.contains('hidden')).toBe(true);
    expect(chats[0].getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(chats[0]);

    initial.flush({ items: [historyMessage(3)], hasMore: false, nextBefore: null });
    await render(harness);
    expect(page.querySelector('#message-draft')).toBeNull();
    expect(document.activeElement).toBe(chats[0]);

    chats[0].click();
    await render(harness);
    expect(draftField(page).value).toBe('Borrador sin enviar');
    expect(messageContents(page)).toEqual(['Mensaje 3']);
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);
  });

  it.each([true, false])('restores focus when returning from a search result still present=%s', async (stillPresent) => {
    await restoreSession();
    const harness = await RouterTestingHarness.create('/chat');
    requests.expectOne('/api/conversations').flush([]);
    (await search(harness, 'ana')).flush([user]);
    const page = await render(harness);
    const result = page.querySelector<HTMLButtonElement>('ul[aria-label="Resultados de búsqueda"] button')!;
    result.click();
    requests.expectOne('/api/conversations/direct').flush(conversation);
    await render(harness);
    flushEmptyHistory(conversation.id);
    await render(harness);
    expect(document.activeElement).toBe(page.querySelector('section[aria-live] h2'));

    if (!stillPresent) {
      (await search(harness, 'nadie')).flush([]);
      await render(harness);
    }

    backToChats(page);
    await render(harness);
    expect(document.activeElement).toBe(stillPresent ? result : page.querySelector('h1'));
  });

  it('keeps the list visible when a direct conversation finishes opening after going back', async () => {
    const { harness, page } = await openComposer();
    const otherUser = { id: 'user-4', username: 'lucia', displayName: 'Lucía' };
    (await search(harness, 'lucia')).flush([otherUser]);
    await render(harness);
    page.querySelector<HTMLButtonElement>('ul[aria-label="Resultados de búsqueda"] button')!.click();
    const opening = requests.expectOne('/api/conversations/direct');

    backToChats(page);
    await render(harness);
    opening.flush({ ...conversation, id: 'direct-3', otherParticipant: otherUser });
    await render(harness);
    expect(page.querySelector('aside')?.textContent).toContain('Lucía');
    expect(page.querySelector('#message-draft')).toBeNull();
    expect(document.activeElement).toBe(page.querySelector('h1'));
    requests.expectNone((request) => request.url === '/api/conversations/direct-3/messages');
  });

  it('loads older pages with the server cursor and preserves messages when retrying', async () => {
    const { harness, page, chats, initial } = await openChatWithPendingHistory();
    expect(page.textContent).toContain('Cargando mensajes');
    chats[0].click();
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);
    initial.flush({ items: [historyMessage(3), historyMessage(2)], hasMore: true, nextBefore: 'message-2' });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3']);
    expect(page.querySelector('[aria-label="Mensajes"]')?.textContent).toContain('ana');

    historyAction(page).click();
    await render(harness);
    expect(historyAction(page).disabled).toBe(true);
    historyAction(page).click();
    requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30&before=message-2` })
      .flush(null, { status: 500, statusText: 'Server error' });
    await render(harness);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron cargar');
    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3']);

    historyAction(page).click();
    requests.expectOne({ method: 'GET', url: `${messagesUrl}?limit=30&before=message-2` })
      .flush({ items: [historyMessage(2), historyMessage(1)], hasMore: false, nextBefore: null });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 1', 'Mensaje 2', 'Mensaje 3']);
    expect(historyAction(page)).toBeNull();
  });

  it('retries a failed initial page without sending before and shows an empty history', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory();
    initial.flush(null, { status: 500, statusText: 'Server error' });
    await render(harness);
    historyAction(page).click();
    flushEmptyHistory(conversation.id);
    await render(harness);

    expect(page.textContent).toContain('Aún no hay mensajes');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(historyAction(page)).toBeNull();
  });

  it('keeps the visible message at the same offset when an earlier page arrives', async () => {
    const { harness, page, initial } = await openChatWithPendingHistory();
    const viewport = page.querySelector<HTMLElement>('[aria-label="Historial de mensajes"]')!;
    expect(viewport.contains(draftField(page))).toBe(false);
    expect(viewport.tabIndex).toBe(0);
    vi.spyOn(viewport, 'scrollHeight', 'get').mockReturnValue(300);

    initial.flush({ items: [historyMessage(3), historyMessage(2)], hasMore: true, nextBefore: 'message-2' });
    await render(harness);
    expect(viewport.scrollTop).toBe(300);

    const anchor = viewport.querySelector('.message-bubble')!;
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 300, 200));
    vi.spyOn(anchor, 'getBoundingClientRect').mockImplementation(() => {
      const precedingHeight = anchor.previousElementSibling ? 80 : 0;
      return new DOMRect(0, 130 + precedingHeight - viewport.scrollTop, 180, 70);
    });

    viewport.scrollTop = 0;
    historyAction(page).click();
    const older = requests.expectOne(`${messagesUrl}?limit=30&before=message-2`);
    viewport.scrollTop = 35;
    const offset = anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    older.flush({ items: [historyMessage(1)], hasMore: false, nextBefore: null });
    await render(harness);

    expect(messageContents(page)).toEqual(['Mensaje 1', 'Mensaje 2', 'Mensaje 3']);
    expect(anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top).toBe(offset);
    expect(viewport.scrollTop).toBe(115);
  });

  it('keeps late history responses in their original conversation and reuses loaded pages', async () => {
    const { harness, page, chats, initial } = await openChatWithPendingHistory();
    chats[1].click();
    requests.expectOne({ method: 'GET', url: '/api/conversations/direct-2/messages?limit=30' })
      .flush({ items: [historyMessage(10)], hasMore: false, nextBefore: null });
    await render(harness);
    const viewport = page.querySelector<HTMLElement>('[aria-label="Historial de mensajes"]')!;
    viewport.scrollTop = 25;
    initial.flush({ items: [historyMessage(3)], hasMore: false, nextBefore: null });
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 10']);
    expect(viewport.scrollTop).toBe(25);

    chats[0].click();
    await render(harness);
    expect(messageContents(page)).toEqual(['Mensaje 3']);
    requests.expectNone((request) => request.method === 'GET' && request.url === messagesUrl);
  });

  it.each([true, false])('deduplicates a sent message when confirmation arrives first=%s', async (confirmationFirst) => {
    const { harness, page, initial } = await openChatWithPendingHistory();
    enterDraft(page, 'Mensaje 3');
    submitMessage(page);
    const send = requests.expectOne({ method: 'POST', url: messagesUrl });
    await render(harness);
    const confirm = () => send.flush({
      id: 'message-3', conversationId: conversation.id, senderId: user.id,
      content: 'Mensaje 3', createdAt: historyMessage(3).createdAt,
    }, { status: 201, statusText: 'Created' });
    const load = () => initial.flush({
      items: [historyMessage(4), historyMessage(3), historyMessage(2)], hasMore: false, nextBefore: null,
    });

    if (confirmationFirst) {
      confirm();
      await render(harness);
      load();
    } else {
      load();
      await render(harness);
      confirm();
    }
    await render(harness);

    expect(messageContents(page)).toEqual(['Mensaje 2', 'Mensaje 3', 'Mensaje 4']);
    expect(draftField(page).value).toBe('');
  });

  it('uploads a file without text and downloads it through the authenticated client', async () => {
    const { harness, page } = await openComposer();
    const picker = page.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File(['pdf'], 'guía.pdf', { type: 'application/pdf' });
    Object.defineProperty(picker, 'files', { value: [file] });
    picker.dispatchEvent(new Event('change'));
    await render(harness);
    submitMessage(page);
    const upload = requests.expectOne('/api/conversations/' + conversation.id + '/attachments');
    expect(upload.request.method).toBe('POST');
    expect(upload.request.body.get('file').name).toBe(file.name);
    expect(upload.request.body.has('content')).toBe(false);
    upload.flush({
      id: 'message-1', conversationId: conversation.id, senderId: user.id,
      type: 'ATTACHMENT', content: '', createdAt: conversation.createdAt,
      attachments: [{ id: 'a1', fileName: file.name, contentType: file.type, sizeBytes: file.size }],
    });
    await render(harness);
    const button = page.querySelector<HTMLButtonElement>('.message-bubble button')!;
    expect(button.textContent).toContain(file.name);
    button.click();
    const download = requests.expectOne('/api/attachments/a1');
    expect(download.request.responseType).toBe('blob');
    download.flush(null, { status: 404, statusText: 'Not Found' });
    await render(harness);
    expect(page.textContent).toContain('No se pudo descargar');
  });

  it('blocks blank and repeated submissions and only shows the confirmed message', async () => {
    const { harness, page } = await openComposer();
    const sendButton = draftField(page).form!.querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(sendButton.disabled).toBe(true);
    enterDraft(page, '  \n ');
    submitMessage(page);
    requests.expectNone(messagesUrl);

    enterDraft(page, 'Hola');
    submitMessage(page);
    submitMessage(page);
    await render(harness);
    expect(sendButton.disabled).toBe(true);
    expect(page.querySelector('[aria-label="Mensajes"]')).toBeNull();
    const send = requests.expectOne({ method: 'POST', url: messagesUrl });
    expect(send.request.body).toEqual({ content: 'Hola' });
    send.flush({
      id: 'message-1', conversationId: conversation.id, senderId: user.id,
      content: 'Hola', createdAt: conversation.createdAt,
    }, { status: 201, statusText: 'Created' });
    await render(harness);
    expect(messageContents(page)).toEqual(['Hola']);
    expect(draftField(page).value).toBe('');
  });

  it('keeps a failed draft in its original chat and lets the user retry', async () => {
    const { harness, page, chats } = await openComposer();
    enterDraft(page, 'Reintentar');
    submitMessage(page);
    const send = requests.expectOne(messagesUrl);
    chats[1].click();
    flushEmptyHistory('direct-2');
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
    flushEmptyHistory('direct-2');
    await render(harness);
    enterDraft(page, 'Borrador del segundo chat');
    submitMessage(page);
    requests.expectNone('/api/conversations/direct-2/messages');
    send.flush({
      id: 'message-late', conversationId: conversation.id, senderId: user.id,
      content: 'Para el primer chat', createdAt: conversation.createdAt,
    }, { status: 201, statusText: 'Created' });
    await render(harness);
    expect(page.querySelector('[aria-label="Mensajes"]')).toBeNull();
    expect(draftField(page).value).toBe('Borrador del segundo chat');

    chats[0].click();
    await render(harness);
    expect(messageContents(page)).toEqual(['Para el primer chat']);
    expect(draftField(page).value).toBe('');
  });
});
