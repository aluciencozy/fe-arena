import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { startServer, type ServerRuntime } from "./server.js";
import type { RuntimeConfig } from "./config.js";
import { clearSoloForTests, soloSessionCountForTests } from "./services/solo.service.js";
import { clearQueueForTests, waitingEntry } from "./services/queue.service.js";
import { clearMatchesForTests } from "./services/match.service.js";
import { clearRoomsForTests } from "./services/room.service.js";
import { duelTestRepository } from "./services/duel-test-fixture.js";
import { inMemoryQuestionRepository, setQuestionRepository } from "./services/question-bank.service.js";
import { ServerEventSchemas } from "../../shared/domain.js";

const runtimeConfig = (isProduction: boolean): RuntimeConfig => ({
  nodeEnv: isProduction ? "production" : "test",
  isProduction,
  port: 0,
  frontendOrigins: [isProduction ? "https://arena.example" : "http://localhost:5173"],
  trustProxy: false,
  supabase: { configured: false, authConfigured: false },
});

const start = async (isProduction: boolean) => {
  const runtime = await startServer(runtimeConfig(isProduction));
  const address = runtime.httpServer.address();
  if (!address || typeof address === "string") throw new Error("test server did not start");
  return { runtime, base: `http://127.0.0.1:${address.port}` };
};

const socketUrl = (base: string, sid?: string) => {
  const url = new URL("/socket.io/", base);
  url.searchParams.set("EIO", "4");
  url.searchParams.set("transport", "polling");
  url.searchParams.set("t", `${Date.now()}-${Math.random()}`);
  if (sid) url.searchParams.set("sid", sid);
  return url;
};

const openPolling = async (base: string, origin: string) => {
  const response = await fetch(socketUrl(base), { headers: { Origin: origin } });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal(body[0], "0");
  const handshake = JSON.parse(body.slice(1)) as { sid?: unknown };
  assert.equal(typeof handshake.sid, "string");
  return { sid: handshake.sid as string, origin };
};

const postPacket = async (base: string, session: { sid: string; origin: string }, packet: string) => {
  const response = await fetch(socketUrl(base, session.sid), {
    method: "POST",
    headers: { Origin: session.origin, "Content-Type": "text/plain; charset=UTF-8" },
    body: packet,
  });
  assert.equal(response.status, 200);
  await response.arrayBuffer();
};

const pollPacket = async (base: string, session: { sid: string; origin: string }) => {
  const response = await fetch(socketUrl(base, session.sid), {
    headers: { Origin: session.origin },
    signal: AbortSignal.timeout(2_000),
  });
  assert.equal(response.status, 200);
  return response.text();
};

const connectNamespace = async (base: string, session: { sid: string; origin: string }) => {
  await postPacket(base, session, `40${JSON.stringify({ accessToken: null })}`);
  assert.match(await pollPacket(base, session), /40/);
};

const closeRuntime = async (runtime: ServerRuntime) => {
  await runtime.close();
  assert.equal(runtime.httpServer.listening, false);
};

type PollingSession = Awaited<ReturnType<typeof openPolling>>;
const send = (base: string, session: PollingSession, event: string, payload?: unknown) =>
  postPacket(base, session, `42${JSON.stringify(payload === undefined ? [event] : [event, payload])}`);
const receive = async <Event extends keyof typeof ServerEventSchemas>(
  base: string, session: PollingSession, event: Event,
): Promise<ReturnType<(typeof ServerEventSchemas)[Event]["parse"]>> => {
  const events = (await pollPacket(base, session)).split("\x1e")
    .filter((packet) => packet.startsWith("42"))
    .map((packet) => JSON.parse(packet.slice(2)) as [string, unknown]);
  const match = events.findLast(([name]) => name === event);
  assert.ok(match, `Expected ${event}; received ${events.map(([name]) => name).join(", ")}`);
  return ServerEventSchemas[event].parse(match[1]) as ReturnType<(typeof ServerEventSchemas)[Event]["parse"]>;
};

test("public queue admits ordinary clients and releases the opponent after a failed ready check", async (t) => {
  const { runtime, base } = await start(false);
  setQuestionRepository(duelTestRepository);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  try {
    const first = await openPolling(base, "http://localhost:5173");
    const second = await openPolling(base, "http://localhost:5173");
    const third = await openPolling(base, "http://localhost:5173");
    for (const session of [first, second, third]) await connectNamespace(base, session);
    await send(base, first, "queue:join", { username: "Ada", supportsCoding: false });
    assert.match(await pollPacket(base, first), /"status":"waiting"/);
    await send(base, second, "queue:join", { username: "Grace", supportsCoding: true });
    const paired = await receive(base, first, "queue:matched");
    assert.deepEqual(await receive(base, second, "queue:matched"), paired);
    await send(base, first, "match:ready");
    assert.equal(ServerEventSchemas["match:state"].parse(await receive(base, first, "match:state")).phase, "READY");
    await send(base, second, "room:leave");
    assert.match(await pollPacket(base, first), /room:reconnect-failed/);
    await send(base, first, "queue:join", { username: "Ada" });
    assert.match(await pollPacket(base, first), /"status":"waiting"/);
    await send(base, third, "queue:join", { username: "Lin" });
    const next = await receive(base, first, "queue:matched");
    assert.deepEqual(await receive(base, third, "queue:matched"), next);
    assert.notDeepEqual(next, paired);
    t.mock.timers.tick(30_000);
    assert.match(await pollPacket(base, first), /room:reconnect-failed/);
    assert.match(await pollPacket(base, third), /room:reconnect-failed/);
  } finally {
    await closeRuntime(runtime);
    clearQueueForTests();
    clearMatchesForTests();
    clearRoomsForTests();
    setQuestionRepository(inMemoryQuestionRepository);
  }
});

test("failed public readiness preserves the waiting token and warmup exclusion on requeue", async (t) => {
  const { runtime, base } = await start(false);
  setQuestionRepository(duelTestRepository);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  try {
    const host = await openPolling(base, "http://localhost:5173");
    const guest = await openPolling(base, "http://localhost:5173");
    for (const session of [host, guest]) await connectNamespace(base, session);
    await send(base, host, "queue:join", { username: "Ada" });
    const waiting = await receive(base, host, "queue:state");
    assert.equal(waiting.status, "waiting");
    const hostId = [...runtime.io.sockets.sockets.keys()].find((id) => waitingEntry(id)?.queueToken === waiting.queueToken);
    assert.ok(hostId);
    waitingEntry(hostId)!.warmupId = "q-beta-m-1";
    await send(base, guest, "queue:join", { username: "Grace" });
    const firstPair = await receive(base, host, "queue:seat");
    await receive(base, guest, "queue:seat");
    await send(base, guest, "queue:leave");
    await receive(base, host, "room:reconnect-failed");
    await send(base, host, "queue:join", { username: "Ada" });
    assert.deepEqual(await receive(base, host, "queue:state"), waiting);
    await postPacket(base, host, "41");
    const reconnected = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, reconnected);
    await send(base, reconnected, "queue:join", { username: "Ada", queueToken: waiting.queueToken });
    assert.deepEqual(await receive(base, reconnected, "queue:state"), waiting);
    await send(base, guest, "queue:join", { username: "Grace" });
    const pair = await receive(base, reconnected, "queue:seat");
    assert.notEqual(pair.roomId, firstPair.roomId);
    await receive(base, guest, "queue:seat");
    await send(base, reconnected, "match:ready");
    await send(base, guest, "match:ready");
    for (let round = 0; round < 5; round++) {
      t.mock.timers.tick(3000);
      const state = await receive(base, reconnected, "match:state");
      assert.equal(state.phase, "QUESTION");
      assert.ok(state.question);
      assert.notEqual(state.question.id, "q-beta-m-1");
      for (const session of [reconnected, guest])
        await send(base, session, "match:submit", { questionId: state.question.id, answer: 0 });
      for (const session of [reconnected, guest]) await send(base, session, "match:reveal-skip");
    }
  } finally {
    await closeRuntime(runtime);
    clearQueueForTests();
    clearMatchesForTests();
    clearRoomsForTests();
    setQuestionRepository(inMemoryQuestionRepository);
  }
});

test("private duel sends seat-specific drafts and keeps the first lock private", async (t) => {
  const { runtime, base } = await start(false);
  setQuestionRepository(duelTestRepository);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  try {
    const host = await openPolling(base, "http://localhost:5173");
    const guest = await openPolling(base, "http://localhost:5173");
    for (const session of [host, guest]) await connectNamespace(base, session);
    const getState = (session: PollingSession) => receive(base, session, "match:state");
    await send(base, host, "room:create-private", {
      requestId: randomUUID(), username: "Host",
      config: { topicIds: ["stacks"], roundCount: 5, questionTimerSeconds: 30 },
    });
    const seat = await receive(base, host, "room:session");
    await send(base, guest, "room:join", { roomId: seat.roomId, username: "Guest" });
    const guestSeat = await receive(base, guest, "room:session");
    await send(base, host, "match:ready");
    await send(base, guest, "match:ready");
    t.mock.timers.tick(3_000);
    const active = await getState(host);
    const question = active.question;
    assert.ok(question);
    const answer = 0;
    await send(base, host, "match:draft", { questionId: question.id, answer, revision: 1 });
    await send(base, host, "room:state-request");
    assert.deepEqual((await getState(host)).ownDraft, { answer, revision: 1 });
    await send(base, guest, "room:state-request");
    assert.equal((await getState(guest)).ownDraft, null);
    await send(base, guest, "match:draft", { questionId: question.id, answer: 1, revision: 7 });
    await send(base, host, "match:submit", { questionId: question.id, answer });
    const locked = await getState(guest);
    assert.equal(locked.questionEndsAt, active.questionEndsAt);
    assert.equal(locked.revealedQuestion, null);
    assert.deepEqual(locked.submissions[seat.seatId], { submitted: true, answer: null, correct: null, score: null });

    await getState(host);
    await postPacket(base, guest, "41");
    const paused = await getState(host);
    assert.equal(paused.phase, "PAUSED");
    t.mock.timers.tick(5000);
    const reconnectedGuest = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, reconnectedGuest);
    await send(base, reconnectedGuest, "room:reconnect", guestSeat);
    assert.deepEqual(await receive(base, reconnectedGuest, "room:session"), guestSeat);
    await send(base, reconnectedGuest, "room:state-request");
    const resumed = await getState(reconnectedGuest);
    assert.equal(resumed.phase, "QUESTION");
    assert.deepEqual(resumed.ownDraft, { answer: 1, revision: 7 });
    assert.equal(resumed.questionEndsAt, active.questionEndsAt! + 5000);
    assert.equal(resumed.submissions[seat.seatId]?.submitted, true);
    await getState(host);
    await postPacket(base, reconnectedGuest, "41");
    assert.equal((await getState(host)).phase, "PAUSED");
    t.mock.timers.tick(30_000);
    const ended = await getState(host);
    assert.equal(ended.phase, "EXPIRED");
    assert.deepEqual(ended.history, []);
    assert.equal(ended.submissions[seat.seatId]?.answer, null);
  } finally {
    await closeRuntime(runtime);
    clearMatchesForTests();
    clearRoomsForTests();
    setQuestionRepository(inMemoryQuestionRepository);
  }
});

test("Socket.IO enforces the production origin allowlist and accepts guest connections", async () => {
  const { runtime, base } = await start(true);
  try {
    const denied = await fetch(socketUrl(base), { headers: { Origin: "https://evil.example" } });
    assert.equal(denied.status, 403);
    assert.match(await denied.text(), /Origin is not allowed/);

    const session = await openPolling(base, "https://arena.example");
    await connectNamespace(base, session);
  } finally {
    await closeRuntime(runtime);
  }
});

test("Socket.IO packet middleware enforces event-specific limits", async () => {
  const { runtime, base } = await start(false);
  try {
    const session = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, session);
    for (let index = 0; index < 11; index += 1) {
      await postPacket(base, session, `42${JSON.stringify(["chat:send", { message: "hello" }])}`);
    }
    assert.match(await pollPacket(base, session), /SOCKET_RATE_LIMIT/);
  } finally {
    await closeRuntime(runtime);
  }
});

test("Socket.IO packet middleware limits repeated solo starts", async () => {
  const { runtime, base } = await start(false);
  try {
    const session = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, session);
    for (let index = 0; index < 13; index += 1) {
      await postPacket(base, session, `42${JSON.stringify(["solo:start", { topicIds: ["recursion"] }])}`);
    }
    assert.match(await pollPacket(base, session), /SOCKET_RATE_LIMIT/);
  } finally {
    await closeRuntime(runtime);
  }
});

test("public queue rejects a duplicate guest name before consuming the waiting entry", async () => {
  clearQueueForTests();
  const { runtime, base } = await start(false);
  try {
    const first = await openPolling(base, "http://localhost:5173");
    const second = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, first);
    await connectNamespace(base, second);
    await postPacket(
      base,
      first,
      `42${JSON.stringify(["queue:join", { username: "Ada", supportsCoding: true }])}`,
    );
    assert.match(await pollPacket(base, first), /waiting/);
    await postPacket(
      base,
      second,
      `42${JSON.stringify(["queue:join", { username: " ada ", supportsCoding: true }])}`,
    );
    const duplicateError = await pollPacket(base, second);
    assert.match(duplicateError, /QUEUE_NAME_TAKEN/);
    assert.match(duplicateError, /already waiting in the public queue/);
    assert.match(duplicateError, /Choose a different name/);
    await postPacket(base, first, `42${JSON.stringify(["queue:leave"])}`);
    assert.match(await pollPacket(base, first), /cancelled/);
  } finally {
    clearQueueForTests();
    await closeRuntime(runtime);
  }
});

test("disconnecting a Socket.IO guest clears its non-resumable solo session", async () => {
  clearSoloForTests();
  const { runtime, base } = await start(false);
  try {
    const session = await openPolling(base, "http://localhost:5173");
    await connectNamespace(base, session);
    await postPacket(
      base,
      session,
      `42${JSON.stringify(["solo:start", { topicIds: ["recursion"], count: 1 }])}`,
    );
    assert.equal(soloSessionCountForTests(), 1);
    await postPacket(base, session, "41");
    assert.equal(soloSessionCountForTests(), 0);
  } finally {
    clearSoloForTests();
    await closeRuntime(runtime);
  }
});

test("server runtime shutdown closes the HTTP and Socket.IO transports", async () => {
  const { runtime, base } = await start(false);
  const health = await fetch(`${base}/healthz`);
  assert.equal(health.status, 200);
  await closeRuntime(runtime);
  await runtime.close();
  await assert.rejects(fetch(`${base}/healthz`));
});
