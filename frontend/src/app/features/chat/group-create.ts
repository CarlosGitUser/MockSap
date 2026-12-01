import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService, type User } from '../../core/auth/auth';
import { ChatApi } from '../../core/chat/chat-api';
import { Avatar } from '../../shared/avatar';

@Component({
  selector: 'app-group-create',
  imports: [FormsModule, Avatar],
  template: `
    <section id="group-creator" aria-labelledby="group-create-title"
      class="min-w-0 rounded-xl bg-accent-subtle p-3">
      <h2 id="group-create-title" class="mt-0 mb-3 text-base font-semibold">Crear grupo</h2>
      <form class="grid gap-3" (ngSubmit)="create()">
        <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0" [disabled]="creating()">
          <div class="grid gap-1">
            <label for="group-name" class="text-sm text-muted">Nombre del grupo</label>
            <input #nameField id="group-name" name="groupName" [(ngModel)]="name"
              class="w-full min-w-0" [maxLength]="nameLimit" required autocomplete="off">
          </div>

          <div class="grid gap-1">
            <label for="invitee-prefix" class="text-sm text-muted">Buscar invitados</label>
            <div class="flex min-w-0 gap-2">
              <input id="invitee-prefix" name="inviteePrefix" type="search" [(ngModel)]="prefix"
                class="w-0 min-w-0 flex-1" autocomplete="off" [readOnly]="searching()"
                (keydown.enter)="$event.preventDefault(); search()">
              <button type="button" class="button-secondary" (click)="search()"
                [disabled]="!prefix.trim() || searching()">Buscar</button>
            </div>
          </div>
          @if (searching()) {
            <p role="status" class="m-0 text-sm text-muted">Buscando invitados…</p>
          }
          @if (searchError()) {
            <p role="alert" class="m-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ searchError() }}</p>
          }
          @if (availableUsers(); as users) {
            @if (users.length) {
              <ul class="m-0 grid list-none gap-1 p-0" aria-label="Resultados de invitación">
                @for (user of users; track user.id) {
                  @let name = (user.displayName || '').trim();
                  <li class="min-w-0">
                    <button type="button" class="button-secondary flex w-full items-center gap-2 text-left"
                      (click)="addInvitee(user)">
                      <app-avatar class="h-7 basis-7" [label]="name || user.username" [url]="user.avatarUrl" />
                      <span class="min-w-0 flex-1">
                        @if (name) {
                          <span class="block truncate">{{ name }}</span>
                        }
                        <span class="block truncate text-xs text-muted">{{ '@' + user.username }}</span>
                      </span>
                      <span class="shrink-0">Agregar</span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p role="status" class="m-0 text-sm text-muted">No hay usuarios disponibles para invitar.</p>
            }
          }

          @if (invitees().length) {
            <ul class="m-0 grid list-none gap-1 p-0" aria-label="Invitados seleccionados">
              @for (user of invitees(); track user.id) {
                <li class="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-surface pl-2">
                  <span class="truncate text-sm">{{ '@' + user.username }}</span>
                  <button type="button" class="button-secondary"
                    [attr.aria-label]="'Quitar a @' + user.username" (click)="removeInvitee(user.id)">Quitar</button>
                </li>
              }
            </ul>
          } @else {
            <p class="m-0 text-sm text-muted">Selecciona al menos un invitado.</p>
          }
        </fieldset>

        @if (createError()) {
          <p role="alert" class="m-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ createError() }}</p>
        }
        <div class="flex flex-wrap gap-2">
          <button type="submit" [disabled]="!canCreate()">
            {{ creating() ? 'Creando…' : 'Crear grupo' }}
          </button>
          <button type="button" class="button-secondary" (click)="cancelled.emit()"
            [disabled]="creating()">Cancelar</button>
        </div>
      </form>
    </section>
  `,
})
export class GroupCreate {
  private readonly api = inject(ChatApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly nameField = viewChild.required<ElementRef<HTMLInputElement>>('nameField');
  private readonly searchResults = signal<User[] | null>(null);
  readonly created = output<string>();
  readonly cancelled = output<void>();
  protected readonly nameLimit = 64;
  protected name = '';
  protected prefix = '';
  protected readonly searching = signal(false);
  protected readonly creating = signal(false);
  protected readonly searchError = signal('');
  protected readonly createError = signal('');
  protected readonly invitees = signal<User[]>([]);
  protected readonly availableUsers = computed(() => {
    const currentId = this.auth.currentUserId();
    const invitees = this.invitees();
    return this.searchResults()?.filter((user) =>
      user.id.toLowerCase() !== currentId && !invitees.some((invitee) => invitee.id === user.id),
    );
  });

  constructor() {
    afterNextRender(() => this.nameField().nativeElement.focus());
  }

  protected search() {
    const prefix = this.prefix.trim();
    if (!prefix || this.searching() || this.creating()) return;

    this.searching.set(true);
    this.searchError.set('');
    this.searchResults.set(null);
    this.api.searchUsers(prefix).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.searching.set(false)),
    ).subscribe({
      next: (users) => this.searchResults.set(users),
      error: () => this.searchError.set('No se pudo buscar invitados. Vuelve a intentarlo.'),
    });
  }

  protected addInvitee(user: User) {
    if (this.creating() || !this.availableUsers()?.some((candidate) => candidate.id === user.id)) return;
    this.invitees.update((invitees) => [...invitees, user]);
  }

  protected removeInvitee(userId: string) {
    this.invitees.update((invitees) => invitees.filter((user) => user.id !== userId));
  }

  protected canCreate() {
    const length = this.name.trim().length;
    return length > 0 && length <= this.nameLimit && this.invitees().length > 0 && !this.creating();
  }

  protected create() {
    if (!this.canCreate()) return;

    this.creating.set(true);
    this.createError.set('');
    this.api.createGroup({
      name: this.name.trim(),
      memberUsernames: this.invitees().map((user) => user.username),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.creating.set(false)),
    ).subscribe({
      next: ({ groupId }) => this.created.emit(groupId),
      error: (error: unknown) => {
        const message: unknown = error instanceof HttpErrorResponse ? error.error?.message : null;
        this.createError.set(typeof message === 'string' && message.trim()
          ? message.trim()
          : 'No se pudo crear el grupo. Vuelve a intentarlo.');
      },
    });
  }
}
