import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { filter, firstValueFrom, Subject, takeUntil } from 'rxjs';
import { AuthService, type User } from '../../core/auth/auth';
import { ChatApi } from '../../core/chat/chat-api';
import type { Attachment, Conversation, LastMessage, Message } from '../../core/chat/chat-api';
import { ChatPresence } from '../../core/chat/chat-presence';
import { ChatRealtimeService } from '../../core/chat/chat-realtime';
import { Avatar } from '../../shared/avatar';
import { GroupCreate } from './group-create';
import { GroupMembers } from './group-members';
import { byActivity, compareMessages, type Cursor } from './message-order';

interface MessageHistoryState {
  loaded: boolean;
  loading: boolean;
  error: boolean;
  hasMore: boolean;
  nextBefore: string | null;
}

interface HistoryRecovery {
  anchorId: string | null;
  loading: boolean;
}

interface GroupLeaveState {
  pending: boolean;
  error: string;
}

function withoutConversationEntry<T>(entries: Partial<Record<string, T>>, conversationId: string) {
  const remaining = { ...entries };
  delete remaining[conversationId];
  return remaining;
}

type MessageKind = 'own' | 'received' | 'system' | 'unknown';

const messageTimeFormat = new Intl.DateTimeFormat('es', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

@Component({
  selector: 'app-chat-page',
  imports: [FormsModule, RouterLink, Avatar, GroupCreate, GroupMembers],
  providers: [ChatRealtimeService, ChatPresence],
  templateUrl: './chat-page.html',
  styleUrl: './chat-page.css',
})
export class ChatPage {
  private readonly api = inject(ChatApi);
  private readonly auth = inject(AuthService);
  protected readonly presence = inject(ChatPresence);
  private readonly realtime = inject(ChatRealtimeService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sessionUserId = this.auth.currentUserId();
  private readonly conversationRemoved = new Subject<string>();
  private readonly groupsRemovedDuringListLoad = new Set<string>();
  private readonly pendingRealtimeMessages = new Map<string, Map<string, Message>>();
  private readonly historyRecoveries = new Map<string, HistoryRecovery>();
  private readonly historyRecoveryInterrupted = new Subject<void>();
  private readonly chatsHeading = viewChild.required<ElementRef<HTMLHeadingElement>>('chatsHeading');
  private readonly conversationHeading = viewChild<ElementRef<HTMLHeadingElement>>('conversationHeading');
  private readonly historyViewport = viewChild<ElementRef<HTMLDivElement>>('historyViewport');
  private readonly groupCreateButton = viewChild.required<ElementRef<HTMLButtonElement>>('groupCreateButton');
  private conversationTrigger: HTMLButtonElement | null = null;
  private conversationsRequest = 0;
  private refreshOnReconnect = false;
  private readonly reading = new Set<string>();
  // Incoming frames can be out of order. A server snapshot already counts everything up to this cursor.
  private readonly countedThrough = new Map<string, Cursor>();
  protected prefix = '';
  protected readonly conversations = signal<Conversation[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(() =>
    this.conversations().find((conversation) => conversation.id === this.selectedId()),
  );
  protected readonly users = signal<User[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly listError = signal(false);
  protected readonly searching = signal(false);
  protected readonly opening = signal<string | null>(null);
  protected readonly searchError = signal('');
  protected readonly groupFormOpen = signal(false);
  protected readonly pendingGroupId = signal<string | null>(null);
  protected readonly groupMembersOpen = signal(false);
  protected readonly groupLeaves = signal<Partial<Record<string, GroupLeaveState>>>({});
  protected readonly groupAccessMessage = signal('');
  protected readonly drafts = signal<Partial<Record<string, string>>>({});
  protected readonly messages = signal<Partial<Record<string, Message[]>>>({});
  protected readonly history = signal<Partial<Record<string, MessageHistoryState>>>({});
  protected readonly files = signal<Partial<Record<string, File>>>({});
  protected readonly downloads = signal<Partial<Record<string, 'pending' | 'failed'>>>({});
  protected readonly sendErrors = signal<Partial<Record<string, string>>>({});
  protected readonly sendingId = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.isCurrentSession()) return;
      this.pendingRealtimeMessages.clear();
      this.historyRecoveries.clear();
      this.historyRecoveryInterrupted.next();
    });
    effect(() => {
      const status = this.realtime.status();
      untracked(() => {
        if (status !== 'connected') {
          this.historyRecoveryInterrupted.next();
          if (status === 'reconnecting') {
            this.refreshOnReconnect = true;
            this.markHistoryForRecovery();
          }
          return;
        }

        if (this.refreshOnReconnect) {
          this.refreshOnReconnect = false;
          void this.loadConversations();
        }
        const conversationId = this.selectedId();
        if (conversationId) void this.recoverHistory(conversationId);
      });
    });
    this.realtime.messages$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((message) => {
      this.receiveRealtimeMessage(message);
    });
    void this.loadConversations();
    this.realtime.connect();
  }

  protected async loadConversations() {
    const request = ++this.conversationsRequest;
    const snapshot = new Map(this.conversations().map(chat => [chat.id, chat]));
    this.groupsRemovedDuringListLoad.clear();
    this.loading.set(true);
    this.listError.set(false);
    try {
      const listed = await firstValueFrom(this.api.listConversations().pipe(
        takeUntilDestroyed(this.destroyRef),
      ), { defaultValue: null });
      if (!listed || request !== this.conversationsRequest || !this.isCurrentSession()) return;
      const conversations = listed.filter((conversation) => !this.groupsRemovedDuringListLoad.has(conversation.id));
      this.conversations.update((current) => {
        const byId = new Map(conversations.map((conversation) => [conversation.id, conversation]));
        for (const conversation of current) {
          const fresh = byId.get(conversation.id);
          const prior = snapshot.get(conversation.id);
          if (!fresh) {
            byId.set(conversation.id, conversation);
          } else if (conversation.lastMessage && (!fresh.lastMessage ||
              compareMessages(conversation.lastMessage, fresh.lastMessage) > 0 ||
              (conversation.lastMessage.id === fresh.lastMessage.id && prior?.unreadCount !== conversation.unreadCount))) {
            byId.set(conversation.id, { ...fresh, lastMessage: conversation.lastMessage, unreadCount: conversation.unreadCount });
          }
        }
        const merged = [...byId.values()];
        return merged.some(chat => chat.lastMessage) ? merged.sort(byActivity) : merged;
      });
      if (conversations.some(chat => chat.otherParticipant && !snapshot.has(chat.id) && this.pendingRealtimeMessages.has(chat.id))) {
        this.presence.refresh();
      }
      for (const conversation of conversations) {
        if (conversation.lastMessage) this.rememberCursor(conversation.id, conversation.lastMessage);
        const pending = this.pendingRealtimeMessages.get(conversation.id);
        if (pending) this.mergeMessages(conversation.id, [...pending.values()]);
      }

      afterNextRender(() => this.readVisible(), { injector: this.injector });
      const groupId = this.pendingGroupId();
      if (groupId) {
        if (!conversations.some((conversation) => conversation.id === groupId)) {
          this.listError.set(true);
          return;
        }
        this.pendingGroupId.set(null);
        this.selectConversation(groupId, this.groupCreateButton().nativeElement);
      }
    } catch {
      if (request === this.conversationsRequest && this.isCurrentSession()) this.listError.set(true);
    } finally {
      if (request === this.conversationsRequest) {
        this.pendingRealtimeMessages.clear();
        this.loading.set(false);
      }
    }
  }

  protected openCreatedGroup(groupId: string) {
    this.groupFormOpen.set(false);
    this.pendingGroupId.set(groupId);
    void this.loadConversations();
  }

  protected closeGroupForm() {
    this.groupFormOpen.set(false);
    afterNextRender(() => this.groupCreateButton().nativeElement.focus(), { injector: this.injector });
  }

  protected async search() {
    const prefix = this.prefix.trim();
    if (!prefix || this.searching() || this.opening()) return;

    this.searching.set(true);
    this.searchError.set('');
    this.users.set(null);
    try {
      this.users.set(await firstValueFrom(this.api.searchUsers(prefix)));
    } catch {
      this.searchError.set('No se pudo buscar usuarios. Vuelve a intentarlo.');
    } finally {
      this.searching.set(false);
    }
  }

  protected async openDirect(user: User, trigger: HTMLButtonElement) {
    if (this.opening()) return;

    const selection = this.selectedId();
    this.opening.set(user.id);
    this.searchError.set('');
    try {
      const conversation = await firstValueFrom(this.api.openDirect(user.username));
      this.presence.refresh();
      if (conversation.lastMessage) this.rememberCursor(conversation.id, conversation.lastMessage);
      this.conversations.update((current) =>
        current.some((item) => item.id === conversation.id)
          ? current.map((item) => item.id === conversation.id ? conversation : item)
          : [conversation, ...current],
      );
      if (this.selectedId() === selection) this.selectConversation(conversation.id, trigger);
    } catch {
      this.searchError.set('No se pudo abrir la conversación. Vuelve a intentarlo.');
    } finally {
      this.opening.set(null);
    }
  }

  protected selectConversation(conversationId: string, trigger: HTMLButtonElement) {
    const changed = this.selectedId() !== conversationId;
    this.conversationTrigger = trigger;
    this.groupAccessMessage.set('');
    if (changed) this.groupMembersOpen.set(false);
    this.selectedId.set(conversationId);
    if (!this.history()[conversationId]?.loaded) {
      void this.loadHistory(conversationId);
    } else {
      if (changed) this.scrollHistoryToEnd(conversationId);
      void this.recoverHistory(conversationId);
      if (!changed) this.readVisible();
    }

    afterNextRender(() => {
      if (this.selectedId() === conversationId) {
        this.conversationHeading()?.nativeElement.focus({ preventScroll: true });
      }
    }, { injector: this.injector });
  }

  protected backToChats() {
    const trigger = this.conversationTrigger;
    this.conversationTrigger = null;
    this.groupMembersOpen.set(false);
    this.selectedId.set(null);

    afterNextRender(() => {
      if (this.selectedId() !== null) return;
      const target = trigger?.isConnected && !trigger.disabled ? trigger : this.chatsHeading().nativeElement;
      target.focus();
    }, { injector: this.injector });
  }

  protected async leaveGroup(conversationId: string) {
    const userId = this.auth.currentUserId();
    const conversation = this.selected();
    if (!userId || conversation?.id !== conversationId || conversation.type !== 'GROUP'
        || this.groupLeaves()[conversationId]?.pending) return;

    this.groupLeaves.update((current) => ({ ...current, [conversationId]: { pending: true, error: '' } }));
    try {
      await firstValueFrom(this.api.removeGroupMember(conversationId, userId).pipe(
        takeUntilDestroyed(this.destroyRef),
      ));
      if (this.hasConversation(conversationId)) this.discardGroup(conversationId);
    } catch (error: unknown) {
      if (!this.hasConversation(conversationId)) return;
      const response = error instanceof HttpErrorResponse ? error : null;
      if (response?.status === 403 || response?.status === 404) await this.verifyGroupAccess(conversationId);
      if (!this.hasConversation(conversationId)) return;

      const message: unknown = response?.error?.message;
      const leaveError = typeof message === 'string' && message.trim()
        ? message.trim()
        : 'No se pudo salir del grupo. Vuelve a intentarlo.';
      this.groupLeaves.update((current) => ({
        ...current,
        [conversationId]: { pending: false, error: leaveError },
      }));
    }
  }

  protected removeUnavailableGroup(conversationId: string) {
    const group = this.conversations().find((conversation) => conversation.id === conversationId);
    if (!group) return;
    this.groupAccessMessage.set(`Ya no tienes acceso al grupo ${this.conversationLabel(group)}.`);
    this.discardGroup(conversationId);
  }

  private async verifyGroupAccess(conversationId: string) {
    try {
      await firstValueFrom(this.api.getGroupDetails(conversationId).pipe(takeUntilDestroyed(this.destroyRef)));
    } catch (error: unknown) {
      if (this.hasConversation(conversationId) && error instanceof HttpErrorResponse
          && (error.status === 403 || error.status === 404)) {
        this.removeUnavailableGroup(conversationId);
      }
    }
  }

  private discardGroup(conversationId: string) {
    this.groupsRemovedDuringListLoad.add(conversationId);
    this.countedThrough.delete(conversationId);
    this.pendingRealtimeMessages.delete(conversationId);
    this.historyRecoveries.delete(conversationId);
    this.conversations.update((current) => current.filter((conversation) => conversation.id !== conversationId));
    this.groupLeaves.update((current) => withoutConversationEntry(current, conversationId));
    this.history.update((current) => withoutConversationEntry(current, conversationId));
    this.messages.update((current) => withoutConversationEntry(current, conversationId));
    this.files.update((current) => withoutConversationEntry(current, conversationId));
    this.drafts.update((current) => withoutConversationEntry(current, conversationId));
    this.sendErrors.update((current) => withoutConversationEntry(current, conversationId));
    this.conversationRemoved.next(conversationId);
    if (this.selectedId() === conversationId) this.backToChats();
  }

  private hasConversation(conversationId: string) {
    return !this.destroyRef.destroyed && this.conversations().some((conversation) => conversation.id === conversationId);
  }

  private whenConversationRemoved(conversationId: string) {
    return this.conversationRemoved.pipe(filter((removedId) => removedId === conversationId));
  }

  protected async loadHistory(conversationId: string, older = false) {
    const previous = this.history()[conversationId] ?? {
      loaded: false, loading: false, error: false, hasMore: false, nextBefore: null,
    };
    if (previous.loading || (older && (!previous.hasMore || !previous.nextBefore))) return;

    if (older && previous.error) this.preserveHistoryPosition(conversationId);
    this.history.update((current) => ({
      ...current,
      [conversationId]: { ...previous, loading: true, error: false },
    }));

    try {
      const page = await firstValueFrom(this.api.getMessageHistory(
        conversationId,
        older ? previous.nextBefore! : undefined,
      ).pipe(
        takeUntil(this.whenConversationRemoved(conversationId)),
        takeUntilDestroyed(this.destroyRef),
      ), { defaultValue: null });
      if (!page || !this.hasConversation(conversationId)) return;
      if (older) this.preserveHistoryPosition(conversationId);
      this.mergeMessages(conversationId, page.items);
      this.history.update((current) => ({
        ...current,
        [conversationId]: {
          loaded: true, loading: false, error: false,
          hasMore: page.hasMore, nextBefore: page.nextBefore,
        },
      }));
      if (!older) {
        this.scrollHistoryToEnd(conversationId);
        if (!previous.loaded && (this.historyRecoveries.has(conversationId) || this.realtime.status() === 'reconnecting')) {
          this.historyRecoveries.set(conversationId, { anchorId: page.items[0]?.id ?? null, loading: false });
          if (this.selectedId() === conversationId) void this.recoverHistory(conversationId);
        }
      }
    } catch {
      if (!this.hasConversation(conversationId)) return;
      if (older) this.preserveHistoryPosition(conversationId);
      this.history.update((current) => ({
        ...current,
        [conversationId]: { ...previous, loading: false, error: true },
      }));
    }
  }

  private markHistoryForRecovery() {
    for (const [conversationId, history] of Object.entries(this.history())) {
      if ((!history?.loaded && !history?.loading) || this.historyRecoveries.has(conversationId)) continue;
      const anchorId = history.loaded ? this.messages()[conversationId]?.at(-1)?.id ?? null : null;
      this.historyRecoveries.set(conversationId, { anchorId, loading: false });
    }
  }

  private async recoverHistory(conversationId: string) {
    const recovery = this.historyRecoveries.get(conversationId);
    if (!recovery || recovery.loading || !this.history()[conversationId]?.loaded
        || this.realtime.status() !== 'connected' || !this.isCurrentSession()) return;

    recovery.loading = true;
    const incoming: Message[] = [];
    let before: string | undefined;
    try {
      while (true) {
        const page = await firstValueFrom(this.api.getMessageHistory(conversationId, before).pipe(
          takeUntil(this.historyRecoveryInterrupted),
          takeUntil(this.whenConversationRemoved(conversationId)),
          takeUntilDestroyed(this.destroyRef),
        ), { defaultValue: null });
        if (!page || !this.isCurrentSession() || this.historyRecoveries.get(conversationId) !== recovery
            || this.realtime.status() !== 'connected') return;

        const anchorIndex = page.items.findIndex((message) => message.id === recovery.anchorId);
        incoming.push(...(anchorIndex < 0 ? page.items : page.items.slice(0, anchorIndex + 1)));

        if (recovery.anchorId === null) {
          // A previously empty history gets its first cursor here.
          this.history.update((current) => {
            const history = current[conversationId];
            if (!history) return current;
            return {
              ...current,
              [conversationId]: { ...history, hasMore: page.hasMore, nextBefore: page.nextBefore },
            };
          });
        }

        if (recovery.anchorId === null || anchorIndex >= 0 || !page.hasMore) {
          this.mergeArrivingMessages(conversationId, incoming);
          this.historyRecoveries.delete(conversationId);
          afterNextRender(() => this.readVisible(), { injector: this.injector });
          return;
        }
        if (!page.nextBefore || page.nextBefore === before) return;
        before = page.nextBefore;
      }
    } catch (error: unknown) {
      const group = this.conversations().find(({ id, type }) => id === conversationId && type === 'GROUP');
      if (group && this.isCurrentSession() && this.historyRecoveries.get(conversationId) === recovery
          && error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404)) {
        this.removeUnavailableGroup(conversationId);
      }
    } finally {
      recovery.loading = false;
    }
  }

  private mergeMessages(conversationId: string, incoming: readonly Message[]) {
    this.updateSummary(conversationId, incoming);
    this.messages.update((current) => {
      const byId = new Map((current[conversationId] ?? []).map((message) => [message.id, message]));
      for (const message of incoming) {
        const previous = byId.get(message.id);
        byId.set(message.id, {
          ...message,
          senderUsername: message.senderUsername ?? previous?.senderUsername ?? null,
        });
      }
      return { ...current, [conversationId]: [...byId.values()].sort(compareMessages) };
    });
  }

  private applyIncomingMessage(message: Message): boolean {
    const { conversationId } = message;
    if (!this.hasConversation(conversationId)) return false;

    // A POST can confirm while the socket is down, before the connection effect runs.
    if (this.realtime.status() === 'reconnecting') this.markHistoryForRecovery();
    this.mergeArrivingMessages(conversationId, [message]);
    return true;
  }

  private mergeArrivingMessages(conversationId: string, incoming: readonly Message[]) {
    const viewport = this.activeHistoryViewport(conversationId);
    if (viewport && !this.history()[conversationId]?.loading) {
      const existing = this.messages()[conversationId] ?? [];
      const knownIds = new Set(existing.map((message) => message.id));
      const additions = incoming.filter((message) => !knownIds.has(message.id));
      if (additions.length && viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1) {
        this.scrollHistoryToEnd(conversationId, viewport.scrollTop);
      } else {
        const newest = existing.at(-1);
        if (newest && additions.some((message) => compareMessages(message, newest) < 0)) {
          this.preserveHistoryPosition(conversationId);
        }
      }
    }
    this.mergeMessages(conversationId, incoming);
  }

  private isCurrentSession(): boolean {
    return !this.destroyRef.destroyed && !!this.auth.accessToken()
      && this.auth.currentUserId() === this.sessionUserId;
  }

  private receiveRealtimeMessage(message: Message) {
    if (!this.isCurrentSession() || this.applyIncomingMessage(message)) return;

    const { conversationId, id } = message;
    // A request that predates the removal cannot confirm that the group is available again.
    if (this.loading() && this.groupsRemovedDuringListLoad.has(conversationId)) return;

    const pending = this.pendingRealtimeMessages.get(conversationId) ?? new Map<string, Message>();
    pending.set(id, message);
    this.pendingRealtimeMessages.set(conversationId, pending);
    if (!this.loading()) void this.loadConversations();
  }

  private activeHistoryViewport(conversationId: string) {
    return this.selectedId() === conversationId ? this.historyViewport()?.nativeElement : undefined;
  }

  private preserveHistoryPosition(conversationId: string) {
    const viewport = this.activeHistoryViewport(conversationId);
    if (!viewport) return;

    const { top, bottom } = viewport.getBoundingClientRect();
    const anchor = [...viewport.querySelectorAll('.message-bubble')].find((message) => {
      const rect = message.getBoundingClientRect();
      return rect.bottom > top && rect.top < bottom;
    });
    if (!anchor) return;

    const offset = anchor.getBoundingClientRect().top - top;
    afterNextRender(() => {
      if (this.activeHistoryViewport(conversationId) !== viewport || !viewport.contains(anchor)) return;
      const newOffset = anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      viewport.scrollTop += newOffset - offset;
    }, { injector: this.injector });
  }

  private scrollHistoryToEnd(conversationId: string, previousScrollTop?: number) {
    afterNextRender(() => {
      const viewport = this.activeHistoryViewport(conversationId);
      if (viewport && (previousScrollTop === undefined || viewport.scrollTop === previousScrollTop)) {
        viewport.scrollTop = viewport.scrollHeight;
        this.readVisible();
      }
    }, { injector: this.injector });
  }

  private rememberCursor(id: string, cursor: Cursor) {
    const current = this.countedThrough.get(id);
    if (!current || compareMessages(cursor, current) > 0) this.countedThrough.set(id, cursor);
  }

  private updateSummary(id: string, incoming: readonly Message[]) {
    if (!incoming.length) return;
    const chat = this.conversations().find(item => item.id === id);
    if (!chat) return;
    const boundary = this.countedThrough.get(id);
    const known = new Set(this.messages()[id]?.map(message => message.id));
    const additions = incoming.filter(message => !known.has(message.id)
      && (!boundary || (boundary.id !== message.id && compareMessages(message, boundary) > 0)));
    if (!additions.length) return;
    const latest = additions.sort(compareMessages).at(-1)!;
    const lastMessage: LastMessage = chat.lastMessage && compareMessages(chat.lastMessage, latest) >= 0
      ? chat.lastMessage : {
      id: latest.id, senderId: latest.senderId, senderUsername: latest.senderUsername,
      type: latest.type ?? (latest.senderId === null ? 'SYSTEM' : 'TEXT'),
      content: latest.content, createdAt: latest.createdAt, fileName: latest.attachments?.[0]?.fileName,
    };
    const unreadCount = chat.unreadCount + additions.filter(message => this.messageKind(message) === 'received').length;
    this.conversations.update(items => items.map(item => item.id === id
      ? { ...item, lastMessage, unreadCount } : item).sort(byActivity));
  }

  protected readVisible() {
    const chat = this.selected();
    if (!chat?.unreadCount || !chat.lastMessage || document.hidden || !this.isCurrentSession()) return;
    const id = chat.id;
    const viewport = this.activeHistoryViewport(id);
    if (!viewport || this.reading.has(id) || this.historyRecoveries.has(id) || !this.history()[id]?.loaded
        || viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight > 2
        || this.messages()[id]?.at(-1)?.id !== chat.lastMessage.id) return;

    const cursor = chat.lastMessage;
    this.reading.add(id);
    this.api.markRead(id, cursor.id).pipe(
      takeUntil(this.whenConversationRemoved(id)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        if (!this.isCurrentSession()) return;
        this.rememberCursor(id, cursor);
        this.conversations.update(items => items.map(item => item.id === id
          ? { ...item, unreadCount: Math.max(0, item.unreadCount - chat.unreadCount) } : item));
      },
      error: () => this.reading.delete(id),
      complete: () => {
        this.reading.delete(id);
        if (this.selectedId() === id && this.hasConversation(id)) this.readVisible();
      },
    });
  }

  protected preview(chat: Conversation, last: LastMessage) {
    const prefix = last.senderId === null ? '' : last.senderId === this.sessionUserId ? 'Tú: '
      : chat.type === 'GROUP' && last.senderUsername ? last.senderUsername + ': ' : '';
    return prefix + (last.type === 'ATTACHMENT' ? '📎 ' + (last.fileName || 'Archivo') : last.content);
  }

  protected summaryTime(createdAt: string) {
    const date = new Date(createdAt);
    return date.toDateString() === new Date().toDateString()
      ? this.messageTime(createdAt) : date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
  }

  protected conversationLabel(conversation: Conversation) {
    if (conversation.type === 'DIRECT') {
      const participant = conversation.otherParticipant;
      return participant?.displayName?.trim() || participant?.username || conversation.name || `Chat ${conversation.id}`;
    }

    return conversation.name || `Chat ${conversation.id}`;
  }

  protected conversationAvatarUrl(conversation: Conversation) {
    return conversation.type === 'DIRECT' ? conversation.otherParticipant?.avatarUrl : conversation.avatarUrl;
  }

  protected messageKind(message: Message): MessageKind {
    if (message.senderId === null) return 'system';
    const currentUserId = this.auth.currentUserId();
    if (!currentUserId || !message.senderId) return 'unknown';
    return message.senderId.toLowerCase() === currentUserId ? 'own' : 'received';
  }

  protected messageAuthor(message: Message, kind: MessageKind) {
    const username = message.senderUsername?.trim();
    switch (kind) {
      case 'own': return 'Tú';
      case 'received': return username || 'Mensaje recibido';
      case 'system': return 'Sistema';
      case 'unknown': return username ? `${username} · Autoría sin confirmar` : 'Autoría desconocida';
    }
  }

  protected messageTime(createdAt: string) {
    const timestamp = Date.parse(createdAt);
    return Number.isNaN(timestamp) ? null : messageTimeFormat.format(timestamp);
  }

  protected updateDraft(conversationId: string, draft: string) {
    this.drafts.update((current) => ({ ...current, [conversationId]: draft }));
  }

  protected fileSize(bytes: number) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 ** 2).toFixed(1) + ' MB';
  }

  protected selectFile(id: string, file?: File) {
    const error = file?.size === 0 ? 'El archivo está vacío.'
      : file && file.size > 50 * 1024 ** 2 ? 'El archivo supera los 50 MB.' : '';
    this.files.update(current => ({ ...current, [id]: error ? undefined : file }));
    this.sendErrors.update(current => ({ ...current, [id]: error }));
  }

  protected async download(conversationId: string, file: Attachment) {
    if (this.downloads()[file.id] === 'pending') return;
    this.downloads.update(current => ({ ...current, [file.id]: 'pending' }));
    try {
      const blob = await firstValueFrom(this.api.download(file.id).pipe(
        takeUntil(this.whenConversationRemoved(conversationId)),
        takeUntilDestroyed(this.destroyRef),
      ), { defaultValue: null });
      if (blob) {
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = file.fileName;
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        link.click();
      }
      this.downloads.update(current => withoutConversationEntry(current, file.id));
    } catch {
      this.downloads.update(current => ({ ...current, [file.id]: 'failed' }));
    }
  }

  protected async sendMessage(conversationId: string) {
    const draft = this.drafts()[conversationId] ?? '';
    const file = this.files()[conversationId];
    if (this.sendingId() || (!file && !draft.trim())) return;
    if (draft.length > 255) {
      this.sendErrors.update(current => ({ ...current, [conversationId]: 'El mensaje admite hasta 255 caracteres.' }));
      return;
    }

    this.sendingId.set(conversationId);
    this.sendErrors.update(current => ({ ...current, [conversationId]: '' }));
    try {
      const request = file ? this.api.upload(conversationId, file, draft) : this.api.sendMessage(conversationId, draft);
      const message = await firstValueFrom(request.pipe(
        takeUntil(this.whenConversationRemoved(conversationId)),
        takeUntilDestroyed(this.destroyRef),
      ), { defaultValue: null });
      if (message && this.applyIncomingMessage(message)) {
        this.updateDraft(conversationId, '');
        this.selectFile(conversationId);
      }
    } catch (error) {
      if (this.hasConversation(conversationId)) {
        const reason = error instanceof HttpErrorResponse && error.status === 413
          ? 'El archivo supera el tamaño permitido.' : 'No se pudo enviar el mensaje. Vuelve a intentarlo.';
        this.sendErrors.update(current => ({ ...current, [conversationId]: reason }));
      }
    } finally {
      this.sendingId.set(null);
    }
  }
}
