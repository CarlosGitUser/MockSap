import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService, User } from '../../core/auth/auth';

@Component({
  imports: [FormsModule],
  template: `
    <section>
      <h1>{{ registering() ? 'Crear cuenta' : 'Iniciar sesión' }}</h1>
      <form (ngSubmit)="submit()">
        <label>Usuario <input name="username" [(ngModel)]="username" autocomplete="username" required></label>
        @if (registering()) {
          <label>Nombre visible <input name="displayName" [(ngModel)]="displayName" required></label>
        }
        <label>Contraseña
          <input name="password" type="password" [(ngModel)]="password" required
            [autocomplete]="registering() ? 'new-password' : 'current-password'">
        </label>
        <button [disabled]="busy()">{{ registering() ? 'Registrarme' : 'Entrar' }}</button>
      </form>
      @if (error()) { <p role="alert">{{ error() }}</p> }
      <button class="secondary" type="button" [disabled]="busy()" (click)="toggle()">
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
  protected username = '';
  protected displayName = '';
  protected password = '';

  protected toggle() {
    this.error.set('');
    this.registering.update((value) => !value);
  }

  protected async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    let creatingAccount = this.registering();
    try {
      if (creatingAccount) {
        await firstValueFrom(this.auth.register(this.username, this.displayName, this.password));
        creatingAccount = false;
        this.registering.set(false);
      }
      await firstValueFrom(this.auth.login(this.username, this.password));
      this.password = '';
      await this.router.navigateByUrl('/account');
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.error.set('Ese nombre de usuario ya existe.');
      } else if (error instanceof HttpErrorResponse && error.status === 401) {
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
  template: `
    <section>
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
