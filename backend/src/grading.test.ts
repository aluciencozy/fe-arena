import assert from "node:assert/strict";
import test from "node:test";
import * as domain from "../../shared/domain.js";
import type { Question, QuestionAttempt } from "../../shared/domain.js";

const base = {
  id: "q-grading",
  topicId: "arrays-memory",
  difficulty: "core",
  prompt: "Provide a response in the requested format.",
  explanation: "The worked answer for the fixture.",
  assumptions: ["Standard C behavior."],
  provenance: { source: "FE Arena", note: "Grading fixture." },
} as const;

const question = (fields: object): Question => domain.QuestionSchema.parse({ ...base, ...fields });
const grade = (fixture: Question, answer: QuestionAttempt["answer"]): boolean =>
  domain.gradeQuestion(fixture, { questionId: fixture.id, answer });

test("numeric and shortest-path grades reject coercion and accept decimal zero", () => {
  const numeric = question({ type: "numeric", answer: 0, tolerance: 0 });
  const shortest = question({
    type: "graph",
    operation: "shortest-path",
    graph: { directed: true, nodes: [{ id: "a", label: "A", x: 0, y: 0 }], edges: [] },
    startNode: "a",
    targetNode: "a",
    distance: 0,
  });
  for (const fixture of [numeric, shortest]) {
    for (const malformed of ["", " \t", false, true, [], ["0"], "0x0", "0b0", "0e", "0px", NaN, Infinity]) {
      assert.equal(grade(fixture, malformed), false, JSON.stringify(malformed));
    }
    for (const zero of [0, "0", " \t-0.0 ", "0e0"]) {
      assert.equal(grade(fixture, zero), true);
    }
  }
});

test("console output preserves punctuation, case, signs, and internal line breaks", () => {
  const output = question({
    type: "code-output",
    language: "c",
    code: 'printf("Ready: -2\\n|3");',
    output: ["Ready: -2", "|3"],
  });
  assert.equal(grade(output, " \tReady:\t -2 \r\n |3\n"), true);
  assert.equal(grade(output, ["Ready: -2", "|3"]), true);
  for (const wrong of ["ready: -2\n|3", "Ready: 2\n|3", "Ready -2\n|3", "Ready: -2\n3", "Ready: -2 |3"]) {
    assert.equal(grade(output, wrong), false, wrong);
  }
  assert.equal(grade(output, ["Ready: -2", "", "|3"]), false);
});

test("short answers keep numeric signs and C tokens intact while allowing whitespace", () => {
  const sequence = question({ type: "short-answer", answerFormat: "numeric-sequence", answers: ["-2 3 5"] });
  assert.equal(grade(sequence, " \t-2   3 5 "), true);
  assert.equal(grade(sequence, "-02 3.0 +5"), true);
  assert.equal(grade(sequence, "-2 3 5 0"), false);
  assert.equal(grade(sequence, "-2 3 5.01"), false);
  assert.equal(grade(sequence, "2 3 5"), false);
  assert.equal(grade(sequence, "-2, 3, 5"), false);
  assert.equal(grade(sequence, "-2 5 3"), false);

  const token = question({ type: "short-answer", answerFormat: "c-token", answers: ["NULL", "nullptr"] });
  assert.equal(grade(token, "  NULL "), true);
  assert.equal(grade(token, "nullptr"), true);
  assert.equal(grade(token, "null"), false);
  assert.equal(grade(token, "NULL;"), false);

  const legacyNumber = question({ type: "short-answer", answers: ["-1", "minus one"] });
  assert.equal(grade(legacyNumber, "1"), false);
  assert.equal(grade(legacyNumber, " MINUS ONE "), true);
});

test("draft validation only accepts values in the question's answer format", () => {
  assert.equal(typeof domain.isValidDraft, "function");
  const fixtures: { fixture: Question; valid: unknown[]; invalid: unknown[] }[] = [
    {
      fixture: question({
        type: "multiple-choice",
        options: [{ id: "a", label: "first" }, { id: "b", label: "second" }],
        answer: "a",
      }),
      valid: ["a", "b"],
      invalid: ["b ", "first", "unknown", 1],
    },
    {
      fixture: question({ type: "numeric", answer: 0, tolerance: 0 }),
      valid: [0, "0", "-3.5", "2e-3"],
      invalid: [null, undefined, {}, [], ["0"], "  ", "0x0", false, Infinity, "1e999", "1_000"],
    },
    {
      fixture: question({ type: "short-answer", answerFormat: "numeric-sequence", answers: ["1 2"] }),
      valid: ["1 2", "1", "3 1 -2"],
      invalid: [" ", "1, 2", ["1", "2"], "1 a", "1e999"],
    },
    {
      fixture: question({ type: "short-answer", answerFormat: "c-token", answers: ["NULL"] }),
      valid: [" NULL ", "null", "->"],
      invalid: [" ", "two tokens", ["NULL"]],
    },
    {
      fixture: question({ type: "code-output", language: "c", code: 'puts("Hi");', output: ["Hi"] }),
      valid: ["hi", ["another", "line"]],
      invalid: [" \n", [], [""], [1], [false], Array(1), true],
    },
    {
      fixture: question({
        type: "ordered-sequence",
        items: [{ id: "x", label: "X" }, { id: "y", label: "Y" }],
        answerOrder: ["x", "y"],
      }),
      valid: [["x", "y"], ["y", "x"]],
      invalid: ["x y", ["x"], ["x", "x"], ["x", "z"], ["x", ""], ["X", "y"]],
    },
    {
      fixture: question({
        type: "graph",
        operation: "adjacency",
        graph: { directed: true, nodes: [{ id: "a", label: "A", x: 0, y: 0 }], edges: [] },
        nodeId: "a",
        adjacentNodes: [],
      }),
      valid: [[]],
      invalid: ["", ["a"], ["unknown"]],
    },
  ];
  for (const { fixture, valid, invalid } of fixtures) {
    for (const answer of valid) assert.equal(domain.isValidDraft(fixture, answer), true, JSON.stringify(answer));
    for (const answer of invalid) assert.equal(domain.isValidDraft(fixture, answer), false, JSON.stringify(answer));
  }
});

test("question metadata keeps positive timing and public format while withholding answers", () => {
  const timed = question({ type: "short-answer", answerFormat: "c-token", answers: ["NULL"], seconds: 72 });
  assert.equal(timed.seconds, 72);
  const publicView = domain.PublicQuestionSchema.parse(domain.toPublicQuestion(timed));
  assert.equal(publicView.seconds, 72);
  assert.equal(publicView.answerFormat, "c-token");
  for (const field of ["answer", "answers", "explanation", "provenance", "assumptions"]) {
    assert.equal(field in publicView, false);
  }
  for (const seconds of [0, -1, 1.5, "72", Infinity, null]) {
    assert.equal(domain.QuestionSchema.safeParse({ ...timed, seconds }).success, false);
  }
});

test("duel settings default to a quiz without changing explicit historical mixed settings", () => {
  const settings = { topicIds: ["stacks"], roundCount: 5, questionTimerSeconds: 90 };
  assert.equal(domain.MatchConfigSchema.parse(settings).includeCoding, false);
  assert.equal(domain.MatchConfigSchema.parse({ ...settings, includeCoding: true }).includeCoding, true);
});

test("draft socket payloads require a positive integer revision", () => {
  const schema = domain.ClientEventSchemas["match:draft"];
  assert.equal(typeof schema?.safeParse, "function");
  const draft = { questionId: base.id, answer: 0, revision: 1 };
  assert.deepEqual(schema.parse(draft), draft);
  for (const revision of [undefined, -1, 0, 1.5, "1"]) {
    assert.equal(schema.safeParse({ ...draft, revision }).success, false);
  }
});

test("match state preserves only the viewer's draft and accepts zero and revision zero", () => {
  const state = {
    roomId: "ABC123",
    source: "private",
    phase: "QUESTION",
    config: { topicIds: ["stacks"], roundCount: 5, questionTimerSeconds: 90 },
    roundIndex: 0,
    totalRounds: 5,
    question: null,
    revealedQuestion: null,
    questionStartedAt: null,
    questionEndsAt: null,
    countdownEndsAt: null,
    revealStartedAt: null,
    revealEndsAt: null,
    revealSkips: {},
    rematchRequests: {},
    pause: null,
    ready: {},
    codingReady: {},
    codingProgress: {},
    submissions: {},
    scores: {},
    topicSummary: Object.fromEntries(domain.TOPICS.map(({ id }) => [id, domain.emptyTopicPerformance()])),
    winnerSeatId: null,
    endReason: null,
    history: [],
  };
  const ownDraft = { answer: 0, revision: 0 };
  const schema = domain.ServerEventSchemas["match:state"];
  assert.equal(schema.parse(state).ownDraft, undefined);
  assert.equal(schema.parse({ ...state, ownDraft: null }).ownDraft, null);
  const snapshot = schema.parse({ ...state, ownDraft, opponentDraft: { answer: 1, revision: 1 } });
  assert.deepEqual(snapshot.ownDraft, ownDraft);
  assert.equal("opponentDraft" in snapshot, false);
  assert.equal(schema.safeParse({ ...state, ownDraft: { ...ownDraft, revision: -1 } }).success, false);
});
