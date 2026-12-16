import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import type { User } from '../auth/auth';

export interface Presence {
  userId: string;
  online: boolean;
  lastSeenAt: string | null;
}

export interface LastMessage {
  id: string;
  senderId: string | null;
  senderUsername?: string | null;
  type: 'TEXT' | 'ATTACHMENT' | 'SYSTEM';
  content: string;
  createdAt: string;
  fileName?: string | null;
}

export interface Conversation {
  lastMessage: LastMessage | null;
  unreadCount: number;
  id: string;
  type: 'DIRECT' | 'GROUP';
  name: string;
  avatarUrl: string;
  directKey: string | null;
  createdBy: User;
  createdAt: string;
  otherParticipant: User | null;
}

export interface GroupMember {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: 'ADMIN' | 'MEMBER';
  joinedAt: string;
}

export interface CreateGroupRequest {
  name: string;
  memberUsernames: string[];
  avatarUrl?: string | null;
}

export interface CreateGroupResponse {
  groupId: string;
  name: string;
  avatarUrl: string | null;
  members: GroupMember[];
}

export interface GroupDetails {
  groupName: string;
  avatarUrl: string | null;
  members: GroupMember[];
}

export interface PatchGroupRequest {
  name?: string;
  avatarUrl?: string | null;
}

export interface PatchGroupResponse {
  name: string;
  avatarUrl: string | null;
}

type AddedGroupMember = Omit<User, 'displayName'> & { displayName: string | null };

export interface Attachment {
  id: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
}

interface MessageDetails {
  type?: 'TEXT' | 'SYSTEM' | 'ATTACHMENT';
  attachments?: Attachment[];
}

export interface Message extends MessageDetails {
  id: string;
  conversationId: string;
  senderId: string | null;
  senderUsername?: string | null;
  content: string;
  createdAt: string;
}

interface HistoryMessage extends MessageDetails {
  messageId: string;
  senderId: string | null;
  senderUsername: string | null;
  content: string;
  createdAt: string;
}

interface MessageHistoryResponse {
  items: HistoryMessage[];
  hasMore: boolean;
  nextBefore: string | null;
}

export interface MessageHistory {
  items: Message[];
  hasMore: boolean;
  nextBefore: string | null;
}

const conversationsUrl = '/api/conversations';

@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);

  searchUsers(prefix: string) {
    return this.http.get<User[]>('/api/users', { params: { search: prefix } });
  }

  listPresence() {
    return this.http.get<Presence[]>('/api/presence');
  }

  listConversations() {
    return this.http.get<Conversation[]>(conversationsUrl);
  }

  openDirect(username: string) {
    return this.http.post<Conversation>(`${conversationsUrl}/direct`, { username });
  }

  createGroup(request: CreateGroupRequest) {
    return this.http.post<CreateGroupResponse>(`${conversationsUrl}/group`, request);
  }

  getGroupDetails(conversationId: string) {
    const id = encodeURIComponent(conversationId);
    return this.http.get<GroupDetails>(`${conversationsUrl}/${id}`);
  }

  updateGroup(conversationId: string, request: PatchGroupRequest) {
    const id = encodeURIComponent(conversationId);
    return this.http.patch<PatchGroupResponse>(`${conversationsUrl}/${id}`, request);
  }

  addGroupMember(conversationId: string, username: string) {
    const id = encodeURIComponent(conversationId);
    return this.http.post<AddedGroupMember>(`${conversationsUrl}/${id}/members`, { username });
  }

  removeGroupMember(conversationId: string, userId: string) {
    const id = encodeURIComponent(conversationId);
    const memberId = encodeURIComponent(userId);
    return this.http.delete<void>(`${conversationsUrl}/${id}/members/${memberId}`);
  }

  promoteGroupMember(conversationId: string, userId: string) {
    const id = encodeURIComponent(conversationId);
    const memberId = encodeURIComponent(userId);
    return this.http.put<void>(`${conversationsUrl}/${id}/members/${memberId}/admin`, null);
  }

  markRead(conversationId: string, lastReadMessageId: string) {
    const id = encodeURIComponent(conversationId);
    return this.http.post<void>(`${conversationsUrl}/${id}/read`, { lastReadMessageId });
  }

  getMessageHistory(conversationId: string, before?: string) {
    const id = encodeURIComponent(conversationId);
    const params: Record<string, string> = { limit: '30' };
    if (before) params['before'] = before;

    return this.http.get<MessageHistoryResponse>(`${conversationsUrl}/${id}/messages`, { params }).pipe(
      map((response): MessageHistory => ({
        ...response,
        items: response.items.map(({ messageId, ...message }) => ({
          ...message,
          id: messageId,
          conversationId,
        })),
      })),
    );
  }

  upload(conversationId: string, file: File, content: string) {
    const body = new FormData();
    body.append('file', file);
    if (content.trim()) body.append('content', content);
    return this.http.post<Message>(`${conversationsUrl}/${encodeURIComponent(conversationId)}/attachments`, body);
  }

  download(id: string) {
    return this.http.get(`/api/attachments/${encodeURIComponent(id)}`, { responseType: 'blob' });
  }

  sendMessage(conversationId: string, content: string) {
    const id = encodeURIComponent(conversationId);
    return this.http.post<Message>(`${conversationsUrl}/${id}/messages`, { content });
  }
}
