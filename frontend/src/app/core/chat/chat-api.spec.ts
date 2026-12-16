import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, authInterceptor } from '../auth/auth';
import type { User } from '../auth/auth';
import { ChatApi } from './chat-api';
import type { Conversation, CreateGroupResponse, GroupDetails, GroupMember, Message, PatchGroupResponse } from './chat-api';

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
  lastMessage: null,
  unreadCount: 0,
};
const groupId = 'group/1';
const invitee = { id: 'user/2', username: 'luz', displayName: null };
const groupMembers: GroupMember[] = [
  {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: null,
    role: 'ADMIN',
    joinedAt: conversation.createdAt,
  },
  {
    userId: invitee.id,
    username: invitee.username,
    displayName: invitee.displayName,
    avatarUrl: null,
    role: 'MEMBER',
    joinedAt: conversation.createdAt,
  },
];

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
    const match: User = { ...user, avatarUrl: 'https://example.com/ana.png' };
    const result = firstValueFrom(api.searchUsers('an&'));
    const request = requests.expectOne({ method: 'GET', url: '/api/users?search=an%26' });
    expect(request.request.params.get('search')).toBe('an&');
    expect(request.request.body).toBeNull();
    request.flush([match]);
    expect(await result).toEqual([match]);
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

  it('creates a group and returns its groupId and members on HTTP 201', async () => {
    const group: CreateGroupResponse = {
      groupId,
      name: 'Amigos',
      avatarUrl: null,
      members: groupMembers,
    };
    const result = firstValueFrom(
      api.createGroup({ name: group.name, memberUsernames: [invitee.username] }),
    );
    const request = requests.expectOne({ method: 'POST', url: '/api/conversations/group' });
    expect(request.request.body).toEqual({ name: 'Amigos', memberUsernames: ['luz'] });
    request.flush(group, { status: 201, statusText: 'Created' });
    expect(await result).toEqual(group);
  });

  it('returns group details with the group name and member roles on HTTP 200', async () => {
    const details: GroupDetails = { groupName: 'Amigos', avatarUrl: null, members: groupMembers };
    const result = firstValueFrom(api.getGroupDetails(groupId));
    const request = requests.expectOne({ method: 'GET', url: '/api/conversations/group%2F1' });
    expect(request.request.body).toBeNull();
    request.flush(details);
    expect(await result).toEqual(details);
  });

  it('patches the encoded group URL with only the name and returns the saved avatar', async () => {
    const result = firstValueFrom(api.updateGroup(groupId, { name: 'Equipo' }));
    const request = requests.expectOne({ method: 'PATCH', url: '/api/conversations/group%2F1' });
    expect(request.request.body).toStrictEqual({ name: 'Equipo' });
    const updated: PatchGroupResponse = { name: 'Equipo', avatarUrl: 'https://example.com/group.png' };
    request.flush(updated);
    expect(await result).toEqual(updated);
  });

  it('sends an explicit null to remove the group avatar without changing the name', async () => {
    const result = firstValueFrom(api.updateGroup(groupId, { avatarUrl: null }));
    const request = requests.expectOne({ method: 'PATCH', url: '/api/conversations/group%2F1' });
    expect(request.request.body).toStrictEqual({ avatarUrl: null });
    const updated: PatchGroupResponse = { name: 'Amigos', avatarUrl: null };
    request.flush(updated);
    expect(await result).toEqual(updated);
  });

  it('posts the username and returns the added user on HTTP 200', async () => {
    const result = firstValueFrom(api.addGroupMember(groupId, invitee.username));
    const request = requests.expectOne({
      method: 'POST',
      url: '/api/conversations/group%2F1/members',
    });
    expect(request.request.body).toEqual({ username: 'luz' });
    request.flush(invitee);
    expect(await result).toEqual(invitee);
  });

  it('deletes a group membership and completes on HTTP 204', async () => {
    const result = firstValueFrom(api.removeGroupMember(groupId, invitee.id));
    const request = requests.expectOne({
      method: 'DELETE',
      url: '/api/conversations/group%2F1/members/user%2F2',
    });
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(await result).toBeNull();
  });

  it('promotes a group member with a bodyless PUT and completes on HTTP 204', async () => {
    const result = firstValueFrom(api.promoteGroupMember(groupId, invitee.id));
    const request = requests.expectOne({
      method: 'PUT',
      url: '/api/conversations/group%2F1/members/user%2F2/admin',
    });
    expect(request.request.body).toBeNull();
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(await result).toBeNull();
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
