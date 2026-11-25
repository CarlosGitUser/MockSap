import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth';
import { ChatApi, type GroupDetails, type GroupMember } from '../../core/chat/chat-api';

@Component({
  selector: 'app-group-members',
  template: `
    <section id="group-members-panel" aria-labelledby="group-members-title"
      class="min-w-0 rounded-xl bg-canvas p-3 ring-1 ring-divider">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 id="group-members-title" class="m-0 text-base font-semibold">Integrantes</h3>
        @if (currentRole(); as role) {
          <p class="m-0 text-sm text-muted">Tu rol <strong class="text-ink">{{ roleLabel(role) }}</strong></p>
        }
      </div>

      @if (loading()) {
        <p role="status" class="mt-2 mb-0 text-sm text-muted">Cargando integrantes…</p>
      } @else if (loadError()) {
        <p role="alert" class="mt-2 mb-2 text-sm">No se pudieron cargar los integrantes.</p>
        <button type="button" class="button-secondary text-sm" (click)="load()">Reintentar</button>
      } @else if (details(); as group) {
        <ul aria-label="Integrantes del grupo" tabindex="0"
          class="mt-2 mb-0 grid max-h-[min(28dvh,14rem)] list-none gap-1 overflow-y-auto overscroll-contain p-0">
          @for (member of group.members; track member.userId) {
            @let displayName = member.displayName?.trim();
            <li class="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2">
              <div class="min-w-0 wrap-break-word">
                <span class="block text-sm font-semibold">
                  {{ displayName || '@' + member.username }}
                  @if (member === currentMember()) {
                    <span class="font-normal text-muted">(Tú)</span>
                  }
                </span>
                @if (displayName) {
                  <span class="block text-xs text-muted">{{ '@' + member.username }}</span>
                }
              </div>
              <span class="shrink-0 rounded-full bg-accent-soft px-2 py-1 text-xs font-medium text-accent-hover">
                {{ roleLabel(member.role) }}
              </span>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class GroupMembers implements OnInit {
  readonly conversationId = input.required<string>();
  private readonly api = inject(ChatApi);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly details = signal<GroupDetails | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal(false);
  protected readonly currentMember = computed(() => {
    const userId = this.auth.currentUserId();
    return this.details()?.members.find((member) => member.userId.toLowerCase() === userId);
  });
  protected readonly currentRole = computed(() => this.currentMember()?.role);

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
      next: (details) => this.details.set(details),
      error: () => {
        this.details.set(null);
        this.loadError.set(true);
      },
    });
  }

  protected roleLabel(role: GroupMember['role']) {
    return role === 'ADMIN' ? 'Administrador' : 'Miembro';
  }
}
