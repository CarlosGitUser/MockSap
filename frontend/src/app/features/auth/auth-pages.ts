import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, User } from '../../core/auth/auth';
import { avatarInitials } from '../../shared/avatar-initials';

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

@Component({
  imports: [RouterLink],
  host: { class: 'auth-page' },
  template: `
    <section class="auth-card mx-auto max-w-lg p-5 sm:p-8" aria-labelledby="account-title">
      <header class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 id="account-title" class="m-0 text-3xl leading-tight font-semibold tracking-tight">Mi cuenta</h1>
        <a routerLink="/chat" class="button-secondary text-sm">Volver a chats</a>
      </header>
      @if (user(); as profile) {
        @let name = profile.displayName.trim() || profile.username;
        <div class="flex items-center gap-3 rounded-2xl bg-accent-subtle p-4">
          <span class="avatar avatar-accent h-12 basis-12 text-base" aria-hidden="true">{{ initials(name) }}</span>
          <div class="min-w-0">
            <p class="m-0 wrap-break-word text-lg font-semibold">{{ name }}</p>
            <p class="m-0 wrap-break-word text-sm text-muted">{{ '@' + profile.username }}</p>
          </div>
        </div>
      }
      @if (loading()) {
        <p role="status" class="mt-3 mb-0 rounded-lg bg-accent-subtle px-3 py-2 text-sm text-muted">Consultando perfil…</p>
      }
      @if (error()) {
        <p role="alert" class="mt-3 mb-0 rounded-lg bg-danger-soft px-3 py-2 text-sm">{{ error() }}</p>
      }
      <div class="mt-5 grid gap-2 sm:grid-cols-2">
        <button type="button" class="button-secondary" (click)="load()" [disabled]="loading() || signingOut()">
          Consultar mi perfil
        </button>
        <button type="button" class="bg-danger-soft text-danger enabled:hover:bg-danger enabled:hover:text-surface"
          (click)="logout()" [disabled]="signingOut()">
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
  protected readonly initials = avatarInitials;

  constructor() {
    void this.load();
  }

  protected async load() {
    if (this.loading() || this.signingOut()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.user.set(await firstValueFrom(this.http.get<User>('/api/users/me')));
    } catch {
      this.error.set('No se pudo consultar el perfil.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async logout() {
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
