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
  "q-beta-c-5": "6 19 3",
  "q-beta-c-6": "6 15 15",
  "q-beta-c-7": "8:1 22:1 14:3 59:1 47:2 31:6",
  "q-beta-c-8": "11 11 7 9 6",
  "q-beta-c-9": "1 3 10 6 8 12 14",
  "q-beta-c-10": "33",
  "q-beta-c-11": "9 4 7 6 2 8 1 5\n4 6 2 1\n4 1\n1",
  "q-beta-c-12": "4 6 7 9 9 8 7 |7",
  "q-beta-c-13": "lineaXp!e|Xp!e",
  "q-beta-c-14": "1|12|123|1234|",
  "q-beta-c-15": "size=3 values: 5 7 3 -1",
  "q-beta-c-16": "2 5 3 9 8 4",
  "q-beta-c-17": "10 30 50 70 60 40 20",
  "q-beta-c-18": "265",
  "q-beta-c-19": "81 68 54 42 27 18 9",
  "q-beta-c-20": "5 19",
  "q-beta-d-1": "^^+*/-*+",
  "q-beta-d-2": "b",
  "q-beta-d-3": "9 5 10 6 7",
  "q-beta-d-4": "3 4 7 6 11 15 19 8",
  "q-beta-m-1": "9 12 4 12",
  "q-beta-m-2": "3940",
  "q-beta-m-3": "512 511",
  "q-beta-m-4": "64980",
  "q-beta-m-5": "1506",
  "q-beta-m-6": "57",
  "q-beta-m-7": "8000",
  "q-beta-m-8": "2304",
  "q-beta-m-9": "603",
  "q-beta-m-10": "648",
  "q-beta-d-5": "1 3 2 4",
  "q-beta-d-6": "1 1 1 1 4",
  "q-beta-d-7": "17 38 9 5 31 17 42 42 6",
  "q-beta-d-8": "45 27 12 32 36 68 55 79",
  "q-beta-d-9": "3 2 6 9 4 20 5 15 7 10",
  "q-beta-d-10": "8 6 4 2 3 1 9",
  "q-beta-d-11": "12 2 3 6 9 11 14",
  "q-beta-d-12": "6 3 6 3 1 1 3 6 3 6",
  "q-beta-d-13": "0 4 5 6",
  "q-beta-d-14": "18 7 12 14 3 25 31 21",
  "q-beta-d-15": "8 4 7 9 3 21",
  "q-beta-d-16": "30 20 10 25 50 70",
  "q-beta-d-17": "1 3 7 9 4 10 8 15 12 14 11",
  "q-beta-d-18": "7 1 2 7 8 9 10 11 12 13",
  "q-beta-d-19": "6 2 3 7 4 8",
  "q-beta-d-20": "11 13 2 7 18 4 9",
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

test("ten balanced duels cover the production bank without repeats", () => {
  for (let i = 0; i < 50; i++) {
    const seen = new Set<string>();
    for (let j = 0; j < 10; j++) {
      const set = selectDuel(`${i}:${j}`, [...seen]);
      set.forEach((q) => seen.add(q.id));
      assert.deepEqual(set.map((q) => q.id.split("-")[2]).sort(), ["c", "c", "d", "d", "m"]);
      assert.ok(set.filter((q) => q.type === "multiple-choice").length <= 2);
    }
    assert.equal(seen.size, 50);
  }
});

test("the playable pool contains only reviewed, cited beta questions", () => {
  const questions = inMemoryQuestionRepository.list();
  assert.equal(questions.length, 50);
  assert.deepEqual(questions.map((q) => q.id).sort(), Object.keys(solutions).sort());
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

test("the complete hosted set round-trips without losing any reviewed fields", async () => {
  const rows = inMemoryQuestionRepository.list().map((q) => ({ ...questionToRow(q), schema_version: 5 }));
  const query = {
    select: () => query, eq: () => query, in: () => query, abortSignal: () => query,
    order: async () => ({ error: null, data: JSON.parse(JSON.stringify(rows)) }),
  };
  const loaded = await loadQuestionRepository(
    { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "fixture" }, { from: () => query } as never,
  );
  assert.notEqual(loaded, inMemoryQuestionRepository);
  assert.equal(loaded.list().length, 50);
  for (const q of inMemoryQuestionRepository.list()) assert.deepEqual(loaded.get(q.id), q);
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
