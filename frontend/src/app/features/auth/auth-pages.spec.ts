import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AccountPage, SignInPage } from './auth-pages';

describe('SignInPage', () => {
  let fixture: ComponentFixture<SignInPage>;
  let page: HTMLElement;
  let requests: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(SignInPage);
    page = fixture.nativeElement;
    requests = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => requests.verify());

  function enter(name: string, value: string) {
    const input = page.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function submit() {
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }

  async function selectRegistration() {
    page.querySelector<HTMLButtonElement>('button[type="button"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('reports missing login fields and skips the request', () => {
    submit();
    expect(page.querySelector('#username-error')?.textContent).toContain('Escribe tu usuario');
    expect(page.querySelector('#password-error')?.textContent).toContain('Escribe tu contraseña');
    requests.expectNone('/api/auth/login');
  });

  it('validates registration lengths and rejects a blank display name', async () => {
    await selectRegistration();
    enter('username', 'ab');
    enter('password', 'abc');
    enter('displayName', '   ');
    submit();
    expect(page.querySelector('#username-error')?.textContent).toContain('entre 3 y 64');
    expect(page.querySelector('#password-error')?.textContent).toContain('al menos 4');
    expect(page.querySelector('#display-name-error')?.textContent).toContain('Escribe un nombre');
    requests.expectNone('/api/auth/register');

    enter('username', 'a'.repeat(65));
    enter('password', 'clave');
    enter('displayName', 'Ana');
    submit();
    expect(page.querySelector('#username-error')?.textContent).toContain('entre 3 y 64');
    requests.expectNone('/api/auth/register');
  });

  it('shows incorrect credentials and blocks duplicate submissions while busy', async () => {
    enter('username', 'ab');
    enter('password', 'abc');
    submit();
    expect(page.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(page.querySelector('form')?.getAttribute('aria-busy')).toBe('true');
    submit();
    requests.expectOne('/api/auth/login').flush(null, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Usuario o contraseña incorrectos');
    expect(page.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });

  it('reports a duplicate username and keeps the registration form open', async () => {
    await selectRegistration();
    enter('username', 'ana');
    enter('password', 'clave');
    enter('displayName', 'Ana');
    submit();
    requests.expectOne('/api/auth/register').flush(null, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Ese nombre de usuario ya existe');
    expect(page.querySelector('input[name="displayName"]')).not.toBeNull();
    requests.expectNone('/api/auth/login');
  });

  it('logs in after successful registration and opens the chat page', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await selectRegistration();
    enter('username', 'ana');
    enter('password', 'clave');
    enter('displayName', 'Ana');
    submit();

    const registration = requests.expectOne('/api/auth/register');
    expect(registration.request.body).toEqual({ username: 'ana', password: 'clave', displayName: 'Ana' });
    requests.expectNone('/api/auth/login');
    const user = { id: '123', username: 'ana', displayName: 'Ana' };
    registration.flush(user, { status: 201, statusText: 'Created' });
    await Promise.resolve();

    const login = requests.expectOne('/api/auth/login');
    expect(login.request.body).toEqual({ username: 'ana', password: 'clave' });
    login.flush({ accessToken: 'token', user });
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith('/chat');
  });
});

describe('AccountPage', () => {
  let fixture: ComponentFixture<AccountPage>;
  let page: HTMLElement;
  let requests: HttpTestingController;
  const profile = {
    id: '123', displayName: 'Ángela Núñez', username: 'angela', avatarUrl: 'https://example.com/angela.png',
  };
  const patch = { method: 'PATCH', url: '/api/users/123' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AccountPage);
    page = fixture.nativeElement;
    requests = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => requests.verify());

  async function render() {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function loadProfile() {
    requests.expectOne({ method: 'GET', url: '/api/users/me' }).flush(profile);
    await render();
  }

  function field(name: 'displayName' | 'avatarUrl') {
    return page.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  }

  function enter(name: 'displayName' | 'avatarUrl', value: string) {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function saveButton() {
    return page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  }

  function submit() {
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }

  it('uses the profile avatar URL and falls back to the display name initials on error', async () => {
    await loadProfile();

    const image = page.querySelector('app-avatar img')!;
    expect(image.getAttribute('src')).toBe(profile.avatarUrl);
    image.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(page.querySelector('app-avatar')?.textContent?.trim()).toBe('ÁN');
  });

  it('announces a pending profile, displays the error and allows retry', async () => {
    const consult = page.querySelector<HTMLButtonElement>('button.button-secondary')!;
    expect(consult.disabled).toBe(true);
    expect(page.querySelector('[role="status"]')?.textContent).toBe('Consultando perfil…');
    requests.expectOne('/api/users/me').flush(null, { status: 500, statusText: 'Server error' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe('No se pudo consultar el perfil.');
    expect(consult.disabled).toBe(false);

    consult.click();
    requests.expectOne('/api/users/me').flush({ id: '123', displayName: 'Ángela Núñez', username: 'angela' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[aria-hidden="true"]')?.textContent).toBe('ÁN');
    expect(page.textContent).toContain('@angela');
    expect(page.querySelector('[role="status"], [role="alert"]')).toBeNull();
  });

  it('sends only the modified name and replaces the profile with the confirmed response', async () => {
    await loadProfile();
    expect(field('displayName').value).toBe(profile.displayName);
    expect(field('avatarUrl').value).toBe(profile.avatarUrl);
    expect(saveButton().disabled).toBe(true);

    enter('displayName', '  Ángela Rivera  ');
    saveButton().click();
    const request = requests.expectOne(patch);
    expect(request.request.body).toStrictEqual({ displayName: 'Ángela Rivera' });
    expect(page.textContent).toContain(profile.displayName);
    request.flush({ ...profile, displayName: 'Ángela R.' });
    await render();

    expect(page.textContent).toContain('Ángela R.');
    expect(field('displayName').value).toBe('Ángela R.');
    expect(field('avatarUrl').value).toBe(profile.avatarUrl);
    expect(saveButton().disabled).toBe(true);
  });

  it('sends an explicit null to remove the avatar and shows initials after confirmation', async () => {
    await loadProfile();
    const remove = page.querySelector<HTMLButtonElement>('form button[type="button"]')!;
    expect(remove.textContent?.trim()).toBe('Quitar avatar');
    remove.click();
    fixture.detectChanges();

    saveButton().click();
    const request = requests.expectOne(patch);
    expect(request.request.body).toStrictEqual({ avatarUrl: null });
    expect(page.querySelector('app-avatar img')?.getAttribute('src')).toBe(profile.avatarUrl);
    request.flush({ ...profile, avatarUrl: null });
    await render();

    expect(field('avatarUrl').value).toBe('');
    expect(page.querySelector('app-avatar img')).toBeNull();
    expect(page.querySelector('app-avatar')?.textContent?.trim()).toBe('ÁN');
    expect(field('displayName').value).toBe(profile.displayName);
  });

  it('skips PATCH when the normalized values are unchanged', async () => {
    await loadProfile();
    enter('displayName', '  ' + profile.displayName);
    enter('avatarUrl', profile.avatarUrl + '  ');
    expect(saveButton().disabled).toBe(true);
    submit();
    requests.expectNone(patch);
  });

  it('rejects names outside 3 to 64 characters and avatar URLs longer than 255 after trimming', async () => {
    await loadProfile();
    for (const invalidName of ['  AB  ', 'x'.repeat(65)]) {
      enter('displayName', invalidName);
      expect(field('displayName').getAttribute('aria-invalid')).toBe('true');
      expect(saveButton().disabled).toBe(true);
      submit();
      requests.expectNone(patch);
    }

    enter('displayName', profile.displayName);
    enter('avatarUrl', 'x'.repeat(256));
    expect(field('avatarUrl').getAttribute('aria-invalid')).toBe('true');
    expect(saveButton().disabled).toBe(true);
    submit();
    requests.expectNone(patch);
  });

  it('blocks duplicate submissions and preserves both draft fields for retry after a failed PATCH', async () => {
    await loadProfile();
    const displayName = '  Ángela Rivera  ';
    const avatarUrl = '  https://example.com/nuevo.png  ';
    enter('displayName', displayName);
    enter('avatarUrl', avatarUrl);

    submit();
    submit();
    const request = requests.expectOne(patch);
    const changes = { displayName: displayName.trim(), avatarUrl: avatarUrl.trim() };
    expect(request.request.body).toStrictEqual(changes);
    expect(saveButton().disabled).toBe(true);
    expect(saveButton().textContent?.trim()).toBe('Guardando…');
    request.flush(null, { status: 500, statusText: 'Server error' });
    await render();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain('No se pudieron guardar los cambios');
    expect(field('displayName').value).toBe(displayName);
    expect(field('avatarUrl').value).toBe(avatarUrl);
    expect(page.textContent).toContain(profile.displayName);
    expect(page.querySelector('app-avatar img')?.getAttribute('src')).toBe(profile.avatarUrl);
    expect(saveButton().disabled).toBe(false);

    saveButton().click();
    const retry = requests.expectOne(patch);
    expect(retry.request.body).toStrictEqual(changes);
    retry.flush({ ...profile, ...changes });
    await render();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('app-avatar img')?.getAttribute('src')).toBe(changes.avatarUrl);
    expect(saveButton().disabled).toBe(true);
  });
});
