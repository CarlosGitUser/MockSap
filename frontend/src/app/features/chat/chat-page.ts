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
import type { Conversation, Message } from '../../core/chat/chat-api';
import { ChatRealtimeService } from '../../core/chat/chat-realtime';
import { Avatar } from '../../shared/avatar';
import { GroupCreate } from './group-create';
import { GroupMembers } from './group-members';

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

function subMillisecondDigits(createdAt: string): number {
  const fraction = /\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/u.exec(createdAt)?.[1] ?? '';
  return Number(fraction.slice(3, 9).padEnd(6, '0'));
}

function compareMessages(left: Message, right: Message): number {
  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);
  if (Number.isNaN(leftTime)) return Number.isNaN(rightTime) ? 0 : 1;
  if (Number.isNaN(rightTime)) return -1;

  // Match the history cursor, which sorts by timestamp precision and then message ID.
  return leftTime - rightTime
    || subMillisecondDigits(left.createdAt) - subMillisecondDigits(right.createdAt)
    || left.id.localeCompare(right.id);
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
  providers: [ChatRealtimeService],
  template: `
    <header class="mb-3 shrink-0 items-center justify-between gap-4 md:flex"
      [class.flex]="!selected()" [class.hidden]="!!selected()">
      <h1 #chatsHeading tabindex="-1" class="m-0 text-3xl font-semibold tracking-tight">Chats</h1>
      <a routerLink="/account" class="button-secondary">
        Mi cuenta
      </a>
    </header>

    <div class="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4
      md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside class="box-border max-h-full min-w-0 content-start self-start overflow-auto overscroll-contain
        rounded-2xl bg-surface p-3 ring-1 ring-divider md:grid"
        aria-label="Conversaciones y búsqueda"
        [class.grid]="!selected()" [class.hidden]="!!selected()">
        <button #groupCreateButton type="button" class="mb-3 justify-self-start"
          [attr.aria-expanded]="groupFormOpen()"
          [attr.aria-controls]="groupFormOpen() ? 'group-creator' : null"
          [disabled]="groupFormOpen() || !!pendingGroupId()"
          (click)="groupFormOpen.set(true)">Nuevo grupo</button>
        @if (groupFormOpen()) {
          <app-group-create class="mb-3 block" (created)="openCreatedGroup($event)"
            (cancelled)="closeGroupForm()" />
        }

        <section class="min-w-0 bg-accent-subtle p-3" aria-labelledby="search-title">
          <h2 id="search-title" class="mt-0 mb-3 text-base font-semibold">Buscar usuarios</h2>
          <form class="grid gap-2" (ngSubmit)="search()">
            <label for="user-prefix" class="text-sm text-muted">Nombre de usuario</label>
            <div class="flex gap-2">
              <input id="user-prefix" name="prefix" type="search" [(ngModel)]="prefix"
                [readOnly]="searching() || !!opening()" autocomplete="off" placeholder="Ej. ana"
                class="w-0 min-w-0 flex-1 placeholder:text-muted">
              <button type="submit" [disabled]="!prefix.trim() || searching() || !!opening()">Buscar</button>
            </div>
          </form>
          @if (searching()) {
            <p role="status" class="mt-3 mb-0 text-sm text-muted">Buscando usuarios…</p>
          }
          @if (searchError()) {
            <p role="alert" class="mt-3 mb-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ searchError() }}</p>
          }
          @if (users(); as results) {
            @if (results.length) {
              <ul class="mt-3 mb-0 grid list-none gap-1 p-0" aria-label="Resultados de búsqueda">
                @for (user of results; track user.id) {
                  @let name = (user.displayName || '').trim() || user.username;
                  <li class="min-w-0">
                    <button #resultButton type="button" [disabled]="!!opening()"
                      (click)="openDirect(user, resultButton)" class="sidebar-row search-result">
                      <app-avatar [label]="name" [url]="user.avatarUrl" />
                      <span class="min-w-0 flex-1">
                        <span class="block truncate font-semibold">{{ name }}</span>
                        <span class="block truncate text-sm text-muted">
                          {{ opening() === user.id ? 'Abriendo…' : '@' + user.username }}
                        </span>
                      </span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p role="status" class="mt-3 mb-0 text-sm text-muted">No se encontraron usuarios.</p>
            }
          }
        </section>

        <section class="mt-5 min-w-0 p-0" aria-labelledby="conversations-title">
          <h2 id="conversations-title" class="mt-0 mb-2 px-2 text-base font-semibold">Conversaciones</h2>
          @if (groupAccessMessage()) {
            <p role="alert" class="mt-0 mb-2 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ groupAccessMessage() }}</p>
          }
          @if (loading()) {
            <p role="status" class="m-0 px-2 py-3 text-sm text-muted">{{
              pendingGroupId() ? 'Abriendo el grupo…' : 'Cargando conversaciones…'
            }}</p>
          } @else if (listError()) {
            <div class="rounded-xl bg-danger-soft p-3">
              <p role="alert" class="mt-0 mb-2 text-sm">{{
                pendingGroupId() ? 'El grupo se creó, pero no se pudo abrir. Reintenta cargar la lista.'
                  : 'No se pudieron cargar las conversaciones.'
              }}</p>
              <button type="button" class="button-secondary" (click)="loadConversations()">Reintentar</button>
            </div>
          } @else if (!conversations().length) {
            <p class="m-0 rounded-xl bg-canvas p-3 text-sm text-muted">Busca un usuario para iniciar una conversación.</p>
          }
          @if (conversations().length) {
            <ul class="m-0 grid list-none gap-1 p-0" aria-labelledby="conversations-title">
              @for (conversation of conversations(); track conversation.id) {
                @let label = conversationLabel(conversation);
                <li class="min-w-0">
                  <button #chatButton type="button" (click)="selectConversation(conversation.id, chatButton)"
                    [attr.aria-pressed]="selectedId() === conversation.id" [disabled]="!!opening()" class="sidebar-row">
                    <app-avatar [label]="label" [url]="conversationAvatarUrl(conversation)" />
                    <span class="min-w-0 truncate">{{ label }}</span>
                  </button>
                </li>
              }
            </ul>
          }
        </section>
      </aside>

      <section class="min-h-0 min-w-0 flex-col rounded-2xl p-3 ring-1 ring-divider sm:p-5 md:flex"
        [class.hidden]="!selected()" [class.flex]="!!selected()" aria-live="polite">
        @if (selected(); as conversation) {
          @let label = conversationLabel(conversation);
          <header class="conversation-header mb-2 flex shrink-0 flex-wrap items-center justify-between gap-3 pb-3">
            <div class="flex min-w-0 flex-auto items-center gap-3">
              <app-avatar class="avatar-accent conversation-avatar"
                [label]="label" [url]="conversationAvatarUrl(conversation)" />
              <div class="min-w-0">
                <h2 #conversationHeading tabindex="-1"
                  class="m-0 wrap-break-word text-xl font-semibold">{{ label }}</h2>
                <p class="m-0 text-sm text-muted">{{ conversation.type === 'GROUP' ? 'Grupo' : 'Chat directo' }}</p>
              </div>
            </div>
            <button type="button" class="button-secondary md:hidden" (click)="backToChats()">
              Volver a chats
            </button>
            @if (conversation.type === 'GROUP') {
              <button type="button" class="button-secondary"
                [attr.aria-expanded]="groupMembersOpen()"
                [attr.aria-controls]="groupMembersOpen() ? 'group-members-panel' : null"
                (click)="groupMembersOpen.set(!groupMembersOpen())">Integrantes</button>
            }
          </header>
          @if (conversation.type === 'GROUP' && groupMembersOpen()) {
            @let leave = groupLeaves()[conversation.id];
            <app-group-members class="mb-2 block min-w-0 shrink-0" [conversationId]="conversation.id"
              [leaving]="leave?.pending ?? false" [leaveError]="leave?.error ?? ''"
              (leaveRequested)="leaveGroup(conversation.id)"
              (accessLost)="removeUnavailableGroup(conversation.id)" />
          }
          <div #historyViewport class="chat-history min-h-0 flex-1 overflow-y-auto px-1 py-1"
            role="region" aria-label="Historial de mensajes" tabindex="0">
            @if (history()[conversation.id]; as state) {
              @if (state.loading && !state.loaded) {
                <p role="status" class="text-sm">Cargando mensajes…</p>
              }
              @if (state.error) {
                <p role="alert" class="text-sm">No se pudieron cargar los mensajes.</p>
                <button type="button" class="button-secondary" [disabled]="state.loading"
                  (click)="loadHistory(conversation.id, state.loaded)">Reintentar historial</button>
              } @else if (state.hasMore) {
                <button type="button" class="button-secondary" [disabled]="state.loading"
                  (click)="loadHistory(conversation.id, true)">
                  {{ state.loading ? 'Cargando mensajes…' : 'Cargar mensajes anteriores' }}
                </button>
              }
              @if (state.loaded && !messages()[conversation.id]?.length) {
                <p class="text-sm text-muted">Aún no hay mensajes.</p>
              }
            }
            @if (messages()[conversation.id]?.length) {
              <ul aria-label="Mensajes" class="grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0">
                @for (message of messages()[conversation.id]; track message.id) {
                  @let kind = messageKind(message);
                  <li class="message-bubble" [attr.data-kind]="kind">
                    <p class="message-author m-0 mb-1 text-xs font-semibold">{{ messageAuthor(message, kind) }}</p>
                    <p class="message-content m-0 whitespace-pre-wrap">{{ message.content }}</p>
                    @if (messageTime(message.createdAt); as time) {
                      <time class="message-time mt-1 block text-xs text-muted" [attr.datetime]="message.createdAt">
                        {{ time }}
                      </time>
                    }
                  </li>
                }
              </ul>
            }
          </div>
          <form class="chat-composer mt-2 grid shrink-0 gap-2 pt-2" (ngSubmit)="sendMessage(conversation.id)">
            <label for="message-draft" class="text-sm font-medium">Mensaje</label>
            <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <textarea id="message-draft" name="message" rows="2"
                class="min-w-0 resize-y"
                [ngModel]="drafts()[conversation.id] ?? ''"
                (ngModelChange)="updateDraft(conversation.id, $event)"
                [readOnly]="sendingId() === conversation.id"></textarea>
              <button type="submit" class="px-4" [disabled]="!!sendingId() || !drafts()[conversation.id]?.trim()">
                {{ sendingId() ? 'Enviando…' : 'Enviar' }}
              </button>
            </div>
            @if (sendErrors()[conversation.id]) {
              <p role="alert" class="m-0 text-sm">No se pudo enviar el mensaje. Vuelve a intentarlo.</p>
            }
          </form>
        } @else {
          <div class="grid min-h-0 flex-1 place-content-center justify-items-center gap-3 text-center">
            <span class="empty-chat-waves" aria-hidden="true"></span>
            <p class="m-0 text-muted">Selecciona una conversación para abrirla.</p>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }

    .chat-history {
      overflow-anchor: none;
      overscroll-behavior-y: contain;
    }

    .chat-history:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 1px;
    }

    .chat-composer {
      border-top: 1px solid var(--color-divider);
    }

    .chat-composer textarea {
      max-height: clamp(2.75rem, 20dvh, 10rem);
    }

    .sidebar-row {
      position: relative;
      display: flex;
      width: 100%;
      align-items: center;
      gap: 0.625rem;
      padding: 0.5rem 0.75rem;
      background: transparent;
      color: var(--color-ink);
      text-align: start;
      font-weight: 500;
    }

    .search-result {
      background: var(--color-surface);
    }

    .sidebar-row:where(:enabled:hover) {
      background: var(--color-accent-subtle);
    }

    .search-result:where(:enabled:hover) {
      background: var(--color-accent-soft);
    }

    .sidebar-row[aria-pressed='true'] {
      background: var(--color-accent-soft);
      font-weight: 700;
    }

    .sidebar-row[aria-pressed='true']::before {
      position: absolute;
      inset-block: 0.75rem;
      inset-inline-start: 0;
      width: 0.25rem;
      border-radius: 999px;
      background: var(--color-accent);
      content: '';
    }

    .sidebar-row[aria-pressed='true'] .avatar {
      background: var(--color-accent);
      color: var(--color-surface);
    }

    .conversation-header {
      border-bottom: 1px solid var(--color-divider);
    }

    .conversation-avatar {
      flex-basis: 2.75rem;
      height: 2.75rem;
      font-size: 0.875rem;
    }

    .message-bubble {
      box-sizing: border-box;
      min-inline-size: 0;
      max-inline-size: min(88%, 36rem);
      justify-self: start;
      padding: 0.5rem 0.875rem;
      border: 1px solid var(--color-divider);
      border-radius: 1rem;
      background: var(--color-surface);
      overflow-wrap: anywhere;
    }

    .message-bubble[data-kind='received'] {
      border-end-start-radius: 0.375rem;
    }

    .message-bubble[data-kind='own'] {
      justify-self: end;
      border-color: transparent;
      border-end-end-radius: 0.375rem;
      background: var(--color-accent-soft);
    }

    .message-bubble[data-kind='own'] .message-author {
      color: var(--color-accent-hover);
    }

    .message-bubble[data-kind='system'] {
      justify-self: center;
      border-color: transparent;
      background: var(--color-canvas);
      color: var(--color-muted);
      font-size: 0.875rem;
      text-align: center;
    }

    .message-bubble[data-kind='unknown'] {
      border-style: dashed;
      border-color: var(--color-control-border);
      background: var(--color-canvas);
    }

    .message-time {
      text-align: end;
      white-space: nowrap;
    }

    .message-bubble[data-kind='system'] .message-time {
      text-align: center;
    }

    .empty-chat-waves {
      width: 6rem;
      aspect-ratio: 1;
      background: radial-gradient(
        circle closest-side,
        var(--color-accent) 0 16%,
        transparent 18% 36%,
        var(--color-accent-soft) 38% 52%,
        transparent 54% 72%,
        var(--color-accent-subtle) 74% 94%,
        transparent 96%
      );
    }
  `,
})
export class ChatPage {
  private readonly api = inject(ChatApi);
  private readonly auth = inject(AuthService);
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
  protected readonly sendErrors = signal<Partial<Record<string, boolean>>>({});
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
          if (status === 'reconnecting') this.markHistoryForRecovery();
          return;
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
          if (!byId.has(conversation.id)) byId.set(conversation.id, conversation);
        }
        return [...byId.values()];
      });
      for (const conversation of conversations) {
        const pending = this.pendingRealtimeMessages.get(conversation.id);
        if (pending) this.mergeMessages(conversation.id, [...pending.values()]);
      }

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
    this.pendingRealtimeMessages.delete(conversationId);
    this.historyRecoveries.delete(conversationId);
    this.conversations.update((current) => current.filter((conversation) => conversation.id !== conversationId));
    this.groupLeaves.update((current) => withoutConversationEntry(current, conversationId));
    this.history.update((current) => withoutConversationEntry(current, conversationId));
    this.messages.update((current) => withoutConversationEntry(current, conversationId));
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
      }
    }, { injector: this.injector });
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

  protected async sendMessage(conversationId: string) {
    const draft = this.drafts()[conversationId];
    if (this.sendingId() || !draft?.trim()) return;

    this.sendingId.set(conversationId);
    this.sendErrors.update((current) => ({ ...current, [conversationId]: false }));
    try {
      const message = await firstValueFrom(this.api.sendMessage(conversationId, draft).pipe(
        takeUntil(this.whenConversationRemoved(conversationId)),
        takeUntilDestroyed(this.destroyRef),
      ), { defaultValue: null });
      if (message && this.applyIncomingMessage(message)) this.updateDraft(conversationId, '');
    } catch {
      if (this.hasConversation(conversationId)) {
        this.sendErrors.update((current) => ({ ...current, [conversationId]: true }));
      }
    } finally {
      this.sendingId.set(null);
    }
  }
}
