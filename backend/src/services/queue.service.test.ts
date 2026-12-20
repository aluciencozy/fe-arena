import assert from "node:assert/strict";
import test from "node:test";
import { clearQueueForTests, dequeue, enqueue, queuePosition, suspend, waitingEntry } from "./queue.service.js";

test("public queue matches connected FIFO entries and preserves the paired warmup IDs", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 20 });
  clearQueueForTests();
  const first = enqueue({ socketId: "socket-a", username: "Ada", queuedAt: 10 });
  assert.equal(first.status, "waiting");
  if (first.status === "waiting") assert.equal(first.expiresAt, 300010);
  const waiting = waitingEntry("socket-a");
  assert.ok(waiting);
  waiting.warmupId = "q-beta-m-1";
  const second = enqueue({ socketId: "socket-b", username: "Grace", queuedAt: 20 });
  assert.equal(second.status, "matched");
  if (second.status === "matched") {
    assert.equal(second.opponent.username, "Ada");
    assert.equal(second.opponent.warmupId, "q-beta-m-1");
  }
  assert.equal(waitingEntry("socket-a"), undefined);
  clearQueueForTests();
});

test("queue leave is idempotent", () => {
  clearQueueForTests();
  enqueue({ socketId: "socket-a", username: "Ada", queuedAt: Date.now() });
  assert.equal(dequeue("socket-a"), true);
  assert.equal(dequeue("socket-a"), false);
  clearQueueForTests();
});

test("public queue rejects duplicate names case-insensitively without disturbing the waiting guest", () => {
  clearQueueForTests();
  const first = enqueue({ socketId: "socket-a", username: "Ada", queuedAt: Date.now() });
  assert.equal(first.status, "waiting");
  const duplicate = enqueue({ socketId: "socket-b", username: " ada ", queuedAt: Date.now() });
  assert.equal(duplicate.status, "name-taken");
  assert.equal(queuePosition("socket-a"), 1);
  assert.equal(queuePosition("socket-b"), 0);
  clearQueueForTests();
});

test("offline waits release the name without invalidating the original queue token", (t) => {
  clearQueueForTests();
  t.after(clearQueueForTests);
  const when = Date.now();
  const original = enqueue({ socketId: "socket-a", username: "Ada", queuedAt: when });
  assert.equal(original.status, "waiting");
  if (original.status !== "waiting") return;
  assert.ok(suspend("socket-a"));
  const replacement = enqueue({ socketId: "socket-b", username: " ada ", queuedAt: when });
  assert.equal(replacement.status, "waiting");
  const retry = { socketId: "socket-a-new", username: "Ada", queuedAt: when, queueToken: original.queueToken };
  assert.equal(enqueue(retry).status, "name-taken");
  assert.ok(dequeue("socket-b"));
  assert.deepEqual(enqueue(retry), original);
});

test("queue entries expire after five minutes", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 });
  clearQueueForTests();
  let expired = false;
  enqueue({ socketId: "socket-a", username: "Ada", queuedAt: 0 }, () => {
    expired = true;
  });
  t.mock.timers.tick(299_999);
  assert.equal(expired, false);
  assert.equal(queuePosition("socket-a"), 1);
  t.mock.timers.tick(1);
  assert.equal(expired, true);
  assert.equal(queuePosition("socket-a"), 0);
  clearQueueForTests();
});

test("queue reattachment immediately pairs with a waiting opponent", () => {
  clearQueueForTests();
  const queuedAt = Date.now();
  const first = enqueue({ socketId: "socket-a", username: "Ada", queuedAt });
  assert.equal(first.status, "waiting");
  if (first.status !== "waiting") return;
  assert.equal(suspend("socket-a"), true);
  const second = enqueue({ socketId: "socket-b", username: "Grace", queuedAt: queuedAt + 1 });
  assert.equal(second.status, "waiting");
  assert.equal(queuePosition("socket-b"), 2);
  const reattached = enqueue({
    socketId: "socket-a-new",
    username: "Ada",
    queuedAt: Date.now(),
    queueToken: first.queueToken,
  });
  assert.equal(reattached.status, "matched");
  if (reattached.status !== "matched") return;
  assert.equal(reattached.entry.queuedAt, queuedAt);
  assert.equal(reattached.opponent.username, "Grace");
  assert.equal(queuePosition("socket-a-new"), 0);
  assert.equal(queuePosition("socket-b"), 0);
  clearQueueForTests();
});

test("expired queue tokens cannot start a new wait", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 });
  clearQueueForTests();
  const first = enqueue({ socketId: "socket-a", username: "Ada", queuedAt: 0 });
  assert.equal(first.status, "waiting");
  if (first.status !== "waiting") return;
  t.mock.timers.tick(300_000);
  const retry = enqueue({
    socketId: "socket-a-new",
    username: "Ada",
    queuedAt: Date.now(),
    queueToken: first.queueToken,
  });
  assert.equal(retry.status, "expired");
  clearQueueForTests();
});
