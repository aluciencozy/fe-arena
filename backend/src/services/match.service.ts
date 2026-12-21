import { createHash, randomUUID } from "node:crypto";
import {
  calculateScore,
  gradeQuestion,
  isValidDraft,
  PAUSE_SECONDS,
  REVEAL_SECONDS,
  TOPICS,
  emptyTopicPerformance,
  type TopicPerformance,
  type MatchConfig,
  type MatchPhase,
  type PublicQuestion,
  type QuestionAttempt,
  type Question,
  type RevealedQuestion,
  type ScoreBreakdown,
  type CodingProgress,
  QuestionAttemptSchema,
} from "../../../shared/domain.js";
import { publicQuestion, revealedQuestion } from "./question-bank.service.js";
import { selectDuel } from "./pilot.js";
import { closeRoomForNewGuests, getMetadata, getSeats, type RoomMetadata } from "./room.service.js";
import { InMemoryMatchRepository } from "../persistence/in-memory-match.repository.js";
import {
  PERSISTENCE_SCHEMA_VERSION,
  QUESTION_BANK_VERSION,
  type MatchRepository,
  type TerminalMatchSnapshot,
} from "../persistence/match.repository.js";

export type SubmissionPublic = {
  submitted: boolean;
  correct: boolean | null;
  score: ScoreBreakdown | null;
  answer: QuestionAttempt["answer"] | null;
};
export type RoundHistory = { round: number; question: RevealedQuestion; submissions: Record<string, SubmissionPublic> };
type OwnDraft = { answer: QuestionAttempt["answer"]; revision: number };
export type MatchPublicState = {
  roomId: string;
  source: RoomMetadata["source"];
  phase: MatchPhase;
  config: MatchConfig;
  roundIndex: number;
  totalRounds: number;
  question: PublicQuestion | null;
  revealedQuestion: RevealedQuestion | null;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  countdownEndsAt: number | null;
  revealStartedAt: number | null;
  revealEndsAt: number | null;
  revealSkips: Record<string, boolean>;
  rematchRequests: Record<string, boolean>;
  pause: { seatName: string; expiresAt: number } | null;
  ready: Record<string, boolean>;
  codingReady: Record<string, boolean>;
  codingProgress: Record<string, CodingProgress>;
  submissions: Record<string, SubmissionPublic>;
  ownDraft: OwnDraft | null;
  scores: Record<string, { total: number; correct: number; responseMs: number }>;
  topicSummary: Record<string, TopicPerformance>;
  winnerSeatId: string | null;
  endReason: "completed" | "forfeit" | "abandoned" | "expired" | null;
  history: RoundHistory[];
};

type MatchEvents = {
  emit: (snapshotFor: (seatId: string) => MatchPublicState, onlySeatId?: string) => void;
  message: (text: string) => void;
};
type MatchRecord = {
  state: Omit<MatchPublicState, "ownDraft" | "codingReady" | "codingProgress">;
  matchId: string;
  idempotencyKey: string;
  startedAt: number;
  questions: Question[];
  playedQuestionIds: Set<string>;
  drafts: Map<string, OwnDraft>;
  roundResponseMs: Record<number, Record<string, number>>;
  terminalPersistence: "idle" | "pending" | "persisted";
  timer: ReturnType<typeof setTimeout> | undefined;
  pausedFrom: Exclude<MatchPhase, "PAUSED"> | null;
  pausedAt: number | null;
};
const matches = new Map<string, MatchRecord>();
let matchRepository: MatchRepository = new InMemoryMatchRepository();
const pendingPersistence = new Set<Promise<unknown>>();

export const setMatchRepository = (repository: MatchRepository) => {
  matchRepository = repository;
};
export const waitForMatchPersistenceForTests = async () => {
  while (pendingPersistence.size) await Promise.all([...pendingPersistence]);
};

const emptySubmission = (): SubmissionPublic => ({ submitted: false, correct: null, score: null, answer: null });
const seatIds = (roomId: string) => getSeats(roomId).map((seat) => seat.seatId);
const makeScores = (roomId: string) =>
  Object.fromEntries(getSeats(roomId).map((seat) => [seat.seatId, { total: 0, correct: 0, responseMs: 0 }]));
const makeReady = (roomId: string) => Object.fromEntries(getSeats(roomId).map((seat) => [seat.seatId, false]));
const makeSubmissions = (roomId: string) =>
  Object.fromEntries(getSeats(roomId).map((seat) => [seat.seatId, emptySubmission()]));
const makeRevealSkips = (roomId: string) => Object.fromEntries(getSeats(roomId).map((seat) => [seat.seatId, false]));
const makeRematchRequests = (roomId: string) =>
  Object.fromEntries(getSeats(roomId).map((seat) => [seat.seatId, false]));
const makeTopicSummary = (): Record<string, TopicPerformance> =>
  Object.fromEntries(TOPICS.map((topic) => [topic.id, emptyTopicPerformance()]));

const clearTimer = (record: MatchRecord) => {
  if (record.timer) clearTimeout(record.timer);
  record.timer = undefined;
};
const syncSeats = (record: MatchRecord) => {
  const ids = new Set(seatIds(record.state.roomId));
  for (const id of Object.keys(record.state.ready)) if (!ids.has(id)) delete record.state.ready[id];
  for (const id of Object.keys(record.state.rematchRequests)) if (!ids.has(id)) delete record.state.rematchRequests[id];
  for (const id of Object.keys(record.state.scores)) if (!ids.has(id)) delete record.state.scores[id];
  for (const id of Object.keys(record.state.submissions)) if (!ids.has(id)) delete record.state.submissions[id];
  for (const id of ids) {
    record.state.ready[id] ??= false;
    record.state.rematchRequests[id] ??= false;
    record.state.scores[id] ??= { total: 0, correct: 0, responseMs: 0 };
    record.state.submissions[id] ??= emptySubmission();
  }
};
const ANSWER_VISIBLE_PHASES = new Set(["REVEAL", "RESULTS", "FORFEIT", "ABANDONED", "EXPIRED"]);
const publicSnapshot = (record: MatchRecord, seatId?: string): MatchPublicState => {
  const safeState: MatchPublicState = structuredClone({
    ...record.state,
    codingReady: {},
    codingProgress: {},
    ownDraft: null,
  });
  if (seatId && (safeState.phase === "QUESTION" || (safeState.phase === "PAUSED" && record.pausedFrom === "QUESTION")))
    safeState.ownDraft = structuredClone(record.drafts.get(seatId) ?? null);
  if (!ANSWER_VISIBLE_PHASES.has(safeState.phase) && record.pausedFrom !== "REVEAL") {
    safeState.revealedQuestion = null;
    safeState.history = [];
  }
  if (safeState.phase === "QUESTION" || (safeState.phase === "PAUSED" && record.pausedFrom === "QUESTION")) {
    for (const submission of Object.values(safeState.submissions)) {
      submission.correct = null;
      submission.score = null;
      submission.answer = null;
    }
  }
  return safeState;
};
const emit = (record: MatchRecord, events: MatchEvents, onlySeatId?: string) =>
  events.emit((seatId) => publicSnapshot(record, seatId), onlySeatId);
const guestSessionOwner = (reconnectToken: string) => createHash("sha256").update(reconnectToken).digest("hex");
const terminalSnapshot = (record: MatchRecord): TerminalMatchSnapshot | undefined => {
  const endReason = record.state.endReason;
  if (!endReason) return undefined;
  const terminalOutcome = endReason === "completed" && record.state.winnerSeatId === null ? "draw" : endReason;
  const players = getSeats(record.state.roomId).map((seat) => {
    const score = record.state.scores[seat.seatId] ?? { total: 0, correct: 0, responseMs: 0 };
    return {
      seatId: seat.seatId,
      guestSessionOwner: guestSessionOwner(seat.reconnectToken),
      ...(seat.authUserId ? { authUserId: seat.authUserId } : {}),
      username: seat.name,
      scoreTotal: score.total,
      correctCount: score.correct,
      responseMsTotal: score.responseMs,
      isWinner: record.state.winnerSeatId === seat.seatId,
    };
  });
  const rounds = record.state.history.map((round) => {
    const responseMs = record.roundResponseMs[round.round - 1] ?? {};
    return {
      roundNumber: round.round,
      questionId: round.question.id,
      topicId: round.question.topicId,
      questionBankVersion: QUESTION_BANK_VERSION,
      correctness: Object.fromEntries(
        Object.entries(round.submissions).map(([seatId, submission]) => [seatId, submission.correct]),
      ),
      responseMs: Object.fromEntries(players.map((player) => [player.seatId, responseMs[player.seatId] ?? null])),
      score: Object.fromEntries(
        players.map((player) => [player.seatId, round.submissions[player.seatId]?.score?.total ?? null]),
      ),
    };
  });
  return {
    matchId: record.matchId,
    idempotencyKey: record.idempotencyKey,
    mode: "1v1",
    source: record.state.source,
    terminalOutcome,
    winnerSeatId: record.state.winnerSeatId,
    config: record.state.config,
    questionBankVersion: QUESTION_BANK_VERSION,
    schemaVersion: PERSISTENCE_SCHEMA_VERSION,
    questionIds: record.questions.map((question) => question.id),
    startedAt: new Date(record.startedAt).toISOString(),
    finishedAt: new Date().toISOString(),
    players,
    rounds,
  };
};
const persistTerminal = (record: MatchRecord) => {
  if (record.terminalPersistence !== "idle") return;
  const snapshot = terminalSnapshot(record);
  if (!snapshot) return;
  record.terminalPersistence = "pending";
  const repository = matchRepository;
  const pending = repository.persistTerminalMatch(snapshot).then(
    () => {
      if (record.matchId === snapshot.matchId) record.terminalPersistence = "persisted";
    },
    () => {
      if (record.matchId === snapshot.matchId) record.terminalPersistence = "idle";
    },
  );
  pendingPersistence.add(pending);
  void pending.finally(() => pendingPersistence.delete(pending));
};

export const ensureMatch = (roomId: string, avoid: readonly string[] = []) => {
  const existing = matches.get(roomId);
  if (existing) {
    if (["LOBBY", "SETUP", "READY", "REMATCH"].includes(existing.state.phase)) syncSeats(existing);
    return publicSnapshot(existing);
  }
  const metadata = getMetadata(roomId);
  if (!metadata) return undefined;
  const config = metadata.config;
  const state: MatchRecord["state"] = {
    roomId,
    source: metadata.source,
    phase: "LOBBY",
    config,
    roundIndex: 0,
    totalRounds: config.roundCount,
    question: null,
    revealedQuestion: null,
    questionStartedAt: null,
    questionEndsAt: null,
    countdownEndsAt: null,
    revealStartedAt: null,
    revealEndsAt: null,
    revealSkips: makeRevealSkips(roomId),
    rematchRequests: makeRematchRequests(roomId),
    pause: null,
    ready: makeReady(roomId),
    submissions: makeSubmissions(roomId),
    scores: makeScores(roomId),
    topicSummary: makeTopicSummary(),
    winnerSeatId: null,
    endReason: null,
    history: [],
  };
  const matchId = randomUUID();
  const record: MatchRecord = {
    state,
    matchId,
    idempotencyKey: matchId,
    startedAt: Date.now(),
    questions: selectDuel(`${roomId}:${metadata.hostSeatId}`, avoid),
    playedQuestionIds: new Set(),
    drafts: new Map(),
    roundResponseMs: {},
    terminalPersistence: "idle",
    timer: undefined,
    pausedFrom: null,
    pausedAt: null,
  };
  matches.set(roomId, record);
  return publicSnapshot(record);
};

const questionFor = (record: MatchRecord) => record.questions[record.state.roundIndex];
const questionTimerMs = (record: MatchRecord, question: Question) =>
  (question.seconds ?? record.state.config.questionTimerSeconds) * 1000;
const startCountdown = (roomId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  if (!record) return;
  clearTimer(record);
  const now = Date.now();
  record.state.phase = "COUNTDOWN";
  record.state.countdownEndsAt = now + 3000;
  record.state.question = null;
  record.state.submissions = makeSubmissions(roomId);
  record.drafts.clear();
  record.state.revealedQuestion = null;
  record.state.revealStartedAt = null;
  record.state.revealEndsAt = null;
  record.state.revealSkips = makeRevealSkips(roomId);
  emit(record, events);
  record.timer = setTimeout(() => startQuestion(roomId, events), 3000);
};
const startQuestion = (roomId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  const question = record && questionFor(record);
  if (!record || !question || record.state.phase !== "COUNTDOWN") return;
  clearTimer(record);
  const now = Date.now();
  const duration = questionTimerMs(record, question);
  record.playedQuestionIds.add(question.id);
  record.state.phase = "QUESTION";
  record.state.countdownEndsAt = null;
  record.state.question = publicQuestion(question);
  record.state.revealedQuestion = null;
  record.state.revealStartedAt = null;
  record.state.revealEndsAt = null;
  record.state.revealSkips = makeRevealSkips(roomId);
  record.state.questionStartedAt = now;
  record.state.questionEndsAt = now + duration;
  emit(record, events);
  record.timer = setTimeout(() => revealRound(roomId, events, true), duration);
};

const advanceOrFinish = (roomId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  if (!record) return;
  if (record.state.roundIndex + 1 >= record.state.totalRounds) {
    clearTimer(record);
    record.state.phase = "RESULTS";
    record.state.question = null;
    record.state.questionStartedAt = null;
    record.state.questionEndsAt = null;
    record.state.countdownEndsAt = null;
    record.state.revealStartedAt = null;
    record.state.revealEndsAt = null;
    record.state.revealSkips = makeRevealSkips(roomId);
    const [left, right] = Object.entries(record.state.scores);
    record.state.winnerSeatId =
      left && right && left[1].total !== right[1].total ? (left[1].total > right[1].total ? left[0] : right[0]) : null;
    record.state.endReason = "completed";
    closeRoomForNewGuests(roomId);
    persistTerminal(record);
    emit(record, events);
    return;
  }
  record.state.roundIndex += 1;
  record.state.revealedQuestion = null;
  startCountdown(roomId, events);
};

const finalizeRound = (
  record: MatchRecord,
  question: Question,
  timedOut: boolean,
) => {
  const round = record.state.roundIndex + 1;
  const duration = questionTimerMs(record, question);
  const roundTiming = record.roundResponseMs[record.state.roundIndex] ?? {};
  for (const [seatId, submission] of Object.entries(record.state.submissions)) {
    if (timedOut && !submission.submitted) {
      const savedAnswer = record.drafts.get(seatId)?.answer;
      submission.answer = savedAnswer === "" ? null : savedAnswer ?? null;
      submission.submitted = submission.answer !== null;
      if (submission.submitted) roundTiming[seatId] = duration;
    }
    const correct = submission.answer !== null && gradeQuestion(question, {
      questionId: question.id, answer: submission.answer,
    });
    const elapsed = roundTiming[seatId] ?? 0;
    const score = calculateScore(correct, elapsed, duration);
    submission.correct = correct;
    submission.score = score;
    const current = record.state.scores[seatId]!;
    current.total += score.total;
    current.correct += Number(correct);
    current.responseMs += elapsed;
  }
  record.roundResponseMs[record.state.roundIndex] = roundTiming;
  const revealed = revealedQuestion(question);
  record.state.history.push({ round, question: revealed, submissions: structuredClone(record.state.submissions) });
  const summary = record.state.topicSummary[question.topicId] ?? emptyTopicPerformance();
  const attempts = Object.values(record.state.submissions);
  const attempted = attempts.length;
  const correct = attempts.filter((submission) => submission.correct === true).length;
  const score = attempts.reduce((total, submission) => total + (submission.score?.total ?? 0), 0);
  const responseMs = Object.values(record.roundResponseMs[record.state.roundIndex] ?? {}).reduce(
    (total, value) => total + value,
    0,
  );
  const totalAttempted = summary.attempted + attempted;
  record.state.topicSummary[question.topicId] = {
    attempted: totalAttempted,
    correct: summary.correct + correct,
    incorrect: summary.incorrect + attempted - correct,
    accuracy: totalAttempted ? (summary.correct + correct) / totalAttempted : 0,
    score: summary.score + score,
    responseMs: summary.responseMs + responseMs,
  };
  return revealed;
};

const revealRound = (roomId: string, events: MatchEvents, timedOut = false) => {
  const record = matches.get(roomId);
  const question = record && questionFor(record);
  if (!record || !question || record.state.phase !== "QUESTION") return;
  clearTimer(record);
  const revealed = finalizeRound(record, question, timedOut);
  record.state.phase = "REVEAL";
  record.state.question = null;
  record.state.revealedQuestion = revealed;
  record.state.questionStartedAt = null;
  record.state.questionEndsAt = null;
  record.state.countdownEndsAt = null;
  const now = Date.now();
  record.state.revealStartedAt = now;
  record.state.revealEndsAt = now + REVEAL_SECONDS * 1000;
  record.state.revealSkips = makeRevealSkips(roomId);
  emit(record, events);
  record.timer = setTimeout(() => advanceOrFinish(roomId, events), REVEAL_SECONDS * 1000);
};

const allSubmitted = (record: MatchRecord) =>
  seatIds(record.state.roomId).length === 2 &&
  Object.values(record.state.submissions).every((submission) => submission.submitted);

export const skipReveal = (roomId: string, seatId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  if (!record || record.state.phase !== "REVEAL") return { ok: false as const, error: "Reveal is not active." };
  if ((record.state.revealEndsAt ?? 0) <= Date.now()) {
    advanceOrFinish(roomId, events);
    return { ok: false as const, error: "Reveal has ended." };
  }
  if (!seatIds(roomId).includes(seatId)) return { ok: false as const, error: "You are not seated in this match." };
  if (record.state.revealSkips[seatId]) return { ok: false as const, error: "You already skipped this reveal." };
  record.state.revealSkips[seatId] = true;
  if (seatIds(roomId).length === 2 && seatIds(roomId).every((id) => record.state.revealSkips[id]))
    advanceOrFinish(roomId, events);
  else emit(record, events);
  return { ok: true as const };
};

export const toggleReady = (roomId: string, seatId: string, events: MatchEvents) => {
  const record = matches.get(roomId) ?? (ensureMatch(roomId) && matches.get(roomId));
  if (!record) return { ok: false as const, error: "Match not found." };
  if (!(
    record.state.phase === "LOBBY" ||
    record.state.phase === "SETUP" ||
    record.state.phase === "READY" ||
    record.state.phase === "REMATCH"
  ))
    return { ok: false as const, error: "Ready status is locked right now." };
  const seats = getSeats(roomId);
  if (seats.length !== 2 || seats.some((seat) => !seat.connected))
    return { ok: false as const, error: "Waiting for both guests to connect." };
  if (record.questions.length !== record.state.config.roundCount)
    return { ok: false as const, error: "There are not enough reviewed questions for this match." };
  if (!seatIds(roomId).includes(seatId)) return { ok: false as const, error: "You are not seated in this match." };
  record.state.ready[seatId] = !record.state.ready[seatId];
  record.state.phase = "READY";
  const started = seats.every(({ seatId }) => record.state.ready[seatId]);
  if (started) {
    record.state.roundIndex = 0;
    record.state.history = [];
    record.state.scores = makeScores(roomId);
    record.state.topicSummary = makeTopicSummary();
    record.state.revealSkips = makeRevealSkips(roomId);
    record.roundResponseMs = {};
    record.terminalPersistence = "idle";
    record.state.winnerSeatId = null;
    record.state.endReason = null;
    startCountdown(roomId, events);
  } else emit(record, events);
  return { ok: true as const, started };
};

const answerContext = (roomId: string, seatId: string, questionId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  const question = record && questionFor(record);
  if (!record || !question || record.state.phase !== "QUESTION")
    return { ok: false as const, error: "Answers are not being accepted right now." };
  const submission = record.state.submissions[seatId];
  if (!submission) return { ok: false as const, error: "You are not seated in this match." };
  if (record.state.questionEndsAt !== null && record.state.questionEndsAt <= Date.now()) {
    revealRound(roomId, events, true);
    return { ok: false as const, error: "Question time has expired." };
  }
  if (questionId !== question.id) return { ok: false as const, error: "That question is no longer active." };
  if (submission.submitted) return { ok: false as const, error: "Your answer is already locked for this question." };
  return { ok: true as const, record, question, submission };
};

export const saveDraft = (
  roomId: string, seatId: string, update: QuestionAttempt & { revision: number }, events: MatchEvents,
) => {
  const context = answerContext(roomId, seatId, update.questionId, events);
  if (!context.ok) return context;
  const { record, question } = context;
  if (update.revision <= (record.drafts.get(seatId)?.revision ?? 0)) return { ok: true as const };
  const answer = isValidDraft(question, update.answer) ? structuredClone(update.answer) : "";
  record.drafts.set(seatId, { answer, revision: update.revision });
  emit(record, events, seatId);
  return { ok: true as const };
};

export const submitAnswer = (roomId: string, seatId: string, attempt: QuestionAttempt, events: MatchEvents) => {
  const context = answerContext(roomId, seatId, attempt.questionId, events);
  if (!context.ok) return context;
  const { record, question, submission } = context;
  const parsed = QuestionAttemptSchema.safeParse(attempt);
  if (!parsed.success || !isValidDraft(question, parsed.data.answer))
    return { ok: false as const, error: "Enter an answer in the required format before locking it." };
  const elapsedMs = Math.max(0, Date.now() - (record.state.questionStartedAt ?? Date.now()));
  submission.submitted = true;
  submission.answer = structuredClone(parsed.data.answer);
  record.drafts.set(seatId, { answer: parsed.data.answer, revision: record.drafts.get(seatId)?.revision ?? 1 });
  const roundTiming = record.roundResponseMs[record.state.roundIndex] ?? {};
  roundTiming[seatId] = elapsedMs;
  record.roundResponseMs[record.state.roundIndex] = roundTiming;
  if (allSubmitted(record)) revealRound(roomId, events);
  else emit(record, events);
  return { ok: true as const };
};

export const requestRematch = (roomId: string, seatId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  if (!record || !["RESULTS", "FORFEIT", "ABANDONED", "EXPIRED"].includes(record.state.phase))
    return { ok: false as const, error: "Rematch is only available after a completed match." };
  if (!seatIds(roomId).includes(seatId) || getSeats(roomId).length !== 2)
    return { ok: false as const, error: "Both guest seats are required for a rematch." };
  if (record.state.rematchRequests[seatId]) {
    emit(record, events);
    return { ok: true as const };
  }
  record.state.rematchRequests[seatId] = true;
  const seats = seatIds(roomId);
  if (!seats.every((id) => record.state.rematchRequests[id])) {
    emit(record, events);
    return { ok: true as const };
  }

  const seed = randomUUID();
  let questions = selectDuel(seed, [...record.playedQuestionIds]);
  // The selector's avoid list is soft. Overlap means there is no fully fresh duel left.
  const cycleExhausted = questions.some((question) => record.playedQuestionIds.has(question.id));
  if (cycleExhausted) questions = selectDuel(seed, record.questions.map((question) => question.id));
  if (questions.length !== record.state.config.roundCount) {
    record.state.rematchRequests = makeRematchRequests(roomId);
    emit(record, events);
    return { ok: false as const, error: "There are not enough reviewed questions for a rematch." };
  }
  if (cycleExhausted) record.playedQuestionIds.clear();
  record.questions = questions;
  record.drafts.clear();
  record.state.phase = "REMATCH";
  record.matchId = randomUUID();
  record.idempotencyKey = record.matchId;
  record.startedAt = Date.now();
  record.roundResponseMs = {};
  record.terminalPersistence = "idle";
  record.state.roundIndex = 0;
  record.state.totalRounds = record.state.config.roundCount;
  record.state.ready = makeReady(roomId);
  record.state.rematchRequests = makeRematchRequests(roomId);
  record.state.submissions = makeSubmissions(roomId);
  record.state.scores = makeScores(roomId);
  record.state.question = null;
  record.state.revealedQuestion = null;
  record.state.revealStartedAt = null;
  record.state.revealEndsAt = null;
  record.state.revealSkips = makeRevealSkips(roomId);
  record.state.topicSummary = makeTopicSummary();
  record.state.winnerSeatId = null;
  record.state.endReason = null;
  record.state.history = [];
  emit(record, events);
  return { ok: true as const };
};

export const leaveMatch = (
  roomId: string,
  leavingSeatId: string,
  reason: "forfeit" | "abandoned" | "expired",
  events: MatchEvents,
) => {
  const record = matches.get(roomId);
  if (!record) return;
  if (record.state.phase === "QUESTION" && (record.state.questionEndsAt ?? Infinity) <= Date.now())
    revealRound(roomId, events, true);
  clearTimer(record);
  const phase = record.state.phase === "PAUSED" ? record.pausedFrom : record.state.phase;
  if (phase === "QUESTION") record.state.submissions = makeSubmissions(roomId);
  record.drafts.clear();
  const winner = reason === "abandoned" ? null : (seatIds(roomId).find((id) => id !== leavingSeatId) ?? null);
  record.state.phase = reason === "forfeit" ? "FORFEIT" : reason === "expired" ? "EXPIRED" : "ABANDONED";
  record.state.winnerSeatId = winner;
  record.state.endReason = reason;
  closeRoomForNewGuests(roomId);
  persistTerminal(record);
  record.state.pause = null;
  record.state.question = null;
  record.state.revealedQuestion = null;
  record.state.questionStartedAt = null;
  record.state.questionEndsAt = null;
  record.state.countdownEndsAt = null;
  record.state.revealStartedAt = null;
  record.state.revealEndsAt = null;
  record.state.revealSkips = makeRevealSkips(roomId);
  record.pausedFrom = null;
  record.pausedAt = null;
  emit(record, events);
  events.message(
    winner
      ? `${winner === leavingSeatId ? "A guest" : "Your opponent"} left; the match is over.`
      : "The match ended because the room was abandoned.",
  );
};

export const pauseForDisconnect = (roomId: string, seatId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  const seat = getSeats(roomId).find((seat) => seat.seatId === seatId);
  if (!record || !seat) return false;
  if (record.state.phase === "QUESTION" && (record.state.questionEndsAt ?? Infinity) <= Date.now())
    revealRound(roomId, events, true);
  const phase = record?.state.phase;
  if (phase !== "COUNTDOWN" && phase !== "QUESTION" && phase !== "REVEAL") return false;
  clearTimer(record);
  record.pausedFrom = phase;
  record.pausedAt = Date.now();
  record.state.phase = "PAUSED";
  record.state.pause = { seatName: seat.name, expiresAt: seat.reconnectExpiresAt ?? Date.now() + PAUSE_SECONDS * 1000 };
  emit(record, events);
  events.message(`${seat.name} disconnected. Both guests are paused for ${PAUSE_SECONDS} seconds.`);
  return true;
};

export const resumeAfterReconnect = (roomId: string, events: MatchEvents) => {
  const record = matches.get(roomId);
  if (!record || record.state.phase !== "PAUSED" || !record.pausedFrom || record.pausedAt === null) return false;
  const missingSeat = getSeats(roomId).find((seat) => !seat.connected);
  if (missingSeat) {
    record.state.pause = {
      seatName: missingSeat.name,
      expiresAt: missingSeat.reconnectExpiresAt ?? record.state.pause!.expiresAt,
    };
    emit(record, events);
    return false;
  }
  const pausedMs = Math.max(0, Date.now() - record.pausedAt);
  if (record.state.questionStartedAt !== null) record.state.questionStartedAt += pausedMs;
  if (record.state.questionEndsAt !== null) record.state.questionEndsAt += pausedMs;
  if (record.state.countdownEndsAt !== null) record.state.countdownEndsAt += pausedMs;
  if (record.state.revealStartedAt !== null) record.state.revealStartedAt += pausedMs;
  if (record.state.revealEndsAt !== null) record.state.revealEndsAt += pausedMs;
  record.state.phase = record.pausedFrom;
  record.state.pause = null;
  const deadline =
    record.state.phase === "COUNTDOWN"
      ? record.state.countdownEndsAt
      : record.state.phase === "QUESTION"
        ? record.state.questionEndsAt
        : record.state.revealEndsAt;
  const remaining = (deadline ?? Date.now()) - Date.now();
  record.pausedFrom = null;
  record.pausedAt = null;
  const action =
    record.state.phase === "COUNTDOWN"
      ? () => startQuestion(roomId, events)
      : record.state.phase === "QUESTION"
        ? () => revealRound(roomId, events, true)
        : () => advanceOrFinish(roomId, events);
  record.timer = setTimeout(action, Math.max(0, remaining));
  emit(record, events);
  events.message("Guest reconnected. The match is live again.");
  return true;
};

export const getMatchState = (roomId: string, seatId?: string) => {
  const record = matches.get(roomId);
  return record ? publicSnapshot(record, seatId) : undefined;
};
export const clearMatch = (roomId: string) => {
  const record = matches.get(roomId);
  if (record) clearTimer(record);
  matches.delete(roomId);
};
export const clearMatchesForTests = () => {
  for (const record of matches.values()) clearTimer(record);
  matches.clear();
};
