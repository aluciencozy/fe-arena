import { randomUUID } from "node:crypto";
import { PAUSE_SECONDS, PUBLIC_QUEUE_MAX_WAIT_SECONDS } from "../../../shared/domain.js";

export type QueueEntry = {
  socketId: string;
  username: string;
  queuedAt: number;
  queueToken?: string;
  warmupId?: string;
};
export type StoredQueueEntry = QueueEntry & { queueToken: string; connected: boolean; expiresAt: number };
const entries: StoredQueueEntry[] = [];
export const waitingEntry = (socketId: string) =>
  entries.find((entry) =>
    entry.socketId === socketId && entry.connected && entry.expiresAt > Date.now());
const queueTimers = new Map<string, ReturnType<typeof setTimeout>>();
const expiryHandlers = new Map<string, () => void>();
export const QUEUE_NAME_TAKEN_MESSAGE =
  "That guest name is already waiting in the public queue. Choose a different name.";

const clearTimer = (queueToken: string) => {
  const timer = queueTimers.get(queueToken);
  if (timer) clearTimeout(timer);
  queueTimers.delete(queueToken);
  expiryHandlers.delete(queueToken);
};

const expire = (queueToken: string) => {
  const index = entries.findIndex((entry) => entry.queueToken === queueToken);
  if (index < 0) return false;
  const [entry] = entries.splice(index, 1);
  const onExpire = expiryHandlers.get(queueToken);
  clearTimer(queueToken);
  if (entry?.connected) onExpire?.();
  return true;
};

const scheduleExpiry = (entry: StoredQueueEntry, onExpire?: () => void) => {
  if (onExpire) expiryHandlers.set(entry.queueToken, onExpire);
  const timer = setTimeout(() => expire(entry.queueToken), Math.max(0, entry.expiresAt - Date.now()));
  timer.unref?.();
  queueTimers.set(entry.queueToken, timer);
};

// A cancelled pairing preserves the warmup and queue token while waiting for an explicit requeue.
export const retainQueueEntry = (entry: StoredQueueEntry, socketId = entry.socketId) => {
  entry.socketId = socketId;
  entry.connected = false;
  entry.expiresAt = Math.max(entry.expiresAt, Date.now() + PAUSE_SECONDS * 1000);
  entries.push(entry);
  entries.sort((a, b) => a.queuedAt - b.queuedAt);
  scheduleExpiry(entry);
};

export const enqueue = (entry: QueueEntry, onExpire?: () => void) => {
  const now = Date.now();
  for (const candidate of [...entries]) {
    if (candidate.expiresAt <= now) expire(candidate.queueToken);
  }
  const username = entry.username.trim();
  const normalizeName = (name: string) => name.toLocaleLowerCase("en-US");
  const existing = entries.find((candidate) => entry.queueToken
    ? candidate.queueToken === entry.queueToken
    : candidate.socketId === entry.socketId && (candidate.connected || normalizeName(candidate.username) === normalizeName(username)));
  if (entry.queueToken && !existing) return { status: "expired" as const };
  const normalizedUsername = normalizeName(existing?.username ?? username);
  if (entries.some((candidate) => candidate !== existing && candidate.connected && normalizeName(candidate.username) === normalizedUsername))
    return { status: "name-taken" as const };
  let queued: StoredQueueEntry;
  if (existing) {
    if (existing.socketId !== entry.socketId) dequeue(entry.socketId);
    existing.socketId = entry.socketId;
    existing.connected = true;
    if (onExpire) expiryHandlers.set(existing.queueToken, onExpire);
    queued = existing;
  } else {
    dequeue(entry.socketId);
    queued = {
      ...entry,
      username,
      queueToken: randomUUID(),
      connected: true,
      expiresAt: entry.queuedAt + PUBLIC_QUEUE_MAX_WAIT_SECONDS * 1000,
    };
    entries.push(queued);
    scheduleExpiry(queued, onExpire);
  }
  const opponent = entries.find((candidate) => candidate !== queued && candidate.connected);
  if (opponent) {
    dequeue(opponent.socketId);
    dequeue(queued.socketId);
    return { status: "matched" as const, opponent, entry: queued };
  }
  return {
    status: "waiting" as const,
    expiresAt: queued.expiresAt,
    queueToken: queued.queueToken,
  };
};

export const dequeue = (socketId: string) => {
  const index = entries.findIndex((entry) => entry.socketId === socketId);
  if (index < 0) return false;
  const [entry] = entries.splice(index, 1);
  if (entry) clearTimer(entry.queueToken);
  return true;
};
export const suspend = (socketId: string) => {
  const entry = entries.find((candidate) => candidate.socketId === socketId);
  if (!entry) return false;
  entry.connected = false;
  return true;
};
export const queuePosition = (socketId: string) => entries.findIndex((entry) => entry.socketId === socketId) + 1;
export const clearQueueForTests = () => {
  for (const timer of queueTimers.values()) clearTimeout(timer);
  entries.length = 0;
  queueTimers.clear();
  expiryHandlers.clear();
};
