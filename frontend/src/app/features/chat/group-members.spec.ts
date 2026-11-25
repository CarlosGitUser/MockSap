import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth/auth';
import type { GroupDetails } from '../../core/chat/chat-api';
import { GroupMembers } from './group-members';

const detailsUrl = '/api/conversations/group-1';
const addUrl = detailsUrl + '/members';
const removeUrl = addUrl + '/user-2';
const joinedAt = '2026-11-20T20:00:00Z';
const group: GroupDetails = {
  groupName: 'Equipo',
  avatarUrl: null,
  members: [
    { userId: 'USER-1', username: 'ana', displayName: 'Ana Flores', avatarUrl: null, role: 'ADMIN', joinedAt },
    { userId: 'user-2', username: 'carlos', displayName: null, avatarUrl: null, role: 'MEMBER', joinedAt },
  ],
};
const invitee = { id: 'user-3', username: 'carlota', displayName: 'Carlota' };
const groupWithInvitee: GroupDetails = {
  ...group,
  members: [
    ...group.members,
    { userId: invitee.id, username: invitee.username, displayName: invitee.displayName,
      avatarUrl: null, role: 'MEMBER', joinedAt },
  ],
};

describe('GroupMembers', () => {
  let fixture: ComponentFixture<GroupMembers>;
  let requests: HttpTestingController;
  let panel: HTMLElement;
  const currentUserId = signal<string | null>(null);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUserId } },
      ],
    });
    currentUserId.set(null);
    requests = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GroupMembers);
    fixture.componentRef.setInput('conversationId', 'group-1');
    fixture.detectChanges();
    panel = fixture.nativeElement;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    requests.verify();
  });

  function memberRows() {
    return [...panel.querySelectorAll('ul[aria-label="Integrantes del grupo"] li')];
  }

  function flushDetails(details = group) {
    requests.expectOne({ method: 'GET', url: detailsUrl }).flush(details);
    fixture.detectChanges();
  }

  function addButtons() {
    return [...panel.querySelectorAll<HTMLButtonElement>('ul[aria-label="Usuarios disponibles"] button')];
  }

  function removeButton(username: string) {
    return panel.querySelector<HTMLButtonElement>(`button[aria-label="Expulsar a @${username}"]`);
  }

  async function searchForInvitee() {
    await fixture.whenStable();
    const input = panel.querySelector<HTMLInputElement>('#member-prefix')!;
    input.value = '  car ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    input.form!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const lookup = requests.expectOne({ method: 'GET', url: '/api/users?search=car' });
    lookup.flush([
      { id: 'user-1', username: 'ana', displayName: 'Ana Flores' },
      { id: 'user-2', username: 'carlos', displayName: null },
      invitee,
    ]);
    fixture.detectChanges();
  }

  it.each([
    { userId: 'user-1', role: 'Administrador', ownRow: 0 },
    { userId: 'user-2', role: 'Miembro', ownRow: 1 },
  ])('matches the signed-in user $userId to the $role role from the API', ({ userId, role, ownRow }) => {
    currentUserId.set(userId);
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('Cargando integrantes…');
    expect(memberRows()).toHaveLength(0);

    requests.expectOne({ method: 'GET', url: detailsUrl }).flush(group);
    fixture.detectChanges();
    expect(panel.querySelector('[role="status"]')).toBeNull();
    expect(panel.querySelector('strong')?.textContent).toBe(role);
    const rows = memberRows();
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Ana Flores');
    expect(rows[0].textContent).toContain('@ana');
    expect(rows[0].lastElementChild?.textContent?.trim()).toBe('Administrador');
    expect(rows[1].textContent).toContain('@carlos');
    expect(rows[1].lastElementChild?.textContent?.trim()).toBe('Miembro');
    expect(rows[ownRow].textContent).toContain('(Tú)');
    expect(rows[1 - ownRow].textContent).not.toContain('(Tú)');
  });

  it('leaves the current role unassigned if the user ID is absent from the member list', () => {
    currentUserId.set('other-user');
    requests.expectOne({ method: 'GET', url: detailsUrl }).flush(group);
    fixture.detectChanges();
    expect(memberRows()).toHaveLength(2);
    expect(panel.querySelector('strong')).toBeNull();
    expect(panel.textContent).not.toContain('(Tú)');
  });

  it('shows a load error and fetches members again when retried', () => {
    currentUserId.set('user-1');
    requests.expectOne({ method: 'GET', url: detailsUrl })
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')?.textContent).toBe('No se pudieron cargar los integrantes.');
    expect(memberRows()).toHaveLength(0);
    expect(panel.querySelector('strong')).toBeNull();

    panel.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')).toBeNull();
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('Cargando integrantes…');
    requests.expectOne({ method: 'GET', url: detailsUrl }).flush(group);
    fixture.detectChanges();
    expect(memberRows()).toHaveLength(2);
    expect(panel.querySelector('strong')?.textContent).toBe('Administrador');
  });

  it('omits the invite form for a regular member', () => {
    currentUserId.set('user-2');
    flushDetails();
    expect(panel.querySelector('strong')?.textContent).toBe('Miembro');
    expect(panel.querySelector('form[aria-label="Agregar integrante"]')).toBeNull();
    requests.expectNone((request) => request.url === '/api/users' || request.url === addUrl);
  });

  it('filters current members and reloads the authoritative role after one add request', async () => {
    currentUserId.set('user-1');
    flushDetails();
    await searchForInvitee();
    const [button] = addButtons();
    expect(addButtons()).toHaveLength(1);
    expect(button.textContent).toContain('@carlota');

    button.click();
    button.click();
    const addition = requests.expectOne({ method: 'POST', url: addUrl });
    expect(addition.request.body).toEqual({ username: 'carlota' });
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Agregando');
    requests.expectNone({ method: 'GET', url: detailsUrl });

    addition.flush(invitee);
    flushDetails(groupWithInvitee);
    expect(memberRows()).toHaveLength(3);
    expect(memberRows()[2].textContent).toContain('@carlota');
    expect(memberRows()[2].lastElementChild?.textContent?.trim()).toBe('Miembro');
    expect(addButtons()).toHaveLength(0);
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('Se agregó a @carlota.');
  });

  it('shows HTTP 409 and refreshes without duplicating a member added by another admin', async () => {
    currentUserId.set('user-1');
    flushDetails();
    await searchForInvitee();
    addButtons()[0].click();
    requests.expectOne({ method: 'POST', url: addUrl }).flush(
      { status: 409, message: 'El usuario ya es miembro de este grupo.' },
      { status: 409, statusText: 'Conflict' },
    );
    flushDetails(groupWithInvitee);
    expect(panel.querySelector('[role="alert"]')?.textContent).toBe('El usuario ya es miembro de este grupo.');
    expect(memberRows().filter((row) => row.textContent?.includes('@carlota'))).toHaveLength(1);
    expect(memberRows()).toHaveLength(3);
    expect(addButtons()).toHaveLength(0);
    expect(panel.textContent).not.toContain('Se agregó a @carlota');
    requests.expectNone({ method: 'POST', url: addUrl });
  });

  it('hides the form if the server denies the add and the refreshed role is MEMBER', async () => {
    currentUserId.set('user-1');
    flushDetails();
    await searchForInvitee();
    addButtons()[0].click();
    requests.expectOne({ method: 'POST', url: addUrl }).flush(
      { status: 403, message: 'Solo un administrador puede realizar esta operación.' },
      { status: 403, statusText: 'Forbidden' },
    );
    flushDetails({ ...group, members: [
      { ...group.members[0], role: 'MEMBER' },
      { ...group.members[1], role: 'ADMIN' },
    ] });

    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('Solo un administrador');
    expect(panel.querySelector('strong')?.textContent).toBe('Miembro');
    expect(panel.querySelector('form[aria-label="Agregar integrante"]')).toBeNull();
    expect(memberRows()).toHaveLength(2);
  });

  it('retries only the list request if it fails after a confirmed add', async () => {
    currentUserId.set('user-1');
    flushDetails();
    await searchForInvitee();
    addButtons()[0].click();
    requests.expectOne({ method: 'POST', url: addUrl }).flush(invitee);
    requests.expectOne({ method: 'GET', url: detailsUrl })
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')?.textContent)
      .toBe('Se agregó a @carlota, pero no se pudo actualizar la lista.');
    expect(panel.querySelector('form[aria-label="Agregar integrante"]')).toBeNull();

    panel.querySelector<HTMLButtonElement>('button')!.click();
    requests.expectNone({ method: 'POST', url: addUrl });
    flushDetails(groupWithInvitee);
    expect(panel.querySelector('[role="alert"]')).toBeNull();
    expect(memberRows().filter((row) => row.textContent?.includes('@carlota'))).toHaveLength(1);
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('Se agregó a @carlota.');
    requests.expectNone({ method: 'POST', url: addUrl });
  });

  it('offers expulsion only to an admin and only on other members', () => {
    currentUserId.set('user-1');
    flushDetails();
    expect(removeButton('ana')).toBeNull();
    expect(removeButton('carlos')).not.toBeNull();

    currentUserId.set('user-2');
    fixture.detectChanges();
    expect(removeButton('ana')).toBeNull();
    expect(removeButton('carlos')).toBeNull();
    requests.expectNone({ method: 'DELETE', url: removeUrl });
  });

  it('names the target and keeps all members when the admin cancels', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    currentUserId.set('user-1');
    flushDetails();
    removeButton('carlos')!.click();
    fixture.detectChanges();

    expect(confirm).toHaveBeenCalledExactlyOnceWith('¿Expulsar a @carlos del grupo?');
    requests.expectNone({ method: 'DELETE', url: removeUrl });
    requests.expectNone({ method: 'GET', url: detailsUrl });
    expect(memberRows()).toHaveLength(2);
    expect(memberRows()[1].textContent).toContain('@carlos');
  });

  it('reloads the member list after a single confirmed HTTP 204 expulsion', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    currentUserId.set('user-1');
    flushDetails();
    const button = removeButton('carlos')!;
    button.click();
    button.click();
    const removal = requests.expectOne({ method: 'DELETE', url: removeUrl });
    fixture.detectChanges();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Expulsando');
    expect(memberRows()).toHaveLength(2);
    requests.expectNone({ method: 'GET', url: detailsUrl });

    removal.flush(null, { status: 204, statusText: 'No Content' });
    flushDetails({ ...group, members: [group.members[0]] });
    expect(memberRows()).toHaveLength(1);
    expect(memberRows()[0].textContent).toContain('@ana');
    expect(removeButton('carlos')).toBeNull();
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('Se expulsó a @carlos.');
  });

  it('keeps the target row if the server denies the expulsion, then refreshes permissions', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    currentUserId.set('user-1');
    flushDetails();
    removeButton('carlos')!.click();
    requests.expectOne({ method: 'DELETE', url: removeUrl }).flush(
      { status: 403, message: 'Solo un administrador puede realizar esta operación.' },
      { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('Solo un administrador');
    expect(memberRows()[1].textContent).toContain('@carlos');
    expect(removeButton('carlos')).toBeNull();

    flushDetails({ ...group, members: [
      { ...group.members[0], role: 'MEMBER' },
      { ...group.members[1], role: 'ADMIN' },
    ] });
    expect(memberRows()).toHaveLength(2);
    expect(memberRows()[1].textContent).toContain('@carlos');
    expect(panel.querySelector('strong')?.textContent).toBe('Miembro');
    expect(removeButton('carlos')).toBeNull();
    expect(panel.textContent).not.toContain('Se expulsó');
  });

  it('retries only the list if reloading fails after a confirmed expulsion', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    currentUserId.set('user-1');
    flushDetails();
    removeButton('carlos')!.click();
    requests.expectOne({ method: 'DELETE', url: removeUrl })
      .flush(null, { status: 204, statusText: 'No Content' });
    requests.expectOne({ method: 'GET', url: detailsUrl })
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(panel.querySelector('[role="alert"]')?.textContent)
      .toBe('Se expulsó a @carlos, pero no se pudo actualizar la lista.');

    panel.querySelector<HTMLButtonElement>('button')!.click();
    requests.expectNone({ method: 'DELETE', url: removeUrl });
    flushDetails({ ...group, members: [group.members[0]] });
    expect(memberRows()).toHaveLength(1);
    expect(panel.querySelector('[role="alert"]')).toBeNull();
    requests.expectNone({ method: 'DELETE', url: removeUrl });
  });
});
