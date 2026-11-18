import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, authInterceptor } from '../auth/auth';
import { ChatApi } from './chat-api';
import type { Conversation, Message } from './chat-api';

const user = { id: 'user-1', username: 'ana', displayName: 'Ana' };
const conversation: Conversation = {
  id: 'conversation-1',
  type: 'DIRECT',
  name: '',
  avatarUrl: '',
  directKey: 'user-1:user-2',
  createdBy: user,
  createdAt: '2026-11-13T20:00:00Z',
  otherParticipant: user,
};

describe('ChatApi', () => {
  let api: ChatApi;
  let requests: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    api = TestBed.inject(ChatApi);
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => requests.verify());

  it('sends the username prefix as a search parameter and returns matching users', async () => {
    const result = firstValueFrom(api.searchUsers('an&'));
    const request = requests.expectOne({ method: 'GET', url: '/api/users?search=an%26' });
    expect(request.request.params.get('search')).toBe('an&');
    expect(request.request.body).toBeNull();
    request.flush([user]);
    expect(await result).toEqual([user]);
  });

  it('lists conversations using the current session bearer token', async () => {
    const login = firstValueFrom(TestBed.inject(AuthService).login(user.username, 'clave'));
    requests.expectOne('/api/auth/login').flush({ accessToken: 'session-token', user });
    await login;

    const result = firstValueFrom(api.listConversations());
    const request = requests.expectOne({ method: 'GET', url: '/api/conversations' });
    expect(request.request.headers.get('Authorization')).toBe('Bearer session-token');
    expect(request.request.body).toBeNull();
    request.flush([conversation]);
    expect(await result).toEqual([conversation]);
  });

  it.each([
    { status: 201, statusText: 'Created' },
    { status: 200, statusText: 'OK' },
  ])('returns the direct conversation on HTTP $status', async ({ status, statusText }) => {
    const result = firstValueFrom(api.openDirect(user.username));
    const request = requests.expectOne({ method: 'POST', url: '/api/conversations/direct' });
    expect(request.request.body).toEqual({ username: user.username });
    request.flush(conversation, { status, statusText });
    expect(await result).toEqual(conversation);
  });

  it.each([undefined, 'cursor-id'])('loads history with before=%s and normalizes message IDs', async (before) => {
    const result = firstValueFrom(api.getMessageHistory('conversation/1', before));
    const request = requests.expectOne((request) => request.method === 'GET'
      && request.url === '/api/conversations/conversation%2F1/messages');
    expect(request.request.params.get('limit')).toBe('30');
    expect(request.request.params.get('before')).toBe(before ?? null);
    request.flush({
      items: [{ messageId: 'message-1', senderId: user.id, senderUsername: user.username,
        content: 'Hola', createdAt: conversation.createdAt }],
      hasMore: true,
      nextBefore: 'message-1',
    });
    expect(await result).toEqual({
      items: [{ id: 'message-1', conversationId: 'conversation/1', senderId: user.id,
        senderUsername: user.username, content: 'Hola', createdAt: conversation.createdAt }],
      hasMore: true,
      nextBefore: 'message-1',
    });
  });

  it('posts text to the conversation and returns the message confirmed by the server', async () => {
    const message: Message = {
      id: 'message-1',
      conversationId: conversation.id,
      senderId: user.id,
      content: 'Hola, Ana',
      createdAt: '2026-11-13T20:01:00Z',
    };
    const result = firstValueFrom(api.sendMessage(conversation.id, message.content));
    const request = requests.expectOne({
      method: 'POST',
      url: '/api/conversations/conversation-1/messages',
    });
    expect(request.request.body).toEqual({ content: message.content });
    request.flush(message, { status: 201, statusText: 'Created' });
    expect(await result).toEqual(message);
  });
});
