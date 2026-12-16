import type { Conversation, Message } from '../../core/chat/chat-api';

function subMillisecondDigits(createdAt: string): number {
  const fraction = /\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/u.exec(createdAt)?.[1] ?? '';
  return Number(fraction.slice(3, 9).padEnd(6, '0'));
}

export type Cursor = Pick<Message, 'createdAt' | 'id'>;

export function compareMessages(left: Cursor, right: Cursor): number {
  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);
  if (Number.isNaN(leftTime)) return Number.isNaN(rightTime) ? 0 : 1;
  if (Number.isNaN(rightTime)) return -1;

  // Match the history cursor, which sorts by timestamp precision and then message ID.
  return leftTime - rightTime
    || subMillisecondDigits(left.createdAt) - subMillisecondDigits(right.createdAt)
    || left.id.localeCompare(right.id);
}

export function byActivity(a: Conversation, b: Conversation) {
  const left = a.lastMessage ?? a;
  const right = b.lastMessage ?? b;
  return compareMessages({ createdAt: right.createdAt, id: b.id }, { createdAt: left.createdAt, id: a.id });
}
