import {
  gradeQuestion,
  isValidDraft,
  seededShuffle,
  type Question,
  type QuestionAttempt,
  type SoloStartSchema,
  type SoloStateSchema,
} from "../../../shared/domain.js";
import { publicQuestion, questionRepository, revealedQuestion } from "./question-bank.service.js";

type SoloStartRequest = ReturnType<typeof SoloStartSchema.parse>;
export type SoloState = ReturnType<typeof SoloStateSchema.parse>;
type SoloRecord = { state: SoloState; questions: Question[] };
type EmitState = (state: SoloState) => void;
const sessions = new Map<string, SoloRecord>();

const isSoloQuestion = (question: Question | undefined): question is Question =>
  !!question && question.published !== false &&
  (question.type === "multiple-choice" ||
    question.type === "numeric" ||
    question.type === "short-answer" ||
    question.type === "code-output");

export const startSolo = (sessionId: string, request: SoloStartRequest, emit: EmitState) => {
  const unavailableRetryIds: string[] = [];
  let questions: Question[];
  if ("retryIds" in request) {
    questions = [];
    for (const id of new Set(request.retryIds)) {
      const question = questionRepository.get(id);
      if (isSoloQuestion(question)) questions.push(question);
      else unavailableRetryIds.push(id);
    }
  } else {
    const eligible = questionRepository.list(request.topicIds).filter(isSoloQuestion);
    questions = seededShuffle(eligible, `solo:${sessionId}:${Date.now()}`).slice(0, request.count);
    if (!questions.length)
      return { ok: false as const, error: "No reviewed practice questions are available for those topics." };
  }

  const first = questions[0];
  const state: SoloState = {
    phase: first ? "QUESTION" : "COMPLETE",
    question: first ? publicQuestion(first) : null,
    revealedQuestion: null,
    result: null,
    topicSummary: {},
    totalQuestions: questions.length,
    runCorrect: 0,
    runTotal: 0,
    unavailableRetryIds,
  };
  if (first) sessions.set(sessionId, { questions, state });
  else sessions.delete(sessionId);
  emit(state);
  return { ok: true as const };
};

export const soloSubmit = (sessionId: string, attempt: QuestionAttempt, emit: EmitState) => {
  const record = sessions.get(sessionId);
  const question = record?.questions[record.state.runTotal];
  if (!record || !question || record.state.phase !== "QUESTION")
    return { ok: false as const, error: "Solo practice is not accepting an answer." };
  if (attempt.questionId !== question.id)
    return { ok: false as const, error: "That answer does not match the active question." };
  if (!isValidDraft(question, attempt.answer))
    return { ok: false as const, error: "Enter your answer in the requested format." };

  const { state } = record;
  const correct = gradeQuestion(question, attempt);
  const topicResult = state.topicSummary[question.topicId] ?? { attempted: 0, correct: 0 };
  record.state = {
    ...state,
    phase: "RESULT",
    question: null,
    revealedQuestion: revealedQuestion(question),
    result: { correct, answer: attempt.answer },
    runTotal: state.runTotal + 1,
    runCorrect: state.runCorrect + Number(correct),
    topicSummary: {
      ...state.topicSummary,
      [question.topicId]: { attempted: topicResult.attempted + 1, correct: topicResult.correct + Number(correct) },
    },
  };
  emit(record.state);
  return { ok: true as const };
};

export const soloNext = (sessionId: string, emit: EmitState) => {
  const record = sessions.get(sessionId);
  if (!record || record.state.phase !== "RESULT") return false;
  const next = record.questions[record.state.runTotal];
  record.state = {
    ...record.state,
    phase: next ? "QUESTION" : "COMPLETE",
    question: next ? publicQuestion(next) : null,
    revealedQuestion: null,
    result: null,
  };
  if (!next) sessions.delete(sessionId);
  emit(record.state);
  return true;
};

export const clearSolo = (sessionId: string) => sessions.delete(sessionId);
export const soloSessionCountForTests = () => sessions.size;
export const clearSoloForTests = () => sessions.clear();
