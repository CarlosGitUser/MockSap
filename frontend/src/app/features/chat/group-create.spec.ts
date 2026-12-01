import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth/auth';
import { GroupCreate } from './group-create';

const currentUser = { id: 'user-1', username: 'carlos', displayName: 'Carlos' };
const ana = { id: 'user-2', username: 'ana', displayName: 'Ana' };
const andres = { id: 'user-3', username: 'andres', displayName: 'Andrés' };
const groupUrl = '/api/conversations/group';

describe('GroupCreate', () => {
  let fixture: ComponentFixture<GroupCreate>;
  let requests: HttpTestingController;
  let panel: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUserId: () => currentUser.id } },
      ],
    });
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GroupCreate);
    panel = fixture.nativeElement;
    await render();
  });

  afterEach(() => requests.verify());

  async function render() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function changeInput(id: string, value: string) {
    const input = panel.querySelector<HTMLInputElement>(id)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input;
  }

  function createButton() {
    return panel.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  }

  function submit() {
    panel.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  function searchResults() {
    return [...panel.querySelectorAll<HTMLButtonElement>('[aria-label="Resultados de invitación"] button')];
  }

  function invitees() {
    return [...panel.querySelectorAll('[aria-label="Invitados seleccionados"] li > span')]
      .map((guest) => guest.textContent);
  }

  async function search(prefix: string) {
    changeInput('#invitee-prefix', prefix);
    await render();
    panel.querySelector<HTMLButtonElement>('#invitee-prefix + button')!.click();
    return requests.expectOne({ method: 'GET', url: '/api/users?search=' + prefix.trim() });
  }

  it('requires a valid name and an invitee, and focuses the name input', async () => {
    expect(document.activeElement).toBe(panel.querySelector('#group-name'));
    changeInput('#group-name', 'Equipo');
    await render();
    expect(createButton().disabled).toBe(true);
    (await search('ana')).flush([ana]);
    await render();
    searchResults()[0].click();

    const nameInput = changeInput('#group-name', '   ');
    await render();
    expect(createButton().disabled).toBe(true);
    submit();
    requests.expectNone(groupUrl);

    expect(nameInput.maxLength).toBe(64);
    changeInput('#group-name', 'a'.repeat(65));
    await render();
    expect(createButton().disabled).toBe(true);
    submit();
    requests.expectNone(groupUrl);

    changeInput('#group-name', 'a'.repeat(64));
    await render();
    expect(createButton().disabled).toBe(false);
  });

  it('filters the signed-in user and keeps unique invitees across searches', async () => {
    (await search(' a ')).flush([currentUser, ana, andres]);
    await render();
    const candidates = searchResults();
    expect(candidates.map((button) => button.textContent)).toEqual([
      expect.stringContaining('@ana'),
      expect.stringContaining('@andres'),
    ]);
    candidates[0].click();
    candidates[0].click();
    await render();
    expect(invitees()).toEqual(['@ana']);

    (await search('an')).flush([ana, andres]);
    await render();
    expect(searchResults()).toHaveLength(1);
    searchResults()[0].click();
    await render();
    expect(invitees()).toEqual(['@ana', '@andres']);

    panel.querySelector<HTMLButtonElement>('button[aria-label="Quitar a @ana"]')!.click();
    await render();
    expect(invitees()).toEqual(['@andres']);
    expect(searchResults()[0].textContent).toContain('@ana');
  });

  it('shows invitee avatars and falls back to initials when the URL is missing', async () => {
    const avatarUrl = 'https://example.com/ana.png';
    (await search('an')).flush([{ ...ana, avatarUrl }, andres]);
    await render();

    const [anaResult, andresResult] = searchResults();
    expect(anaResult.querySelector('app-avatar img')?.getAttribute('src')).toBe(avatarUrl);
    expect(andresResult.querySelector('app-avatar')?.textContent?.trim()).toBe('A');
  });

  it('searches on Enter and keeps selected invitees when the lookup fails', async () => {
    changeInput('#group-name', 'Equipo');
    (await search('ana')).flush([ana]);
    await render();
    searchResults()[0].click();
    const prefix = changeInput('#invitee-prefix', 'andres');
    await render();

    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    prefix.dispatchEvent(enter);
    const lookup = requests.expectOne({ method: 'GET', url: '/api/users?search=andres' });
    await render();
    expect(enter.defaultPrevented).toBe(true);
    expect(panel.querySelector('[role="status"]')?.textContent).toContain('Buscando invitados');
    lookup.flush(null, { status: 500, statusText: 'Server Error' });
    await render();

    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('No se pudo buscar invitados');
    expect(invitees()).toEqual(['@ana']);
    requests.expectNone(groupUrl);
  });

  it('blocks repeat submissions and preserves the form when creation fails', async () => {
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    const name = changeInput('#group-name', '  Equipo  ');
    (await search('an')).flush([ana, andres]);
    await render();
    searchResults()[0].click();
    searchResults()[1].click();
    await render();

    submit();
    submit();
    const pending = requests.expectOne({ method: 'POST', url: groupUrl });
    expect(pending.request.body).toEqual({ name: 'Equipo', memberUsernames: ['ana', 'andres'] });
    await render();
    expect(createButton().disabled).toBe(true);
    expect(createButton().textContent).toContain('Creando');
    pending.flush({ message: 'Usuarios no encontrados: andres' }, {
      status: 404,
      statusText: 'Not Found',
    });
    await render();
    expect(created).not.toHaveBeenCalled();
    expect(panel.querySelector('[role="alert"]')?.textContent).toBe('Usuarios no encontrados: andres');
    expect(name.value).toBe('  Equipo  ');
    expect(invitees()).toEqual(['@ana', '@andres']);
    expect(createButton().disabled).toBe(false);

    submit();
    const retry = requests.expectOne({ method: 'POST', url: groupUrl });
    expect(retry.request.body).toEqual(pending.request.body);
    retry.flush({ groupId: 'group-1', name: 'Equipo', avatarUrl: null, members: [] }, {
      status: 201,
      statusText: 'Created',
    });
    expect(created).toHaveBeenCalledExactlyOnceWith('group-1');
  });
});
