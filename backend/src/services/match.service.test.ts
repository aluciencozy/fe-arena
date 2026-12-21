import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  clearMatch,
  clearMatchesForTests,
  ensureMatch,
  getMatchState,
  leaveMatch,
  pauseForDisconnect,
  requestRematch,
  resumeAfterReconnect,
  saveDraft,
  skipReveal,
  submitAnswer,
  toggleReady,
} from "./match.service.js";
import { attachSeat, clearRoomsForTests, createRoom, disconnectSocket, joinRoom, reconnectRoom, removeSeat } from "./room.service.js";
import { inMemoryQuestionRepository, setQuestionRepository } from "./question-bank.service.js";
import { duelTestRepository } from "./duel-test-fixture.js";

const events = { emit: () => undefined, message: () => undefined };
const createDuel = (source: "private" | "public", suffix = "") => {
  const hostSocket = `host${suffix}`;
  const guestSocket = `guest${suffix}`;
  const { metadata: { roomId }, seat: host } = createRoom(source, "Host");
  attachSeat(roomId, host, hostSocket);
  const joined = joinRoom(roomId, "Guest", guestSocket);
  assert.ok(joined.ok);
  const guest = joined.seat;
  const [a, b] = [host.seatId, guest.seatId];
  const state = (seatId?: string) => getMatchState(roomId, seatId)!;
  const ready = () => {
    assert.ok(toggleReady(roomId, a, events).ok);
    assert.equal(state().phase, "READY");
    assert.ok(toggleReady(roomId, b, events).ok);
    assert.equal(state().phase, "COUNTDOWN");
  };
  const skip = () => {
    assert.ok(skipReveal(roomId, a, events).ok);
    assert.equal(state().phase, "REVEAL");
    assert.ok(skipReveal(roomId, b, events).ok);
  };
  const answer = (seatId: string, value: number, questionId = state().question!.id) =>
    submitAnswer(roomId, seatId, { questionId, answer: value }, events);
  const draft = (seatId: string, value: string | number | boolean, revision: number, questionId = state().question!.id) =>
    saveDraft(roomId, seatId, { questionId, answer: value, revision }, events);
  return { roomId, a, b, host, guest, hostSocket, guestSocket, state, ready, skip, answer, draft };
};

const setup = (t: TestContext) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  setQuestionRepository(duelTestRepository);
  t.after(() => {
    clearMatchesForTests();
    clearRoomsForTests();
    setQuestionRepository(inMemoryQuestionRepository);
  });
  return t.mock.timers;
};

test("standard duel runs five set questions, uses their estimates, and draws despite different response times", (t) => {
  const time = setup(t);
  const duel = createDuel("private");
  assert.equal(ensureMatch(duel.roomId)?.totalRounds, 5);
  duel.ready();
  const ids: string[] = [];
  for (let round = 0; round < 5; round++) {
    time.tick(3000);
    const active = duel.state();
    const question = active.question!;
    assert.ok(question);
    ids.push(question.id);
    assert.equal(active.questionEndsAt! - active.questionStartedAt!, duelTestRepository.get(question.id)!.seconds! * 1000);
    assert.ok(!("answer" in question));
    assert.equal(duel.answer("intruder", 0).ok, false);
    assert.equal(duel.answer(duel.a, 0, "old-question").ok, false);
    assert.equal(submitAnswer(duel.roomId, duel.a, { questionId: question.id, answer: true }, events).ok, false);
    assert.ok(duel.answer(duel.a, 0).ok);
    assert.equal(duel.answer(duel.a, 1).ok, false);
    assert.equal(duel.state().submissions[duel.a]?.answer, null);
    assert.equal(duel.state().scores[duel.a]?.total, round);
    assert.equal(duel.state().topicSummary["analysis-mathematics"]?.correct, round * 2);
    assert.equal(duel.state().questionEndsAt, active.questionEndsAt);

    time.tick(200);
    assert.ok(duel.answer(duel.b, 0).ok);
    const revealed = duel.state();
    assert.equal(revealed.phase, "REVEAL");
    assert.equal(revealed.revealedQuestion?.answer, 0);
    assert.ok(revealed.revealedQuestion?.explanation);
    assert.ok(revealed.revealedQuestion?.provenance.source);
    assert.equal(revealed.submissions[duel.a]?.score?.total, 1);
    assert.equal(revealed.scores[duel.b]?.total, round + 1);
    assert.equal(revealed.revealEndsAt! - revealed.revealStartedAt!, 60_000);
    if (round === 0) {
      assert.ok(skipReveal(duel.roomId, duel.a, events).ok);
      assert.equal(skipReveal(duel.roomId, duel.a, events).ok, false);
      time.tick(59_999);
      assert.equal(duel.state().phase, "REVEAL");
      time.tick(1);
    } else duel.skip();
  }
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(ids.map((id) => id.slice(7, 8)).sort(), ["c", "c", "d", "d", "m"]);
  const results = duel.state();
  assert.equal(results.phase, "RESULTS");
  assert.equal(results.winnerSeatId, null);
  assert.notEqual(results.scores[duel.a]?.responseMs, results.scores[duel.b]?.responseMs);
  assert.equal(results.scores[duel.a]?.total, 5);
  assert.deepEqual(results.history.map((round) => round.question.id), ids);

  assert.ok(requestRematch(duel.roomId, duel.a, events).ok);
  assert.equal(duel.state().phase, "RESULTS");
  assert.equal(duel.state().history.length, 5);
  assert.ok(disconnectSocket(duel.guestSocket));
  assert.ok(reconnectRoom(duel.roomId, duel.guest.reconnectToken, "guest-new").ok);
  assert.ok(requestRematch(duel.roomId, duel.b, events).ok);
  assert.equal(duel.state().phase, "REMATCH");
  duel.ready();
  for (let round = 0; round < 5; round++) {
    time.tick(3000);
    assert.ok(!ids.includes(duel.state().question!.id));
    assert.ok(duel.answer(duel.a, 1).ok);
    assert.ok(duel.answer(duel.b, 0).ok);
    duel.skip();
  }
  assert.equal(duel.state().winnerSeatId, duel.b);
});

test("latest valid zero draft is graded at timeout; invalidating or clearing a draft supersedes old revisions", (t) => {
  const time = setup(t);
  const duel = createDuel("private");
  duel.ready();
  time.tick(3000);
  const first = duel.state();
  const id = first.question!.id;
  assert.ok(duel.draft(duel.a, "2", 1).ok);
  assert.ok(duel.draft(duel.a, 0, 2).ok);
  assert.ok(duel.draft(duel.a, 3, 1).ok);
  assert.deepEqual(duel.state(duel.a).ownDraft, { answer: 0, revision: 2 });
  assert.equal(duel.state(duel.b).ownDraft, null);
  assert.ok(duel.draft(duel.b, 0, 1).ok);
  assert.ok(duel.draft(duel.b, false, 2).ok);
  assert.deepEqual(duel.state(duel.b).ownDraft, { answer: "", revision: 2 });
  assert.ok(duel.draft(duel.b, 0, 3).ok);
  assert.ok(duel.draft(duel.b, "", 4).ok);
  assert.ok(duel.draft(duel.b, 0, 3).ok);
  assert.deepEqual(duel.state(duel.b).ownDraft, { answer: "", revision: 4 });
  time.setTime(first.questionEndsAt!);
  assert.equal(duel.draft(duel.b, 0, 5, id).ok, false);
  assert.equal(duel.answer(duel.b, 0, id).ok, false);
  const revealed = duel.state();
  assert.equal(revealed.phase, "REVEAL");
  assert.equal(revealed.submissions[duel.a]?.answer, 0);
  assert.equal(revealed.submissions[duel.a]?.score?.total, 1);
  assert.equal(revealed.submissions[duel.b]?.answer, null);
  assert.equal(revealed.submissions[duel.b]?.score?.total, 0);
  assert.equal(revealed.topicSummary["analysis-mathematics"]?.attempted, 2);
  duel.skip();
  time.tick(3000);
  assert.equal(duel.state(duel.a).ownDraft, null);
  assert.equal(duel.draft(duel.a, 0, 99, id).ok, false);
});

test("same-seat reconnect preserves a private draft, lock and question/reveal time", (t) => {
  const time = setup(t);
  const duel = createDuel("private");
  duel.ready();
  time.tick(3000);
  assert.ok(duel.draft(duel.a, 0, 1).ok);
  assert.ok(duel.draft(duel.b, 1, 3).ok);
  assert.ok(duel.answer(duel.a, 0).ok);
  const questionEndsAt = duel.state().questionEndsAt!;
  time.tick(1000);
  assert.ok(disconnectSocket(duel.guestSocket));
  assert.ok(pauseForDisconnect(duel.roomId, duel.b, events));
  assert.ok(disconnectSocket(duel.hostSocket));
  assert.equal(resumeAfterReconnect(duel.roomId, events), false);
  assert.equal(duel.state().phase, "PAUSED");
  time.tick(4000);
  assert.ok(reconnectRoom(duel.roomId, duel.guest.reconnectToken, "guest-new").ok);
  assert.equal(resumeAfterReconnect(duel.roomId, events), false);
  assert.deepEqual(duel.state(duel.b).ownDraft, { answer: 1, revision: 3 });
  assert.ok(reconnectRoom(duel.roomId, duel.host.reconnectToken, "host-new").ok);
  assert.ok(resumeAfterReconnect(duel.roomId, events));
  assert.equal(duel.state().questionEndsAt, questionEndsAt + 4000);
  assert.equal(duel.state().submissions[duel.a]?.submitted, true);
  assert.equal(duel.state().submissions[duel.a]?.answer, null);
  assert.equal(duel.draft(duel.a, 1, 2).ok, false);
  assert.ok(duel.answer(duel.b, 0).ok);
  const revealEndsAt = duel.state().revealEndsAt!;
  time.tick(1000);
  assert.ok(disconnectSocket("guest-new"));
  assert.ok(pauseForDisconnect(duel.roomId, duel.b, events));
  assert.equal(duel.state().pause!.expiresAt - Date.now(), 30_000);
  assert.equal(duel.state().revealedQuestion?.answer, 0);
  time.tick(5000);
  assert.ok(reconnectRoom(duel.roomId, duel.guest.reconnectToken, "guest-newer").ok);
  assert.ok(resumeAfterReconnect(duel.roomId, events));
  assert.equal(duel.state().revealEndsAt, revealEndsAt + 5000);
  time.tick(58_999);
  assert.equal(duel.state().phase, "REVEAL");
  time.tick(1);
  assert.equal(duel.state().phase, "COUNTDOWN");
});

test("terminal expiry revokes reconnect and does not reveal an unfinished round", (t) => {
  const time = setup(t);
  const duel = createDuel("private");
  duel.ready();
  time.tick(3000);
  assert.ok(duel.answer(duel.a, 0).ok);
  assert.ok(duel.draft(duel.b, 0, 1).ok);
  assert.ok(disconnectSocket(duel.guestSocket));
  assert.ok(pauseForDisconnect(duel.roomId, duel.b, events));
  time.setTime(duel.state().pause!.expiresAt);
  assert.equal(reconnectRoom(duel.roomId, duel.guest.reconnectToken, "guest-new").ok, false);
  leaveMatch(duel.roomId, duel.b, "expired", events);
  assert.equal(removeSeat(duel.roomId, duel.b)?.remaining.length, 1);
  const state = duel.state(duel.a);
  assert.equal(state.phase, "EXPIRED");
  assert.equal(state.winnerSeatId, duel.a);
  assert.deepEqual(state.history, []);
  assert.equal(state.submissions[duel.a]?.answer, null);
  assert.equal(state.ownDraft, null);
  assert.equal(joinRoom(duel.roomId, "Replacement", "replacement").ok, false);
  clearMatch(duel.roomId);
  time.tick(180_000);
  assert.equal(getMatchState(duel.roomId), undefined);
});

test("room state is isolated and a disconnected guest cannot start a ready duel", (t) => {
  const time = setup(t);
  const first = createDuel("private", "-one");
  const other = createDuel("public", "-two");
  first.ready();
  assert.ok(toggleReady(other.roomId, other.a, events).ok);
  assert.ok(disconnectSocket(other.guestSocket));
  assert.equal(toggleReady(other.roomId, other.b, events).ok, false);
  time.tick(3000);
  assert.equal(other.state().phase, "READY");
  assert.equal(first.answer(other.a, 0).ok, false);
  assert.equal(first.draft(other.a, 0, 1).ok, false);
  assert.ok(first.answer(first.a, 0).ok);
  assert.equal(other.state().submissions[other.a]?.submitted, false);
});
