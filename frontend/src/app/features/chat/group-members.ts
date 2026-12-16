import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService, type User } from '../../core/auth/auth';
import { ChatApi, type GroupDetails, type GroupMember, type Presence } from '../../core/chat/chat-api';
import { Avatar } from '../../shared/avatar';

interface MembershipChange {
  action: 'add' | 'remove' | 'promote';
  userId: string;
}

@Component({
  selector: 'app-group-members',
  imports: [FormsModule, Avatar],
  template: `
    <section id="group-members-panel" aria-labelledby="group-members-title" tabindex="0"
      class="min-w-0 max-h-[min(48dvh,24rem)] overflow-y-auto overscroll-contain rounded-xl bg-canvas p-3
        ring-1 ring-divider">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 id="group-members-title" class="m-0 text-base font-semibold">Integrantes</h3>
        @if (currentRole(); as role) {
          <p class="m-0 text-sm text-muted">Tu rol <strong class="text-ink">{{ roleLabel(role) }}</strong></p>
        }
        @if (canLeave()) {
          <button type="button" class="button-secondary text-sm" [disabled]="membershipBusy()"
            (click)="requestLeave()">{{ leaving() ? 'Saliendo…' : 'Salir del grupo' }}</button>
        }
      </div>

      @if (leaveError()) {
        <p role="alert" class="mt-2 mb-0 text-sm">{{ leaveError() }}</p>
      }
      @if (changeError()) {
        <p role="alert" class="mt-2 mb-0 text-sm">{{ changeError() }}</p>
      }
      @if (loading()) {
        <p role="status" class="mt-2 mb-0 text-sm text-muted">{{
          confirmedChange() ? 'Actualizando integrantes…' : 'Cargando integrantes…'
        }}</p>
      } @else if (loadError()) {
        <p role="alert" class="mt-2 mb-2 text-sm">{{
          confirmedChange() ? confirmedChange() + ', pero no se pudo actualizar la lista.'
            : 'No se pudieron cargar los integrantes.'
        }}</p>
        <button type="button" class="button-secondary text-sm" (click)="load()">Reintentar</button>
      } @else if (confirmedChange(); as message) {
        <p role="status" class="mt-2 mb-0 text-sm text-muted">{{ message }}.</p>
      }
      @if (details(); as group) {
        @let pending = memberChange();
        @let busy = membershipBusy();
        @if (canManageMembers()) {
          <form class="mt-2 grid gap-1" aria-label="Agregar integrante" (ngSubmit)="searchInvitees()">
            <label for="member-prefix" class="text-sm font-medium">Agregar integrante por nombre de usuario</label>
            <div class="flex min-w-0 gap-2">
              <input id="member-prefix" name="memberPrefix" type="search" [(ngModel)]="prefix"
                class="w-0 min-w-0 flex-1" autocomplete="off" [readOnly]="searching() || busy">
              <button type="submit" class="button-secondary text-sm"
                [disabled]="!prefix.trim() || searching() || busy">Buscar</button>
            </div>
          </form>
          @if (searching()) {
            <p role="status" class="mt-2 mb-0 text-sm text-muted">Buscando usuarios…</p>
          } @else if (searchError()) {
            <p role="alert" class="mt-2 mb-0 text-sm">{{ searchError() }}</p>
          } @else if (availableUsers(); as users) {
            @if (users.length) {
              <ul aria-label="Usuarios disponibles" class="mt-2 mb-0 grid list-none gap-1 p-0">
                @for (user of users; track user.id) {
                  @let name = (user.displayName || '').trim();
                  <li class="min-w-0">
                    <button type="button" class="button-secondary flex w-full items-center gap-2 text-left text-sm"
                      [disabled]="busy" (click)="addMember(user)">
                      <app-avatar class="h-7 basis-7" [label]="name || user.username" [url]="user.avatarUrl" />
                      <span class="min-w-0 flex-1">
                        @if (name) {
                          <span class="block truncate">{{ name }}</span>
                        }
                        <span class="block truncate text-xs text-muted">{{ '@' + user.username }}</span>
                      </span>
                      <span class="shrink-0">{{
                        pending && pending.action === 'add' && pending.userId === user.id ? 'Agregando…' : 'Agregar'
                      }}</span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p role="status" class="mt-2 mb-0 text-sm text-muted">No hay usuarios disponibles para agregar.</p>
            }
          }
        }
        <ul aria-label="Integrantes del grupo" class="mt-2 mb-0 grid list-none gap-1 p-0">
          @for (member of group.members; track member.userId) {
            @let displayName = member.displayName?.trim();
            @let online = statuses().get(member.userId)?.online;
            <li class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-surface px-3 py-2">
              <app-avatar class="h-7 basis-7" [online]="!!online" [label]="displayName || member.username" [url]="member.avatarUrl" />
              <div class="min-w-0 flex-1 basis-24 wrap-break-word">
                <span class="block text-sm font-semibold">
                  {{ displayName || '@' + member.username }}
                  @if (member === currentMember()) {
                    <span class="font-normal text-muted">(Tú)</span>
                  }
                </span>
                @if (online) { <small class="text-xs font-medium text-green-700">En línea</small> }
                @if (displayName) {
                  <span class="block text-xs text-muted">{{ '@' + member.username }}</span>
                }
              </div>
              <span class="shrink-0 rounded-full bg-accent-soft px-2 py-1 text-xs font-medium text-accent-hover">
                {{ roleLabel(member.role) }}
              </span>
              @if (canManageMembers() && member !== currentMember()) {
                <div class="flex min-w-0 flex-wrap gap-2">
                  @if (member.role === 'MEMBER') {
                    <button type="button" class="button-secondary text-xs"
                      [attr.aria-label]="'Hacer administrador a @' + member.username"
                      [disabled]="busy" (click)="promoteMember(member)">{{
                        pending && pending.action === 'promote' && pending.userId === member.userId
                          ? 'Promoviendo…' : 'Hacer administrador'
                      }}</button>
                  }
                  <button type="button" class="button-secondary text-xs"
                    [attr.aria-label]="'Expulsar a @' + member.username"
                    [disabled]="busy" (click)="removeMember(member)">{{
                      pending && pending.action === 'remove' && pending.userId === member.userId
                        ? 'Expulsando…' : 'Expulsar'
                    }}</button>
                </div>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class GroupMembers implements OnInit {
  readonly conversationId = input.required<string>();
  readonly statuses = input<ReadonlyMap<string, Presence>>(new Map());
  readonly membersLoaded = output<void>();
  readonly leaving = input(false);
  readonly leaveError = input('');
  readonly leaveRequested = output<void>();
  readonly accessLost = output<void>();
  private readonly api = inject(ChatApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchResults = signal<User[] | null>(null);
  protected prefix = '';
  protected readonly details = signal<GroupDetails | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal(false);
  protected readonly searching = signal(false);
  protected readonly searchError = signal('');
  protected readonly memberChange = signal<MembershipChange | null>(null);
  protected readonly confirmedChange = signal('');
  protected readonly changeError = signal('');
  protected readonly currentMember = computed(() => {
    const userId = this.auth.currentUserId();
    return this.details()?.members.find((member) => member.userId.toLowerCase() === userId);
  });
  protected readonly currentRole = computed(() => this.currentMember()?.role);
  protected readonly canLeave = computed(() => !!this.currentRole() && !this.loading() && !this.loadError());
  protected readonly canManageMembers = computed(() => this.canLeave() && this.currentRole() === 'ADMIN');
  protected readonly membershipBusy = computed(() => this.leaving() || !!this.memberChange());
  protected readonly availableUsers = computed(() => {
    const members = this.details()?.members ?? [];
    const memberIds = new Set(members.map((member) => member.userId.toLowerCase()));
    return this.searchResults()?.filter((user) => !memberIds.has(user.id.toLowerCase()));
  });

  ngOnInit() {
    this.load();
  }

  protected load() {
    if (this.loading()) return;

    this.loading.set(true);
    this.loadError.set(false);
    this.api.getGroupDetails(this.conversationId()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: (details) => {
        this.details.set(details);
        this.membersLoaded.emit();
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : null;
        const accessLost = status === 403 || status === 404;
        if (accessLost || this.confirmedChange()) this.details.set(null);
        this.loadError.set(true);
        if (accessLost) this.accessLost.emit();
      },
    });
  }

  protected requestLeave() {
    if (this.canLeave() && !this.membershipBusy()) this.leaveRequested.emit();
  }

  protected searchInvitees() {
    const prefix = this.prefix.trim();
    if (!this.canManageMembers() || !prefix || this.searching() || this.membershipBusy()) return;

    this.searching.set(true);
    this.searchError.set('');
    this.searchResults.set(null);
    this.confirmedChange.set('');
    this.changeError.set('');
    this.api.searchUsers(prefix).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.searching.set(false)),
    ).subscribe({
      next: (users) => this.searchResults.set(users),
      error: () => this.searchError.set('No se pudo buscar usuarios. Vuelve a intentarlo.'),
    });
  }

  protected addMember(user: User) {
    const eligible = this.availableUsers()?.some((candidate) => candidate.id === user.id);
    if (!this.canManageMembers() || this.membershipBusy() || !eligible) return;

    this.startChange({ action: 'add', userId: user.id });
    this.api.addGroupMember(this.conversationId(), user.username).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.memberChange.set(null)),
    ).subscribe({
      next: ({ username }) => this.finishChange(`Se agregó a @${username}`),
      error: (error: unknown) => this.handleChangeError(error, 'No se pudo agregar al integrante.'),
    });
  }

  protected removeMember(member: GroupMember) {
    const isSelf = member.userId.toLowerCase() === this.auth.currentUserId();
    if (!this.canManageMembers() || this.membershipBusy() || isSelf) return;
    if (!window.confirm(`¿Expulsar a @${member.username} del grupo?`)) return;

    this.startChange({ action: 'remove', userId: member.userId });
    this.api.removeGroupMember(this.conversationId(), member.userId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.memberChange.set(null)),
    ).subscribe({
      next: () => this.finishChange(`Se expulsó a @${member.username}`),
      error: (error: unknown) => this.handleChangeError(error, 'No se pudo expulsar al integrante.'),
    });
  }

  protected promoteMember(member: GroupMember) {
    if (!this.canManageMembers() || this.membershipBusy() || member.role !== 'MEMBER') return;

    this.startChange({ action: 'promote', userId: member.userId });
    this.api.promoteGroupMember(this.conversationId(), member.userId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.memberChange.set(null)),
    ).subscribe({
      next: () => this.finishChange(`@${member.username} ahora es administrador`),
      error: (error: unknown) => this.handleChangeError(error, 'No se pudo promover al integrante.'),
    });
  }

  protected roleLabel(role: GroupMember['role']) {
    return role === 'ADMIN' ? 'Administrador' : 'Miembro';
  }

  private startChange(change: MembershipChange) {
    this.memberChange.set(change);
    this.confirmedChange.set('');
    this.changeError.set('');
  }

  private finishChange(message: string) {
    this.confirmedChange.set(message);
    this.load();
  }

  private handleChangeError(error: unknown, fallback: string) {
    const response = error instanceof HttpErrorResponse ? error : null;
    const message: unknown = response?.error?.message;
    this.changeError.set(typeof message === 'string' && message.trim() ? message.trim() : fallback);
    if (response && [403, 404, 409].includes(response.status)) this.load();
  }
}
