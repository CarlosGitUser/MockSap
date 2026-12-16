import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import type { Presence } from './chat-api';
import { ChatPresence } from './chat-presence';
import { ChatRealtimeService, type ChatConnectionStatus } from './chat-realtime';

describe('ChatPresence', () => {
  const status = signal<ChatConnectionStatus>('disconnected');
  const changes = new Subject<Presence>();
  const online = { userId: 'ana', online: true, lastSeenAt: null };
  const offline = { ...online, online: false, lastSeenAt: '2026-01-02T12:00:00Z' };
  let http: HttpTestingController;
  let presence: ChatPresence;

  beforeEach(() => {
    status.set('connected');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), ChatPresence,
        { provide: ChatRealtimeService, useValue: { status, presence$: changes } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    presence = TestBed.inject(ChatPresence);
    TestBed.tick();
  });

  afterEach(() => http.verify());

  it('keeps events that arrive before the initial response and resets on reconnect', () => {
    const snapshot = http.expectOne('/api/presence');
    changes.next(online);
    snapshot.flush([offline]);
    expect(presence.statusLabel('ana')).toBe('En línea');
    status.set('reconnecting');
    TestBed.tick();
    expect(presence.statuses().size).toBe(0);
    expect(presence.statusLabel('ana')).toBe('Chat directo');
    status.set('connected');
    TestBed.tick();
    http.expectOne('/api/presence').flush([offline]);
    expect(presence.statusLabel('ana')).toContain('Última conexión');
  });

  it('discards former peers and cancels pending snapshots when leaving the chat', () => {
    http.expectOne('/api/presence').flush([online]);
    presence.refresh();
    http.expectOne('/api/presence').flush([]);
    expect(presence.statuses().has('ana')).toBe(false);
    presence.refresh();
    const pending = http.expectOne('/api/presence');
    status.set('disconnected');
    TestBed.tick();
    expect(pending.cancelled).toBe(true);
  });
});
