import type { Socket } from "socket.io";
import { z } from "zod";
import { gradeQuestion, isValidDraft, QuestionAttemptSchema, seededShuffle } from "../../../shared/domain.js";
import { publicQuestion, questionRepository, revealedQuestion } from "../services/question-bank.service.js";
import { waitingEntry } from "../services/queue.service.js";

const empty = z.strictObject({});

export const registerWarmups = (socket: Socket) => {
  socket.on("queue:warmup", (payload: unknown, ack: unknown) => {
    if (typeof ack !== "function") return;
    const entry = waitingEntry(socket.id);
    if (!empty.safeParse(payload).success || !entry || Date.now() - entry.queuedAt < 20_000)
      return ack({ error: "Warmup unavailable." });

    // One problem per waiting seat. Reserve the math pool even if two waiting players reconnect.
    const q = entry.warmupId
      ? questionRepository.get(entry.warmupId)
      : seededShuffle(questionRepository.list(), entry.queueToken).find((item) => !item.id.startsWith("q-beta-m-"));
    if (!q) return ack({ error: "No warmup available." });
    entry.warmupId = q.id;
    ack({ question: publicQuestion(q) });
  });

  socket.on("queue:answer", (payload: unknown, ack: unknown) => {
    if (typeof ack !== "function") return;
    const entry = waitingEntry(socket.id);
    const q = entry?.warmupId && questionRepository.get(entry.warmupId);
    const attempt = QuestionAttemptSchema.safeParse(payload);
    if (!q || !attempt.success || attempt.data.questionId !== q.id || !isValidDraft(q, attempt.data.answer))
      return ack({ error: "Check your answer or queue status." });
    ack({ correct: gradeQuestion(q, attempt.data), revealedQuestion: revealedQuestion(q) });
  });
};
