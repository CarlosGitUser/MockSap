import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { User } from '../../core/auth/auth';
import { ChatApi } from '../../core/chat/chat-api';
import type { Conversation } from '../../core/chat/chat-api';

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
                  <button type="button" (click)="selectedId.set(conversation.id)"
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
          <p class="text-sm text-emerald-950/75">El historial de mensajes aún no está disponible.</p>
        } @else {
          <p class="m-0 text-emerald-950/75">Selecciona una conversación para abrirla.</p>
        }
      </section>
    </div>
  `,
})
export class ChatPage {
  private readonly api = inject(ChatApi);
  private readonly recipients = signal<Record<string, string>>({});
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
      this.recipients.update((current) => ({ ...current, [conversation.id]: user.displayName }));
      this.conversations.update((current) =>
        current.some((item) => item.id === conversation.id)
          ? current.map((item) => item.id === conversation.id ? conversation : item)
          : [conversation, ...current],
      );
      this.selectedId.set(conversation.id);
    } catch {
      this.searchError.set('No se pudo abrir la conversación. Vuelve a intentarlo.');
    } finally {
      this.opening.set(null);
    }
  }

  protected conversationLabel(conversation: Conversation) {
    return conversation.name || this.recipients()[conversation.id] || `Chat ${conversation.id}`;
  }
}
