import assert from "node:assert/strict";
import test from "node:test";
import { type MatchRepository, type TerminalMatchSnapshot } from "../persistence/match.repository.js";
import {
  clearMatch,
  clearMatchesForTests,
  ensureMatch,
  getMatchState,
  leaveMatch,
  requestRematch,
  setMatchRepository,
  skipReveal,
  submitAnswer,
  toggleReady,
  waitForMatchPersistenceForTests,
} from "./match.service.js";
import { inMemoryQuestionRepository, setQuestionRepository } from "./question-bank.service.js";
import { duelTestRepository } from "./duel-test-fixture.js";
import { attachSeat, clearRoomsForTests, createRoom, joinRoom } from "./room.service.js";
import { ClientEventSchemas, type QuestionAttempt } from "../../../shared/domain.js";

const events = () => ({ emit: (_state: unknown) => undefined, message: (_text: string) => undefined });
test.beforeEach(() => setQuestionRepository(duelTestRepository));
test.afterEach(() => setQuestionRepository(inMemoryQuestionRepository));

class RecordingRepository implements MatchRepository {
  readonly snapshots: TerminalMatchSnapshot[] = [];
  attempts = 0;
  constructor(private readonly failuresBeforeSuccess = 0) {}

  async persistTerminalMatch(snapshot: TerminalMatchSnapshot) {
    this.attempts += 1;
    if (this.attempts <= this.failuresBeforeSuccess) throw new Error("deterministic database failure");
    this.snapshots.push(structuredClone(snapshot));
    return { status: "inserted" as const, matchId: snapshot.matchId };
  }
}

class DeferredRepository implements MatchRepository {
  readonly snapshots: TerminalMatchSnapshot[] = [];
  private readonly completions: Array<() => void> = [];

  persistTerminalMatch(snapshot: TerminalMatchSnapshot): Promise<{ status: "inserted"; matchId: string }> {
    this.snapshots.push(structuredClone(snapshot));
    return new Promise((resolve) => {
      this.completions.push(() => resolve({ status: "inserted", matchId: snapshot.matchId }));
    });
  }

  completeNext(): void {
    this.completions.shift()?.();
  }
}

const setupRoom = () => {
  const room = createRoom("private", "Host");
  attachSeat(room.metadata.roomId, room.seat, "host-socket");
  const guest = joinRoom(room.metadata.roomId, "Guest", "guest-socket");
  assert.equal(guest.ok, true);
  if (!guest.ok) throw new Error("test room did not get a second seat");
  ensureMatch(room.metadata.roomId);
  return { room, guest };
};

const startMatch = () => {
  const { room, guest } = setupRoom();
  toggleReady(room.metadata.roomId, room.seat.seatId, events());
  toggleReady(room.metadata.roomId, guest.seat.seatId, events());
  return { room, guest };
};

const nextQuestion = (roomId: string, host: string, guest: string) => {
  assert.ok(skipReveal(roomId, host, events()).ok);
  assert.ok(skipReveal(roomId, guest, events()).ok);
};

test("persists a completed result and maps equal accuracy with different response times to draw", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  const repository = new RecordingRepository();
  setMatchRepository(repository);
  clearMatchesForTests();
  clearRoomsForTests();
  const { room, guest } = startMatch();
  for (let round = 0; round < 5; round++) {
    t.mock.timers.tick(3_000);
    const questionId = getMatchState(room.metadata.roomId)?.question?.id;
    assert.ok(questionId);
    const correct: QuestionAttempt = { questionId, answer: 0 };
    assert.ok(submitAnswer(room.metadata.roomId, room.seat.seatId, correct, events()).ok);
    t.mock.timers.tick(200);
    assert.ok(submitAnswer(room.metadata.roomId, guest.seat.seatId, correct, events()).ok);
    nextQuestion(room.metadata.roomId, room.seat.seatId, guest.seat.seatId);
  }
  await waitForMatchPersistenceForTests();
  assert.equal(getMatchState(room.metadata.roomId)?.endReason, "completed");
  assert.equal(repository.snapshots[0]?.terminalOutcome, "draw");
  assert.equal(repository.snapshots.length, 1);
  clearMatch(room.metadata.roomId);
  clearRoomsForTests();
});

test("persists every non-normal terminal outcome once", async () => {
  for (const outcome of ["forfeit", "abandoned", "expired"] as const) {
    const repository = new RecordingRepository();
    setMatchRepository(repository);
    clearMatchesForTests();
    clearRoomsForTests();
    const { room, guest } = setupRoom();
    leaveMatch(room.metadata.roomId, guest.seat.seatId, outcome, events());
    leaveMatch(room.metadata.roomId, guest.seat.seatId, outcome, events());
    await waitForMatchPersistenceForTests();
    assert.equal(repository.snapshots.length, 1);
    assert.equal(repository.snapshots[0]?.terminalOutcome, outcome);
    assert.equal(repository.snapshots[0]?.players.length, 2);
  }
  clearMatchesForTests();
  clearRoomsForTests();
});

test("ignores client-supplied scoring fields and persists only server results", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  const repository = new RecordingRepository();
  setMatchRepository(repository);
  clearMatchesForTests();
  clearRoomsForTests();
  const { room, guest } = setupRoom();
  toggleReady(room.metadata.roomId, room.seat.seatId, events());
  toggleReady(room.metadata.roomId, guest.seat.seatId, events());
  t.mock.timers.tick(3_000);
  const questionId = getMatchState(room.metadata.roomId)?.question?.id;
  assert.ok(questionId);
  const forgedAttempt = ClientEventSchemas["match:submit"].parse({
    questionId,
    answer: 0,
    correct: false,
    score: { correctness: 0, speedBonus: 0, total: 0 },
    responseMs: 300_000,
  });
  assert.deepEqual(Object.keys(forgedAttempt).sort(), ["answer", "questionId"]);
  assert.equal(submitAnswer(room.metadata.roomId, room.seat.seatId, forgedAttempt, events()).ok, true);
  assert.equal(
    submitAnswer(room.metadata.roomId, guest.seat.seatId, { questionId, answer: 1 }, events()).ok,
    true,
  );
  nextQuestion(room.metadata.roomId, room.seat.seatId, guest.seat.seatId);
  for (let round = 1; round < 5; round++) {
    t.mock.timers.tick(3_000);
    const active = getMatchState(room.metadata.roomId)!;
    t.mock.timers.tick(active.questionEndsAt! - Date.now());
    nextQuestion(room.metadata.roomId, room.seat.seatId, guest.seat.seatId);
  }
  await waitForMatchPersistenceForTests();
  const stored = repository.snapshots[0]!;
  assert.equal(stored.terminalOutcome, "completed");
  assert.equal(stored.players.find((player) => player.isWinner)?.username, "Host");
  assert.equal("answer" in stored, false);
  assert.equal(JSON.stringify(stored).includes("answer"), false);
  assert.notEqual(stored.players[0]?.guestSessionOwner, room.seat.reconnectToken);
  clearMatch(room.metadata.roomId);
  clearRoomsForTests();
});

test("database failure does not change the live terminal result", async () => {
  const repository = new RecordingRepository(1);
  setMatchRepository(repository);
  clearMatchesForTests();
  clearRoomsForTests();
  const { room, guest } = setupRoom();
  leaveMatch(room.metadata.roomId, guest.seat.seatId, "forfeit", events());
  await waitForMatchPersistenceForTests();
  assert.equal(repository.attempts, 1);
  assert.equal(repository.snapshots.length, 0);
  assert.equal(getMatchState(room.metadata.roomId)?.phase, "FORFEIT");
  assert.equal(getMatchState(room.metadata.roomId)?.winnerSeatId, room.seat.seatId);
  clearMatchesForTests();
  clearRoomsForTests();
});

test("an old terminal write cannot suppress persistence for a rematch", async () => {
  const repository = new DeferredRepository();
  setMatchRepository(repository);
  clearMatchesForTests();
  clearRoomsForTests();
  const { room, guest } = setupRoom();
  leaveMatch(room.metadata.roomId, guest.seat.seatId, "forfeit", events());
  assert.equal(requestRematch(room.metadata.roomId, room.seat.seatId, events()).ok, true);
  assert.equal(requestRematch(room.metadata.roomId, guest.seat.seatId, events()).ok, true);
  const firstMatchId = repository.snapshots[0]?.matchId;
  repository.completeNext();
  await waitForMatchPersistenceForTests();
  leaveMatch(room.metadata.roomId, guest.seat.seatId, "forfeit", events());
  assert.equal(repository.snapshots.length, 2);
  assert.notEqual(repository.snapshots[1]?.matchId, firstMatchId);
  repository.completeNext();
  await waitForMatchPersistenceForTests();
  clearMatchesForTests();
  clearRoomsForTests();
});
