import assert from "node:assert/strict";
import test from "node:test";
import { gradeQuestion, toPublicQuestion } from "../../../shared/domain.js";
import { selectDuel } from "./pilot.js";
import {
  inMemoryQuestionRepository, isQuestionBankReady, loadQuestionRepository, questionToRow,
} from "./question-bank.service.js";

// Solved independently from the public views, not derived from the stored grading keys.
const solutions: Record<string, string> = {
  "q-beta-c-1": "c",
  "q-beta-c-2": "3 1 2 4 1 2 2 3 4 2 3 5",
  "q-beta-c-3": "p->prev->next",
  "q-beta-c-4": "4 3",
  "q-beta-d-1": "^^+*/-*+",
  "q-beta-d-2": "b",
  "q-beta-d-3": "9 5 10 6 7",
  "q-beta-d-4": "3 4 7 6 11 15 19 8",
  "q-beta-m-1": "9 12 4 12",
  "q-beta-m-2": "3940",
};
for (const [questionId, answer] of Object.entries(solutions)) {
  test(`${questionId} grades the independent solve and rejects incorrect or malformed answers`, () => {
    const q = inMemoryQuestionRepository.get(questionId)!;
    const wrong = q.type === "multiple-choice" ? q.options.find((option) => option.id !== answer)!.id : "0";
    assert.equal(gradeQuestion(q, { questionId, answer }), true);
    assert.equal(gradeQuestion(q, { questionId, answer: wrong }), false);
    assert.equal(gradeQuestion(q, { questionId, answer: "   " }), false);
    assert.equal(gradeQuestion(q, { questionId, answer: false }), false);
  });
}

test("two consecutive duels exhaust the pilot without repeats or category drift", () => {
  for (let i = 0; i < 50; i++) {
    const first = selectDuel(`first:${i}`);
    const second = selectDuel(`next:${i}`, first.map((q) => q.id));
    assert.equal(new Set([...first, ...second].map((q) => q.id)).size, 10);
    for (const set of [first, second]) {
      assert.deepEqual(set.map((q) => q.id.split("-")[2]).sort(), ["c", "c", "d", "d", "m"]);
      assert.ok(set.filter((q) => q.type === "multiple-choice").length <= 2);
    }
  }
});

test("the playable pool contains only reviewed, cited beta questions", () => {
  const questions = inMemoryQuestionRepository.list();
  assert.equal(questions.length, 10);
  assert.ok(isQuestionBankReady(inMemoryQuestionRepository));
  for (const q of questions) {
    assert.match(q.id, /^q-beta-[cdm]-\d+$/);
    assert.match(q.provenance.source, /^https:\/\/www\.cs\.ucf\.edu\/registration\/exm\/.+\.pdf$/i);
    assert.match(q.provenance.note, /202[56]/);
    assert.ok(q.seconds && q.seconds >= 60 && q.seconds <= 120);
    assert.ok(!["coding", "graph", "ordered-sequence"].includes(q.type));
    const view = toPublicQuestion(q);
    for (const key of ["answer", "answers", "output", "explanation", "provenance"]) assert.ok(!(key in view));
  }
});

test("an offline or stale hosted bank never blocks guests or introduces unreviewed content", async () => {
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "fixture" };
  const rows = inMemoryQuestionRepository.list().map((q) => ({ ...questionToRow(q), schema_version: 5 }));
  for (const result of [
    { error: { message: "unavailable" }, data: null },
    { error: null, data: [] },
    { error: null, data: rows.map((row) => ({ ...row, prompt: "Unreviewed replacement" })) },
  ]) {
    const query = {
      select: () => query, eq: () => query, in: () => query, abortSignal: () => query, order: async () => result,
    };
    const loaded = await loadQuestionRepository(env, { from: () => query } as never);
    assert.equal(loaded, inMemoryQuestionRepository);
  }
});
