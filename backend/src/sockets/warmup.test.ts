import assert from "node:assert/strict";
import test from "node:test";
import type { Socket } from "socket.io";
import { registerWarmups } from "./warmup.js";
import { clearQueueForTests, dequeue, enqueue } from "../services/queue.service.js";
import { selectDuel } from "../services/pilot.js";
import { questionRepository } from "../services/question-bank.service.js";

test("warmup belongs to a waiting seat, is stable across requests, and cannot reveal duel content", () => {
  try {
    const handlers = new Map<string, (data: unknown, ack: (value: any) => void) => void>();
    const socket = {
      id: "warmup",
      on(event: string, fn: () => void) { handlers.set(event, fn); },
    } as unknown as Socket;
    registerWarmups(socket);
    function request(event: string, data: unknown) {
      const handle = handlers.get(event);
      assert.ok(handle, `no handler for ${event}`);
      let reply: any;
      handle(data, (value) => { reply = value; });
      return reply;
    }
    assert.ok(request("queue:warmup", {}).error);
    const entry = { socketId: socket.id, username: "Student", queuedAt: Date.now() };
    enqueue(entry);
    assert.ok(request("queue:warmup", {}).error);
    dequeue(socket.id);
    enqueue({ ...entry, queuedAt: Date.now() - 21_000 });
    const { question } = request("queue:warmup", {});
    assert.ok(question.id);
    assert.equal(question.explanation, undefined);
    assert.equal(request("queue:warmup", {}).question.id, question.id);
    const duel = selectDuel("paired", [question.id]);
    assert.equal(duel.length, 5);
    assert.ok(!duel.some((q) => q.id === question.id));
    assert.ok(request("queue:answer", { questionId: duel[0]!.id, answer: "1" }).error);
    const q = questionRepository.get(question.id)!;
    const answer = q.type === "multiple-choice" ? q.answer : q.type === "numeric" ? q.answer
      : q.type === "code-output" ? q.output.join("\n") : q.type === "short-answer" ? q.answers[0] : "";
    const response = request("queue:answer", { questionId: question.id, answer });
    assert.equal(response.correct, true);
    assert.equal(response.revealedQuestion.explanation, q.explanation);
    dequeue(socket.id);
    assert.ok(request("queue:answer", { questionId: question.id, answer }).error);
  } finally {
    clearQueueForTests();
  }
});
