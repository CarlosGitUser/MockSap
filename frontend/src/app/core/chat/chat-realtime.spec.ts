import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth';
import { ChatRealtimeService } from './chat-realtime';

class TestWebSocket {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static readonly connections: TestWebSocket[] = [];

  readyState = 0;
  readonly frames: string[] = [];
  onopen?: () => void;
  onclose?: (event: CloseEvent) => void;
  onmessage?: (event: MessageEvent<string>) => void;

  constructor(readonly url: string) {
    TestWebSocket.connections.push(this);
  }

  open(): void {
    this.readyState = TestWebSocket.OPEN;
    this.onopen?.();
  }

  acceptStomp(): void {
    this.receive('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
  }

  send(frame: string): void {
    this.frames.push(frame);
  }

  receive(frame: string): void {
    this.onmessage?.(new MessageEvent('message', { data: frame }));
  }

  deliverMessage(body: string, destination = '/user/queue/messages'): void {
    const subscribe = this.frames.find((frame) => frame.startsWith('SUBSCRIBE\n') && frame.includes(destination));
    const subscriptionId = subscribe?.match(/^id:(.+)$/mu)?.[1];
    this.receive(`MESSAGE\nsubscription:${subscriptionId}\ndestination:${destination}\n\n${body}\0`);
  }

  close(): void {
    this.readyState = TestWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }
}

const message = {
  id: 'message-1',
  conversationId: 'chat-1',
  senderId: 'user-2',
  content: 'Hola',
  createdAt: '2026-12-01T17:00:00Z',
};

describe('ChatRealtimeService', () => {
  const currentUserId = signal<string | null>(null);
  const getValidAccessToken = vi.fn<() => Promise<string | null>>();
  let realtime: ChatRealtimeService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', TestWebSocket);
    TestWebSocket.connections.length = 0;
    currentUserId.set('user-1');
    getValidAccessToken.mockReset().mockResolvedValue('jwt-one');

    TestBed.configureTestingModule({
      providers: [
        ChatRealtimeService,
        { provide: AuthService, useValue: { currentUserId, getValidAccessToken } },
      ],
    });
    realtime = TestBed.inject(ChatRealtimeService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function openSocket() {
    await vi.advanceTimersByTimeAsync(0);
    const socket = TestWebSocket.connections.at(-1)!;
    socket.open();
    return socket;
  }

  it('authenticates once and subscribes to the private queue after CONNECTED', async () => {
    realtime.connect();
    realtime.connect();
    expect(realtime.status()).toBe('connecting');

    const socket = await openSocket();
    expect(new URL(socket.url).pathname).toBe('/api/ws');
    expect(new URL(socket.url).host).toBe(location.host);
    expect(new URL(socket.url).protocol).toBe(location.protocol === 'https:' ? 'wss:' : 'ws:');
    expect(TestWebSocket.connections).toHaveLength(1);
    expect(getValidAccessToken).toHaveBeenCalledTimes(1);
    expect(socket.frames).toEqual([expect.stringContaining('Authorization:Bearer jwt-one\n')]);

    socket.acceptStomp();

    expect(socket.frames.filter((frame) => frame.startsWith('SUBSCRIBE\n'))).toEqual([
      expect.stringContaining('destination:/user/queue/messages\n'),
      expect.stringContaining('destination:/user/queue/presence\n'),
    ]);
    expect(realtime.status()).toBe('connected');
  });

  it('reconnects after a drop with a new token and one subscription per queue', async () => {
    const received = vi.fn();
    realtime.messages$.subscribe(received);
    realtime.connect();
    const first = await openSocket();
    first.acceptStomp();
    getValidAccessToken.mockResolvedValue('jwt-two');

    first.close();

    expect(realtime.status()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(4999);
    expect(TestWebSocket.connections).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(TestWebSocket.connections).toHaveLength(2);
    const second = await openSocket();
    expect(getValidAccessToken).toHaveBeenCalledTimes(2);
    expect(second.frames).toEqual([expect.stringContaining('Authorization:Bearer jwt-two\n')]);

    second.acceptStomp();
    second.deliverMessage(JSON.stringify(message));

    expect(second.frames.filter((frame) => frame.startsWith('SUBSCRIBE\n'))).toHaveLength(2);
    expect(realtime.status()).toBe('connected');
    expect(received).toHaveBeenCalledExactlyOnceWith(message);
  });

  it('separates presence from chat messages and rejects malformed status frames', async () => {
    const changed = vi.fn();
    const message = vi.fn();
    realtime.presence$.subscribe(changed);
    realtime.messages$.subscribe(message);
    realtime.connect();
    const socket = await openSocket();
    socket.acceptStomp();
    const destination = '/user/queue/presence';
    const event = { userId: 'user-2', online: true, lastSeenAt: null };
    socket.deliverMessage('{', destination);
    socket.deliverMessage(JSON.stringify({ ...event, online: 'false' }), destination);
    socket.deliverMessage(JSON.stringify(event), destination);
    expect(changed).toHaveBeenCalledExactlyOnceWith(event);
    expect(message).not.toHaveBeenCalled();
  });

  it('delivers only attachment messages with complete file metadata', async () => {
    const received = vi.fn();
    realtime.messages$.subscribe(received);
    realtime.connect();
    const socket = await openSocket();
    socket.acceptStomp();
    const attachment = { id: 'a1', fileName: 'guía.pdf', sizeBytes: 15, contentType: 'application/pdf' };
    const payload = { ...message, type: 'ATTACHMENT', content: '', attachments: [attachment] };
    socket.deliverMessage(JSON.stringify({ ...payload, attachments: [] }));
    socket.deliverMessage(JSON.stringify({ ...payload, attachments: [{ id: 'a1' }] }));
    socket.deliverMessage(JSON.stringify(payload));
    expect(received).toHaveBeenCalledExactlyOnceWith(payload);
  });

  it('ignores malformed JSON and payloads outside the message contract', async () => {
    const received = vi.fn();
    realtime.messages$.subscribe(received);
    realtime.connect();
    const socket = await openSocket();
    socket.acceptStomp();

    socket.deliverMessage('{');
    socket.deliverMessage(JSON.stringify({ ...message, id: '' }));
    socket.deliverMessage(JSON.stringify({ ...message, createdAt: 'unknown' }));
    socket.deliverMessage(JSON.stringify(message));

    expect(received).toHaveBeenCalledExactlyOnceWith(message);
  });

  it('stays disconnected if the attempt has no access token', async () => {
    getValidAccessToken.mockResolvedValue(null);
    realtime.connect();

    await vi.advanceTimersByTimeAsync(5000);

    expect(realtime.status()).toBe('disconnected');
    expect(TestWebSocket.connections).toHaveLength(0);
  });

  it('handles a refresh failure before opening the socket', async () => {
    getValidAccessToken.mockRejectedValue(new Error('Refresh denied'));
    realtime.connect();

    await vi.advanceTimersByTimeAsync(5000);

    expect(realtime.status()).toBe('error');
    expect(TestWebSocket.connections).toHaveLength(0);
    expect(getValidAccessToken).toHaveBeenCalledTimes(1);
  });

  it('stops reconnecting after Spring rejects the STOMP session', async () => {
    realtime.connect();
    const socket = await openSocket();

    socket.receive('ERROR\nmessage:Authorization failed\n\n\0');
    await vi.advanceTimersByTimeAsync(5000);

    expect(realtime.status()).toBe('error');
    expect(socket.readyState).toBe(TestWebSocket.CLOSED);
    expect(TestWebSocket.connections).toHaveLength(1);
  });

  it('closes the connection when the signed-in account changes', async () => {
    realtime.connect();
    const socket = await openSocket();
    socket.acceptStomp();

    currentUserId.set('user-2');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(5000);

    expect(realtime.status()).toBe('disconnected');
    expect(socket.readyState).toBe(TestWebSocket.CLOSED);
    expect(TestWebSocket.connections).toHaveLength(1);
  });

  it('does not open a late connection if the service was destroyed during refresh', async () => {
    let resolveToken!: (token: string) => void;
    getValidAccessToken.mockReturnValue(new Promise<string>((resolve) => { resolveToken = resolve; }));
    const complete = vi.fn();
    realtime.messages$.subscribe({ complete });
    realtime.connect();
    expect(getValidAccessToken).toHaveBeenCalledTimes(1);

    TestBed.resetTestingModule();
    resolveToken('late-token');
    await vi.advanceTimersByTimeAsync(5000);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(TestWebSocket.connections).toHaveLength(0);
  });
});
