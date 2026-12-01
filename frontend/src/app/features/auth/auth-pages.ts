import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, User } from '../../core/auth/auth';
import { Avatar } from '../../shared/avatar';

@Component({
  imports: [FormsModule],
  host: { class: 'auth-page' },
  template: `
    <section class="auth-card sign-in-card mx-auto grid max-w-4xl overflow-hidden p-0"
      aria-labelledby="auth-title">
      <div class="sign-in-art" aria-hidden="true">
        <span class="sign-in-mark"><span></span></span>
      </div>
      <div class="min-w-0 p-5 sm:p-8">
        <h1 id="auth-title" class="mt-0 mb-5 text-3xl leading-tight font-semibold tracking-tight">
          {{ registering() ? 'Crear cuenta' : 'Iniciar sesión' }}
        </h1>
        <form #authForm="ngForm" class="grid gap-4 sm:gap-5" (ngSubmit)="submit(authForm)"
          [attr.aria-busy]="busy()">
          @let usernameInvalid = usernameField.invalid && (usernameField.touched || authForm.submitted);
          <label class="grid gap-1.5 text-sm font-medium">
            Usuario
            <input name="username" [(ngModel)]="username" #usernameField="ngModel"
              class="w-full" autocomplete="username" required
              [minlength]="registering() ? 3 : null" [maxlength]="registering() ? 64 : null"
              [readOnly]="busy()" [attr.aria-invalid]="usernameInvalid || null"
              [attr.aria-describedby]="usernameInvalid ? 'username-error' : null">
            @if (usernameInvalid) {
              <span id="username-error" class="text-sm text-danger">
                {{ usernameField.hasError('required') ? 'Escribe tu usuario.' : 'Usa entre 3 y 64 caracteres.' }}
              </span>
            }
          </label>
          @if (registering()) {
            @let nameInvalid = nameField.invalid && (nameField.touched || authForm.submitted);
            <label class="grid gap-1.5 text-sm font-medium">
              Nombre visible
              <input name="displayName" [(ngModel)]="displayName" #nameField="ngModel"
                class="w-full" autocomplete="nickname" required pattern=".*\\S.*"
                [readOnly]="busy()" [attr.aria-invalid]="nameInvalid || null"
                [attr.aria-describedby]="nameInvalid ? 'display-name-error' : null">
              @if (nameInvalid) {
                <span id="display-name-error" class="text-sm text-danger">Escribe un nombre visible.</span>
              }
            </label>
          }
          @let passwordInvalid = passwordField.invalid && (passwordField.touched || authForm.submitted);
          <label class="grid gap-1.5 text-sm font-medium">
            Contraseña
            <input name="password" type="password" [(ngModel)]="password" #passwordField="ngModel"
              class="w-full" required [minlength]="registering() ? 4 : null"
              [autocomplete]="registering() ? 'new-password' : 'current-password'"
              [readOnly]="busy()" [attr.aria-invalid]="passwordInvalid || null"
              [attr.aria-describedby]="passwordInvalid ? 'password-error' : null">
            @if (passwordInvalid) {
              <span id="password-error" class="text-sm text-danger">
                {{ passwordField.hasError('required') ? 'Escribe tu contraseña.' : 'Usa al menos 4 caracteres.' }}
              </span>
            }
          </label>
          @if (error()) {
            <p role="alert" class="m-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ error() }}</p>
          }
          <button type="submit" [disabled]="busy()" class="px-4 disabled:cursor-wait">
            {{ busy() ? 'Enviando…' : registering() ? 'Registrarme' : 'Entrar' }}
          </button>
        </form>
        <button type="button" [disabled]="busy()" (click)="toggle(authForm)"
          class="mt-3 w-full bg-transparent text-sm text-accent enabled:hover:bg-accent-subtle">
          {{ registering() ? 'Ya tengo cuenta' : 'Crear una cuenta' }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .sign-in-art {
      display: grid;
      min-height: 6rem;
      place-items: center;
      background:
        repeating-radial-gradient(circle at center, transparent 0 31px,
          color-mix(in srgb, var(--color-surface) 16%, transparent) 31px 32px),
        linear-gradient(145deg, var(--color-accent-hover), var(--color-accent));
    }

    .sign-in-mark {
      position: relative;
      width: 6rem;
      height: 3.5rem;
    }

    .sign-in-mark::before,
    .sign-in-mark::after {
      position: absolute;
      width: 3.75rem;
      height: 2.5rem;
      border-radius: 0.875rem;
      content: '';
    }

    .sign-in-mark::before {
      inset-block-start: 0;
      inset-inline-end: 0;
      border-end-end-radius: 0.25rem;
      background: var(--color-accent-soft);
    }

    .sign-in-mark::after {
      inset-block-end: 0;
      inset-inline-start: 0;
      border-end-start-radius: 0.25rem;
      background: var(--color-surface);
      box-shadow: 0 0.25rem 0.75rem color-mix(in srgb, var(--color-ink) 22%, transparent);
    }

    .sign-in-mark span {
      position: absolute;
      z-index: 1;
      inset-block-end: 1rem;
      inset-inline-start: 0.95rem;
      width: 0.375rem;
      height: 0.375rem;
      border-radius: 50%;
      background: var(--color-accent);
      box-shadow: 0.75rem 0 var(--color-accent), 1.5rem 0 var(--color-accent);
    }

    @media (min-width: 48rem) {
      .sign-in-card {
        grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      }

      .sign-in-mark {
        transform: scale(1.75);
      }
    }
  `,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly registering = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected username = '';
  protected displayName = '';
  protected password = '';

  protected toggle(form: NgForm) {
    this.error.set('');
    form.resetForm({ username: this.username, displayName: this.displayName, password: this.password });
    this.registering.update((value) => !value);
  }

  protected async submit(form: NgForm) {
    if (this.busy()) return;
    this.error.set('');
    if (form.invalid) return;
    this.busy.set(true);
    let creatingAccount = this.registering();
    try {
      if (creatingAccount) {
        await firstValueFrom(this.auth.register(this.username, this.displayName, this.password));
        creatingAccount = false;
        this.registering.set(false);
      }
      await firstValueFrom(this.auth.login(this.username, this.password));
      this.password = '';
      await this.router.navigateByUrl('/chat');
    } catch (error) {
      if (creatingAccount && error instanceof HttpErrorResponse && error.status === 409) {
        this.error.set('Ese nombre de usuario ya existe.');
      } else if (!creatingAccount && error instanceof HttpErrorResponse && error.status === 401) {
        this.error.set('Usuario o contraseña incorrectos.');
      } else {
        this.error.set(creatingAccount ? 'No se pudo crear la cuenta. Revisa los datos.' : 'No se pudo iniciar sesión.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}

interface PatchProfileRequest {
  displayName?: string;
  avatarUrl?: string | null;
}

@Component({
  imports: [FormsModule, RouterLink, Avatar],
  host: { class: 'auth-page' },
  template: `
    <section class="auth-card mx-auto max-w-lg p-5 sm:p-8" aria-labelledby="account-title">
      <header class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 id="account-title" class="m-0 text-3xl leading-tight font-semibold tracking-tight">Mi cuenta</h1>
        <a routerLink="/chat" class="button-secondary text-sm">Volver a chats</a>
      </header>
      @if (user(); as profile) {
        @let name = (profile.displayName || '').trim() || profile.username;
        <div class="flex items-center gap-3 rounded-2xl bg-accent-subtle p-4">
          <app-avatar class="avatar-accent h-12 basis-12 text-base" [label]="name" [url]="profile.avatarUrl" />
          <div class="min-w-0">
            <p class="m-0 wrap-break-word text-lg font-semibold">{{ name }}</p>
            <p class="m-0 wrap-break-word text-sm text-muted">{{ '@' + profile.username }}</p>
          </div>
        </div>
        <form class="mt-5 grid gap-3" aria-label="Editar perfil" (ngSubmit)="save()"
          [attr.aria-busy]="saving()">
          <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0"
            [disabled]="loading() || saving() || signingOut()">
            <label class="grid gap-1 text-sm font-medium">
              Nombre visible
              <input name="displayName" class="min-w-0" autocomplete="nickname"
                [ngModel]="draftName()" (ngModelChange)="draftName.set($event)"
                [attr.aria-invalid]="invalidName() ? 'true' : null"
                [attr.aria-describedby]="invalidName() ? 'profile-name-error' : null">
            </label>
            @if (invalidName()) {
              <p id="profile-name-error" class="m-0 text-sm text-danger">
                Escribe un nombre de 3 a 64 caracteres.
              </p>
            }
            <label class="grid gap-1 text-sm font-medium">
              URL del avatar
              <input name="avatarUrl" class="min-w-0" inputmode="url" autocomplete="off"
                [ngModel]="draftAvatarUrl()" (ngModelChange)="draftAvatarUrl.set($event)"
                [attr.aria-invalid]="invalidAvatar() ? 'true' : null"
                [attr.aria-describedby]="invalidAvatar() ? 'profile-avatar-error' : null">
            </label>
            @if (invalidAvatar()) {
              <p id="profile-avatar-error" class="m-0 text-sm text-danger">
                La URL del avatar admite hasta 255 caracteres.
              </p>
            }
            @if (draftAvatarUrl()) {
              <button type="button" class="button-secondary justify-self-start"
                (click)="draftAvatarUrl.set('')">Quitar avatar</button>
            }
          </fieldset>
          @if (saveError()) {
            <p role="alert" class="m-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ saveError() }}</p>
          }
          <button type="submit" class="justify-self-start" [disabled]="!canSave()">
            {{ saving() ? 'Guardando…' : 'Guardar cambios' }}
          </button>
        </form>
      }
      @if (loading()) {
        <p role="status" class="mt-3 mb-0 rounded-lg bg-accent-subtle px-3 py-2 text-sm text-muted">Consultando perfil…</p>
      }
      @if (error()) {
        <p role="alert" class="mt-3 mb-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ error() }}</p>
      }
      <div class="mt-5 grid gap-2 sm:grid-cols-2">
        <button type="button" class="button-secondary" (click)="load()"
          [disabled]="loading() || saving() || signingOut()">
          Consultar mi perfil
        </button>
        <button type="button" class="bg-danger-soft text-danger enabled:hover:bg-danger enabled:hover:text-surface"
          (click)="logout()" [disabled]="saving() || signingOut()">
          {{ signingOut() ? 'Cerrando sesión…' : 'Cerrar sesión' }}
        </button>
      </div>
    </section>
  `,
})
export class AccountPage {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly user = signal<User | null>(null);
  protected readonly error = signal('');
  protected readonly loading = signal(false);
  protected readonly signingOut = signal(false);
  protected readonly draftName = signal('');
  protected readonly draftAvatarUrl = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  private readonly changes = computed((): PatchProfileRequest => {
    const profile = this.user();
    if (!profile) return {};

    const displayName = this.draftName().trim();
    const avatarUrl = this.draftAvatarUrl().trim() || null;
    const changes: PatchProfileRequest = {};
    if (displayName !== (profile.displayName || '').trim()) changes.displayName = displayName;
    if (avatarUrl !== (profile.avatarUrl?.trim() || null)) changes.avatarUrl = avatarUrl;
    return changes;
  });
  protected readonly invalidName = computed(() => {
    const { displayName } = this.changes();
    return displayName !== undefined && (displayName.length < 3 || displayName.length > 64);
  });
  protected readonly invalidAvatar = computed(() => (this.changes().avatarUrl?.length ?? 0) > 255);
  protected readonly canSave = computed(() =>
    !this.loading() && !this.saving() && !this.signingOut()
    && !this.invalidName() && !this.invalidAvatar() && Object.keys(this.changes()).length > 0,
  );

  constructor() {
    void this.load();
  }

  protected async load() {
    if (this.loading() || this.saving() || this.signingOut()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.applyProfile(await firstValueFrom(this.http.get<User>('/api/users/me')));
    } catch {
      this.error.set('No se pudo consultar el perfil.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async save() {
    const profile = this.user();
    if (!profile || !this.canSave()) return;
    const url = `/api/users/${encodeURIComponent(profile.id)}`;
    const changes = this.changes();
    this.saving.set(true);
    this.saveError.set('');
    try {
      this.applyProfile(await firstValueFrom(this.http.patch<User>(url, changes)));
    } catch {
      this.saveError.set('No se pudieron guardar los cambios. Vuelve a intentarlo.');
    } finally {
      this.saving.set(false);
    }
  }

  private applyProfile(profile: User) {
    this.user.set(profile);
    this.draftName.set(profile.displayName || '');
    this.draftAvatarUrl.set(profile.avatarUrl || '');
    this.saveError.set('');
  }

  protected async logout() {
    if (this.saving() || this.signingOut()) return;
    this.signingOut.set(true);
    this.error.set('');
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/login');
    } catch {
      this.error.set('No se pudo cerrar la sesión. Vuelve a intentarlo.');
    } finally {
      this.signingOut.set(false);
    }
  }
}
