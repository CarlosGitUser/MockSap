import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { User } from '../../core/auth/auth';
import { ChatApi } from '../../core/chat/chat-api';
import type { Conversation, Message } from '../../core/chat/chat-api';

interface MessageHistoryState {
  loaded: boolean;
  loading: boolean;
  error: boolean;
  hasMore: boolean;
  nextBefore: string | null;
}

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <header class="mb-5 flex items-center justify-between gap-4">
      <h1 class="m-0 text-3xl font-semibold tracking-tight">Chats</h1>
      <a routerLink="/account" class="rounded-lg bg-emerald-100 px-4 py-2 font-semibold text-emerald-900">
        Mi cuenta
      </a>
    </header>

    <div class="grid gap-4 md:grid-cols-[20rem_minmax(0,1fr)]">
      <aside class="grid content-start gap-4" aria-label="Conversaciones y búsqueda">
        <section class="rounded-2xl p-4 ring-1 ring-emerald-950/10" aria-labelledby="search-title">
          <h2 id="search-title" class="mt-0 mb-3 text-base font-semibold">Buscar usuarios</h2>
          <form class="grid gap-2" (ngSubmit)="search()">
            <label for="user-prefix" class="text-sm">Nombre de usuario</label>
            <div class="flex gap-2">
              <input id="user-prefix" name="prefix" type="search" [(ngModel)]="prefix"
                [readOnly]="searching() || !!opening()" autocomplete="off"
                class="min-w-0 flex-1 rounded-lg px-3 py-2">
              <button type="submit" [disabled]="!prefix.trim() || searching() || !!opening()"
                class="rounded-lg px-3 py-2 font-semibold">Buscar</button>
            </div>
          </form>
          @if (searching()) {
            <p role="status" class="mb-0 text-sm">Buscando usuarios…</p>
          }
          @if (searchError()) {
            <p role="alert" class="mb-0 text-sm">{{ searchError() }}</p>
          }
          @if (users(); as results) {
            @if (results.length) {
              <ul class="mb-0 grid list-none gap-1 p-0" aria-label="Resultados de búsqueda">
                @for (user of results; track user.id) {
                  <li>
                    <button type="button" [disabled]="!!opening()" (click)="openDirect(user)"
                      class="w-full rounded-lg bg-emerald-50 px-3 py-2 text-left text-emerald-950
                        hover:bg-emerald-100">
                      <span class="block font-medium">{{ user.displayName }}</span>
                      <span class="text-sm">{{ opening() === user.id ? 'Abriendo…' : '@' + user.username }}</span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p role="status" class="mb-0 text-sm">No se encontraron usuarios.</p>
            }
          }
        </section>

        <section class="rounded-2xl p-4 ring-1 ring-emerald-950/10" aria-labelledby="conversations-title">
          <h2 id="conversations-title" class="mt-0 mb-3 text-base font-semibold">Conversaciones</h2>
          @if (loading()) {
            <p role="status" class="text-sm">Cargando conversaciones…</p>
          } @else if (listError()) {
            <p role="alert" class="text-sm">No se pudieron cargar las conversaciones.</p>
            <button type="button" class="rounded-lg px-3 py-2" (click)="loadConversations()">Reintentar</button>
          } @else if (!conversations().length) {
            <p class="mb-0 text-sm text-emerald-950/75">Busca un usuario para iniciar una conversación.</p>
          }
          @if (conversations().length) {
            <ul class="m-0 grid list-none gap-1 p-0" aria-labelledby="conversations-title">
              @for (conversation of conversations(); track conversation.id) {
                <li>
                  <button type="button" (click)="selectConversation(conversation.id)"
                    [attr.aria-pressed]="selectedId() === conversation.id" [disabled]="!!opening()"
                    class="w-full truncate rounded-lg bg-transparent px-3 py-2 text-left text-emerald-950
                      hover:bg-emerald-50 aria-pressed:bg-emerald-100 aria-pressed:font-semibold">
                    {{ conversationLabel(conversation) }}
                  </button>
                </li>
              }
            </ul>
          }
        </section>
      </aside>

      <section class="min-h-56 min-w-0 rounded-2xl p-5 ring-1 ring-emerald-950/10" aria-live="polite">
        @if (selected(); as conversation) {
          <h2 class="mt-0 wrap-break-word text-xl font-semibold">{{ conversationLabel(conversation) }}</h2>
          @if (history()[conversation.id]; as state) {
            @if (state.loading && !state.loaded) {
              <p role="status" class="text-sm">Cargando mensajes…</p>
            }
            @if (state.error) {
              <p role="alert" class="text-sm">No se pudieron cargar los mensajes.</p>
              <button type="button" class="rounded-lg px-3 py-2" [disabled]="state.loading"
                (click)="loadHistory(conversation.id, state.loaded)">Reintentar historial</button>
            } @else if (state.hasMore) {
              <button type="button" class="rounded-lg px-3 py-2" [disabled]="state.loading"
                (click)="loadHistory(conversation.id, true)">
                {{ state.loading ? 'Cargando mensajes…' : 'Cargar mensajes anteriores' }}
              </button>
            }
            @if (state.loaded && !messages()[conversation.id]?.length) {
              <p class="text-sm text-emerald-950/75">Aún no hay mensajes.</p>
            }
          }
          @if (messages()[conversation.id]?.length) {
            <ul aria-label="Mensajes" class="grid list-none gap-2 p-0">
              @for (message of messages()[conversation.id]; track message.id) {
                <li class="justify-self-end max-w-full rounded-xl bg-emerald-100 px-4 py-2">
                  @if (message.senderUsername) {
                    <p class="m-0 mb-1 text-sm font-medium">{{ message.senderUsername }}</p>
                  } @else if (!message.senderId) {
                    <p class="m-0 mb-1 text-sm font-medium">Sistema</p>
                  }
                  <p class="m-0 whitespace-pre-wrap wrap-break-word">{{ message.content }}</p>
                </li>
              }
            </ul>
          }
          <form class="mt-5 grid gap-2" (ngSubmit)="sendMessage(conversation.id)">
            <label for="message-draft" class="text-sm font-medium">Mensaje</label>
            <textarea id="message-draft" name="message" rows="3"
              class="resize-y rounded-lg border border-solid border-emerald-900/30 px-3 py-2 font-[inherit]
                focus-visible:outline-2 focus-visible:outline-emerald-700"
              [ngModel]="drafts()[conversation.id] ?? ''"
              (ngModelChange)="updateDraft(conversation.id, $event)"
              [readOnly]="sendingId() === conversation.id"></textarea>
            @if (sendErrors()[conversation.id]) {
              <p role="alert" class="m-0 text-sm">No se pudo enviar el mensaje. Vuelve a intentarlo.</p>
            }
            <button type="submit" class="justify-self-end rounded-lg px-4 py-2 font-semibold"
              [disabled]="!!sendingId() || !drafts()[conversation.id]?.trim()">
              {{ sendingId() ? 'Enviando…' : 'Enviar' }}
            </button>
          </form>
        } @else {
          <p class="m-0 text-emerald-950/75">Selecciona una conversación para abrirla.</p>
        }
      </section>
    </div>
  `,
})
export class ChatPage {
  private readonly api = inject(ChatApi);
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
  protected readonly drafts = signal<Partial<Record<string, string>>>({});
  protected readonly messages = signal<Partial<Record<string, Message[]>>>({});
  protected readonly history = signal<Partial<Record<string, MessageHistoryState>>>({});
  protected readonly sendErrors = signal<Partial<Record<string, boolean>>>({});
  protected readonly sendingId = signal<string | null>(null);

  constructor() {
    void this.loadConversations();
  }

  protected async loadConversations() {
    this.loading.set(true);
    this.listError.set(false);
    try {
      const conversations = await firstValueFrom(this.api.listConversations());
      this.conversations.update((current) => {
        const byId = new Map(conversations.map((conversation) => [conversation.id, conversation]));
        for (const conversation of current) {
          if (!byId.has(conversation.id)) byId.set(conversation.id, conversation);
        }
        return [...byId.values()];
      });
    } catch {
      this.listError.set(true);
    } finally {
      this.loading.set(false);
    }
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

  protected async openDirect(user: User) {
    if (this.opening()) return;

    this.opening.set(user.id);
    this.searchError.set('');
    try {
      const conversation = await firstValueFrom(this.api.openDirect(user.username));
      this.conversations.update((current) =>
        current.some((item) => item.id === conversation.id)
          ? current.map((item) => item.id === conversation.id ? conversation : item)
          : [conversation, ...current],
      );
      this.selectConversation(conversation.id);
    } catch {
      this.searchError.set('No se pudo abrir la conversación. Vuelve a intentarlo.');
    } finally {
      this.opening.set(null);
    }
  }

  protected selectConversation(conversationId: string) {
    this.selectedId.set(conversationId);
    if (!this.history()[conversationId]?.loaded) void this.loadHistory(conversationId);
  }

  protected async loadHistory(conversationId: string, older = false) {
    const previous = this.history()[conversationId] ?? {
      loaded: false, loading: false, error: false, hasMore: false, nextBefore: null,
    };
    if (previous.loading || (older && (!previous.hasMore || !previous.nextBefore))) return;

    this.history.update((current) => ({
      ...current,
      [conversationId]: { ...previous, loading: true, error: false },
    }));

    try {
      const page = await firstValueFrom(this.api.getMessageHistory(
        conversationId,
        older ? previous.nextBefore! : undefined,
      ));
      this.messages.update((current) => {
        const existing = current[conversationId] ?? [];
        const byId = new Map([...page.items].reverse().map((message) => [message.id, message]));
        for (const message of existing) {
          byId.set(message.id, { ...message, ...byId.get(message.id) });
        }
        return { ...current, [conversationId]: [...byId.values()] };
      });
      this.history.update((current) => ({
        ...current,
        [conversationId]: {
          loaded: true, loading: false, error: false,
          hasMore: page.hasMore, nextBefore: page.nextBefore,
        },
      }));
    } catch {
      this.history.update((current) => ({
        ...current,
        [conversationId]: { ...previous, loading: false, error: true },
      }));
    }
  }

  protected conversationLabel(conversation: Conversation) {
    if (conversation.type === 'DIRECT') {
      const participant = conversation.otherParticipant;
      return participant?.displayName?.trim() || participant?.username || conversation.name || `Chat ${conversation.id}`;
    }

    return conversation.name || `Chat ${conversation.id}`;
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
      const message = await firstValueFrom(this.api.sendMessage(conversationId, draft));
      this.messages.update((current) => {
        const byId = new Map((current[conversationId] ?? []).map((item) => [item.id, item]));
        byId.set(message.id, { ...byId.get(message.id), ...message });
        return { ...current, [conversationId]: [...byId.values()] };
      });
      this.updateDraft(conversationId, '');
    } catch {
      this.sendErrors.update((current) => ({ ...current, [conversationId]: true }));
    } finally {
      this.sendingId.set(null);
    }
  }
}
