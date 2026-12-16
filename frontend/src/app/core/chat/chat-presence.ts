import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ChatApi, type Presence } from './chat-api';
import { ChatRealtimeService } from './chat-realtime';

@Injectable()
export class ChatPresence {
  private readonly api = inject(ChatApi);
  private readonly realtime = inject(ChatRealtimeService);
  private readonly peers = signal<ReadonlyMap<string, Presence>>(new Map());
  private request?: Subscription;
  private pending?: Map<string, Presence>;

  readonly statuses = this.peers.asReadonly();

  constructor() {
    this.realtime.presence$.pipe(takeUntilDestroyed()).subscribe(change => {
      if (this.realtime.status() !== 'connected') return;
      this.pending?.set(change.userId, change);
      this.peers.update(current => new Map(current).set(change.userId, change));
    });

    effect(onCleanup => {
      if (this.realtime.status() === 'connected') untracked(() => this.refresh());
      else this.peers.set(new Map());
      onCleanup(() => {
        this.request?.unsubscribe();
        this.pending = undefined;
      });
    });
  }

  refresh() {
    if (this.realtime.status() !== 'connected') return;
    this.request?.unsubscribe();
    // A STOMP event received while HTTP is in flight is newer than the snapshot.
    const changes = new Map<string, Presence>();
    this.pending = changes;
    this.request = this.api.listPresence().subscribe({
      next: list => {
        const snapshot = new Map(list.map(peer => [peer.userId, peer]));
        changes.forEach((peer, id) => snapshot.set(id, peer));
        this.peers.set(snapshot);
        this.pending = undefined;
      },
      error: () => {
        this.pending = undefined;
      },
    });
  }

  statusLabel(id: string | undefined): string {
    const peer = id && this.peers().get(id);
    if (!peer) return 'Chat directo';
    if (peer.online) return 'En línea';
    if (!peer.lastSeenAt) return 'Desconectado';
    const time = new Date(peer.lastSeenAt);
    return 'Última conexión: ' + time.toLocaleString('es-MX', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  }
}
