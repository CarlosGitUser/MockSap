import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, User } from '../../core/auth/auth';

@Component({
  imports: [FormsModule],
  template: `
    <section class="mx-auto max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-emerald-950/10 sm:p-8"
      aria-labelledby="auth-title">
      <h1 id="auth-title" class="mt-0 mb-6 text-2xl font-semibold tracking-tight">
        {{ registering() ? 'Crear cuenta' : 'Iniciar sesión' }}
      </h1>
      <form #authForm="ngForm" class="grid gap-5" (ngSubmit)="submit(authForm)"
        [attr.aria-busy]="busy()">
        @let usernameInvalid = usernameField.invalid && (usernameField.touched || authForm.submitted);
        <label class="grid gap-1.5 text-sm font-medium">
          Usuario
          <input name="username" [(ngModel)]="username" #usernameField="ngModel"
            [class]="inputClasses" autocomplete="username" required
            [minlength]="registering() ? 3 : null" [maxlength]="registering() ? 64 : null"
            [readOnly]="busy()" [attr.aria-invalid]="usernameInvalid || null"
            [attr.aria-describedby]="usernameInvalid ? 'username-error' : null">
          @if (usernameInvalid) {
            <span id="username-error" class="text-sm text-red-800">
              {{ usernameField.hasError('required') ? 'Escribe tu usuario.' : 'Usa entre 3 y 64 caracteres.' }}
            </span>
          }
        </label>
        @if (registering()) {
          @let nameInvalid = nameField.invalid && (nameField.touched || authForm.submitted);
          <label class="grid gap-1.5 text-sm font-medium">
            Nombre visible
            <input name="displayName" [(ngModel)]="displayName" #nameField="ngModel"
              [class]="inputClasses" autocomplete="nickname" required pattern=".*\\S.*"
              [readOnly]="busy()" [attr.aria-invalid]="nameInvalid || null"
              [attr.aria-describedby]="nameInvalid ? 'display-name-error' : null">
            @if (nameInvalid) {
              <span id="display-name-error" class="text-sm text-red-800">Escribe un nombre visible.</span>
            }
          </label>
        }
        @let passwordInvalid = passwordField.invalid && (passwordField.touched || authForm.submitted);
        <label class="grid gap-1.5 text-sm font-medium">
          Contraseña
          <input name="password" type="password" [(ngModel)]="password" #passwordField="ngModel"
            [class]="inputClasses" required [minlength]="registering() ? 4 : null"
            [autocomplete]="registering() ? 'new-password' : 'current-password'"
            [readOnly]="busy()" [attr.aria-invalid]="passwordInvalid || null"
            [attr.aria-describedby]="passwordInvalid ? 'password-error' : null">
          @if (passwordInvalid) {
            <span id="password-error" class="text-sm text-red-800">
              {{ passwordField.hasError('required') ? 'Escribe tu contraseña.' : 'Usa al menos 4 caracteres.' }}
            </span>
          }
        </label>
        @if (error()) {
          <p role="alert" class="m-0 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{{ error() }}</p>
        }
        <button type="submit" [disabled]="busy()"
          class="rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white hover:bg-emerald-900
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700
            disabled:cursor-wait disabled:opacity-60">
          {{ busy() ? 'Enviando…' : registering() ? 'Registrarme' : 'Entrar' }}
        </button>
      </form>
      <button type="button" [disabled]="busy()" (click)="toggle(authForm)"
        class="mt-4 rounded-lg bg-transparent px-0 py-1 text-sm font-semibold text-emerald-800
          hover:underline focus-visible:outline-2 focus-visible:outline-offset-2
          focus-visible:outline-emerald-700 disabled:opacity-60">
        {{ registering() ? 'Ya tengo cuenta' : 'Crear una cuenta' }}
      </button>
    </section>
  `,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly registering = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly inputClasses = 'box-border w-full rounded-lg border border-solid border-emerald-900/30 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-emerald-700 aria-invalid:border-red-700';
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
  template: `
    <section class="mx-auto max-w-md">
      <a routerLink="/chat" class="text-sm font-semibold text-emerald-800">Volver a chats</a>
      <h1>Mi cuenta</h1>
      @if (user(); as profile) {
        <p>{{ profile.displayName }} · @{{ profile.username }}</p>
      }
      @if (error()) { <p role="alert">{{ error() }}</p> }
      <button class="secondary" (click)="load()">Consultar mi perfil</button>
      <button (click)="logout()" [disabled]="signingOut()">Cerrar sesión</button>
    </section>
  `,
})
export class AccountPage {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly user = signal<User | null>(null);
  protected readonly error = signal('');
  protected readonly signingOut = signal(false);

  constructor() {
    void this.load();
  }

  protected async load() {
    this.error.set('');
    try {
      this.user.set(await firstValueFrom(this.http.get<User>('/api/users/me')));
    } catch {
      this.error.set('No se pudo consultar el perfil.');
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
