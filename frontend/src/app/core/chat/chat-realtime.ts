import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { Client } from '@stomp/stompjs';
import { Subject } from 'rxjs';
import { AuthService } from '../auth/auth';
import type { Message } from './chat-api';

export type ChatConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

const messageDestination = '/user/queue/messages';

function isChatMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false;

  const { id, conversationId, senderId, senderUsername, content, createdAt } =
    value as Record<string, unknown>;
  return typeof id === 'string' && id.length > 0
    && typeof conversationId === 'string' && conversationId.length > 0
    && (senderId === null || typeof senderId === 'string')
    && (senderUsername == null || typeof senderUsername === 'string')
    && typeof content === 'string'
    && typeof createdAt === 'string' && Number.isFinite(Date.parse(createdAt));
}

@Injectable()
export class ChatRealtimeService {
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly incomingMessages = new Subject<Message>();
  private readonly connectionStatus = signal<ChatConnectionStatus>('disconnected');
  private readonly client: Client;
  private userId: string | null = null;

  readonly messages$ = this.incomingMessages.asObservable();
  readonly status = this.connectionStatus.asReadonly();

  constructor() {
    const url = new URL('/api/ws', this.document.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';

    this.client = new Client({
      brokerURL: url.href,
      reconnectDelay: 5000,
      connectionTimeout: 10000,
      beforeConnect: () => this.prepareConnection(),
      onConnect: () => {
        if (!this.isActiveSession()) {
          this.close('disconnected');
          return;
        }

        this.client.subscribe(messageDestination, (frame) => this.receive(frame.body));
        this.connectionStatus.set('connected');
      },
      onWebSocketClose: () => {
        if (this.client.active) this.connectionStatus.set('reconnecting');
      },
      onStompError: () => this.close('error'),
    });

    effect(() => {
      const currentUserId = this.auth.currentUserId();
      if (this.client.active && this.userId !== currentUserId) this.close('disconnected');
    });

    this.destroyRef.onDestroy(() => {
      this.close('disconnected');
      this.incomingMessages.complete();
    });
  }

  connect(): void {
    if (this.userId || this.destroyRef.destroyed) return;

    this.userId = this.auth.currentUserId();
    if (!this.userId) return;

    this.connectionStatus.set('connecting');
    this.client.activate();
  }

  private async prepareConnection(): Promise<void> {
    try {
      const token = await this.auth.getValidAccessToken();
      if (!this.client.active) return;

      if (!token || !this.isActiveSession()) {
        this.close('disconnected');
        return;
      }

      this.client.connectHeaders = { Authorization: `Bearer ${token}` };
    } catch {
      if (this.client.active) this.close('error');
    }
  }

  private isActiveSession(): boolean {
    return this.client.active && !this.destroyRef.destroyed && this.auth.currentUserId() === this.userId;
  }

  private receive(body: string): void {
    if (!this.isActiveSession()) return;

    let message: unknown;
    try {
      message = JSON.parse(body);
    } catch {
      return;
    }

    if (isChatMessage(message)) this.incomingMessages.next(message);
  }

  private close(status: 'disconnected' | 'error'): void {
    this.connectionStatus.set(status);
    this.client.connectHeaders = {};
    void this.client.deactivate({ force: true });
  }
}
