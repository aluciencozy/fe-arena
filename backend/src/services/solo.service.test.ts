import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { ServerEventSchemas, type Question } from "../../../shared/domain.js";
import { inMemoryQuestionRepository, setQuestionRepository, type QuestionRepository } from "./question-bank.service.js";
import {
  clearSolo,
  clearSoloForTests,
  soloNext,
  soloSessionCountForTests,
  soloSubmit,
  startSolo,
  type SoloState,
} from "./solo.service.js";

const question = {
  id: "q-solo-zero",
  topicId: "stacks",
  type: "numeric",
  prompt: "How many elements remain after the final pop?",
  explanation: "The pop removes the only element from the stack.",
  assumptions: ["The stack initially has one element."],
  provenance: { source: "Original", note: "Regression fixture" },
  difficulty: "core",
  answer: 0,
  tolerance: 0,
} satisfies Question;
const secondQuestion = { ...question, id: "q-solo-second", topicId: "queues" } satisfies Question;
const codingQuestion = {
  ...question,
  id: "q-solo-coding",
  type: "coding",
  problem: {
    id: "c-solo-fixture",
    title: "Test fixture",
    description: "Test fixture description",
    functionSignature: "int solve(void)",
    starterCode: "return 0;",
    prefix: "prefix",
    testHarness: "harness",
  },
} satisfies Question;

const setFixture = (t: TestContext) => {
  const questions: Question[] = [question, secondQuestion, codingQuestion];
  const list: QuestionRepository["list"] = (topics) =>
    questions.filter((item) => !topics?.length || topics.includes(item.topicId));
  setQuestionRepository({
    list,
    select: (_seed, count, topics, includeCoding) =>
      list(topics).filter((item) => includeCoding || item.type !== "coding").slice(0, count),
    get: (id) => questions.find((item) => item.id === id),
  });
  t.after(() => {
    clearSoloForTests();
    setQuestionRepository(inMemoryQuestionRepository);
  });
};

const collect = () => {
  const states: SoloState[] = [];
  return {
    emit: (state: SoloState) => states.push(ServerEventSchemas["solo:state"].parse(state)),
    latest: () => states.at(-1)!,
  };
};

test("a solo guest can start without a compiler", (t) => {
  setFixture(t);
  const { emit, latest } = collect();
  assert.equal(startSolo("guest", { topicIds: ["stacks"], count: 1 }, emit).ok, true);
  assert.equal(latest().question?.id, question.id);
});

test("solo practice never times out", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  setFixture(t);
  const { emit, latest } = collect();
  assert.equal(startSolo("untimed", { topicIds: ["stacks"], count: 1 }, emit).ok, true);
  t.mock.timers.tick(3_600_000);
  assert.equal(latest().phase, "QUESTION");
  assert.equal(latest().revealedQuestion, null);
});

test("solo practice rejects malformed answers without revealing and accepts zero", (t) => {
  setFixture(t);
  const { emit, latest } = collect();
  assert.equal(startSolo("validate", { topicIds: ["stacks"], count: 1 }, emit).ok, true);
  assert.equal(latest().revealedQuestion, null);
  assert.equal(soloSubmit("validate", { questionId: question.id, answer: false }, emit).ok, false);
  assert.equal(soloSubmit("validate", { questionId: question.id, answer: " " }, emit).ok, false);
  assert.equal(latest().phase, "QUESTION");
  assert.equal(latest().revealedQuestion, null);
  assert.equal(soloSubmit("validate", { questionId: question.id, answer: "0" }, emit).ok, true);
  assert.deepEqual(latest().result, { correct: true, answer: "0" });
  assert.equal(latest().revealedQuestion?.answer, 0);
  assert.equal(latest().revealedQuestion?.explanation, question.explanation);
  assert.equal(soloSubmit("validate", { questionId: question.id, answer: "1" }, emit).ok, false);
});

test("a sparse solo topic starts a shorter run without filling it with coding or off-topic questions", (t) => {
  setFixture(t);
  const { emit, latest } = collect();
  assert.equal(startSolo("sparse", { topicIds: ["stacks"], count: 5 }, emit).ok, true);
  assert.equal(latest().question?.id, question.id);
  assert.equal(latest().totalQuestions, 1);
  assert.equal(soloSubmit("sparse", { questionId: question.id, answer: "1" }, emit).ok, true);
  assert.equal(latest().result?.correct, false);
  assert.equal(soloNext("sparse", emit), true);
  assert.equal(latest().phase, "COMPLETE");
  assert.equal(latest().runCorrect, 0);
  assert.equal(latest().runTotal, 1);
  assert.equal(soloSessionCountForTests(), 0);
  assert.equal(soloNext("sparse", emit), false);
});

test("clearing a disconnected solo session makes reconnect non-resumable", (t) => {
  setFixture(t);
  const { emit } = collect();
  assert.equal(startSolo("disconnect", { topicIds: ["stacks"], count: 1 }, emit).ok, true);
  assert.equal(soloSessionCountForTests(), 1);
  clearSolo("disconnect");
  assert.equal(soloSessionCountForTests(), 0);
  assert.equal(soloSubmit("disconnect", { questionId: question.id, answer: "0" }, emit).ok, false);
});

test("retry starts the exact available questions once each and reports unavailable IDs", (t) => {
  setFixture(t);
  const { emit, latest } = collect();
  const missing = "q-solo-retired";
  const retryIds = [secondQuestion.id, secondQuestion.id, missing, codingQuestion.id, question.id];
  assert.equal(startSolo("retry", { retryIds }, emit).ok, true);
  assert.equal(latest().question?.id, secondQuestion.id);
  assert.deepEqual(latest().unavailableRetryIds, [missing, codingQuestion.id]);
  assert.equal(latest().totalQuestions, 2);
  assert.equal(soloSubmit("retry", { questionId: secondQuestion.id, answer: 0 }, emit).ok, true);
  assert.equal(soloNext("retry", emit), true);
  assert.equal(latest().question?.id, question.id);
  assert.equal(latest().revealedQuestion, null);
  assert.equal(soloSubmit("retry", { questionId: question.id, answer: 0 }, emit).ok, true);
  assert.equal(soloNext("retry", emit), true);
  assert.equal(latest().phase, "COMPLETE");
  assert.equal(latest().runCorrect, 2);
});

test("retrying only unavailable IDs returns a terminal state and keeps no session", (t) => {
  setFixture(t);
  const { emit, latest } = collect();
  const retryIds = ["q-solo-retired"];
  assert.equal(startSolo("missing", { retryIds }, emit).ok, true);
  assert.equal(latest().phase, "COMPLETE");
  assert.equal(latest().totalQuestions, 0);
  assert.deepEqual(latest().unavailableRetryIds, retryIds);
  assert.equal(soloSessionCountForTests(), 0);
});
