import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { User } from '../auth/auth';

export interface Conversation {
  id: string;
  type: 'DIRECT' | 'GROUP';
  name: string;
  avatarUrl: string;
  directKey: string | null;
  createdBy: User;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string | null;
  content: string;
  createdAt: string;
}

const conversationsUrl = '/api/conversations';

@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);

  searchUsers(prefix: string) {
    return this.http.get<User[]>('/api/users', { params: { search: prefix } });
  }

  listConversations() {
    return this.http.get<Conversation[]>(conversationsUrl);
  }

  openDirect(username: string) {
    return this.http.post<Conversation>(`${conversationsUrl}/direct`, { username });
  }

  sendMessage(conversationId: string, content: string) {
    const id = encodeURIComponent(conversationId);
    return this.http.post<Message>(`${conversationsUrl}/${id}/messages`, { content });
  }
}
