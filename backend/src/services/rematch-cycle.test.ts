import assert from "node:assert/strict";
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import test from "node:test";
import type { Question } from "../../../shared/domain.js";
import {
  clearMatchesForTests,
  ensureMatch,
  getMatchState,
  requestRematch,
  skipReveal,
  submitAnswer,
  toggleReady,
} from "./match.service.js";
import { selectDuel } from "./pilot.js";
import {
  inMemoryQuestionRepository,
  setQuestionRepository,
  type QuestionRepository,
} from "./question-bank.service.js";
import { attachSeat, clearRoomsForTests, createRoom, joinRoom } from "./room.service.js";

const questions = ([["c", 20], ["d", 20], ["m", 10]] as const).flatMap(([category, count]) =>
  Array.from({ length: count }, (_, i): Question => {
    const question = {
      id: `q-beta-${category}-${i + 1}`,
      topicId: "analysis-mathematics" as const,
      difficulty: "core" as const,
      prompt: `Enter the result of ${i} minus ${i}.`,
      explanation: "Subtracting a number from itself yields zero.",
      assumptions: ["Use exact arithmetic."],
      provenance: { source: "Test fixture", note: "Rematch rotation fixture." },
    };
    return category !== "m" && i === 0
      ? { ...question, type: "multiple-choice", options: [{ id: "a", label: "0" }, { id: "b", label: "1" }], answer: "a" }
      : { ...question, type: "numeric", answer: 0, tolerance: 0 };
  }),
);
const repository: QuestionRepository = {
  list: () => [...questions],
  select: (_seed, count) => questions.slice(0, count),
  get: (id) => questions.find((question) => question.id === id),
};
const events = { emit: () => undefined, message: () => undefined };

test("public rematches exhaust the 50-question bank before repeats, then start another cycle", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  t.mock.method(Math, "random", () => 0);
  let uuid = 0;
  const mockUUID = t.mock.method(crypto, "randomUUID", () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, "0")}`);
  syncBuiltinESMExports();
  setQuestionRepository(repository);
  t.after(() => {
    clearMatchesForTests();
    clearRoomsForTests();
    setQuestionRepository(inMemoryQuestionRepository);
    mockUUID.mock.restore();
    syncBuiltinESMExports();
  });

  const { metadata: { roomId }, seat: host } = createRoom("public", "Host");
  assert.ok(attachSeat(roomId, host, "host"));
  const joined = joinRoom(roomId, "Guest", "guest");
  assert.ok(joined.ok);
  const seats = [host.seatId, joined.seat.seatId];
  // Simulate queue warmups that would otherwise be selected for the opening duel.
  const warmupIds = selectDuel(`${roomId}:${host.seatId}`).slice(0, 2).map((q) => q.id);
  assert.equal(ensureMatch(roomId, warmupIds)?.phase, "LOBBY");

  const playDuel = () => {
    for (const seat of seats) assert.ok(toggleReady(roomId, seat, events).ok);
    for (let round = 0; round < 5; round++) {
      t.mock.timers.tick(3000);
      const question = getMatchState(roomId)?.question;
      assert.ok(question);
      const answer = question.type === "multiple-choice" ? "a" : 0;
      for (const seat of seats) assert.ok(submitAnswer(roomId, seat, { questionId: question.id, answer }, events).ok);
      for (const seat of seats) assert.ok(skipReveal(roomId, seat, events).ok);
    }
    const results = getMatchState(roomId);
    assert.equal(results?.phase, "RESULTS");
    const ids = results.history.map((round) => round.question.id);
    assert.deepEqual(ids.map((id) => id.split("-")[2]).sort(), ["c", "c", "d", "d", "m"]);
    return ids;
  };

  let previousIds: string[] = [];
  for (let cycle = 1; cycle <= 2; cycle++) {
    const seen = new Set<string>();
    for (let duel = 1; duel <= 10; duel++) {
      if (previousIds.length) {
        for (const seat of seats) assert.ok(requestRematch(roomId, seat, events).ok);
        assert.equal(getMatchState(roomId)?.phase, "REMATCH");
      }
      const ids = playDuel();
      if (cycle === 1 && duel === 1) assert.ok(ids.every((id) => !warmupIds.includes(id)));
      for (const id of ids) {
        assert.ok(!previousIds.includes(id), `Immediate repeat of ${id} in cycle ${cycle}, duel ${duel}`);
        assert.ok(!seen.has(id), `Repeat of ${id} before cycle ${cycle} was exhausted (duel ${duel})`);
        seen.add(id);
      }
      previousIds = ids;
    }
    assert.deepEqual(seen, new Set(questions.map((q) => q.id)));
  }
});
