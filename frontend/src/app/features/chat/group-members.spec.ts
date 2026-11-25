import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth/auth';
import type { GroupDetails } from '../../core/chat/chat-api';
import { GroupMembers } from './group-members';

const detailsUrl = '/api/conversations/group-1';
const joinedAt = '2026-11-20T20:00:00Z';
const group: GroupDetails = {
  groupName: 'Equipo',
  avatarUrl: null,
  members: [
    { userId: 'USER-1', username: 'ana', displayName: 'Ana Flores', avatarUrl: null, role: 'ADMIN', joinedAt },
    { userId: 'user-2', username: 'carlos', displayName: null, avatarUrl: null, role: 'MEMBER', joinedAt },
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

  afterEach(() => requests.verify());

  function memberRows() {
    return [...panel.querySelectorAll('ul[aria-label="Integrantes del grupo"] li')];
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
});
