import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createApp } from "./app.js";
import { SoloStartSchema } from "../../../shared/domain.js";
import { questionRepository } from "../services/question-bank.service.js";

test("solo runs accept up to ten questions", () => {
  const valid = (count: number) => SoloStartSchema.safeParse({ count, topicIds: ["recursion"] }).success;
  assert.equal(valid(10), true);
  assert.equal(valid(11), false);
});

const listen = async (app: ReturnType<typeof createApp>) => {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not start");
  return { server, base: `http://127.0.0.1:${address.port}` };
};

test("health and readiness expose state without configuration details", async () => {
  const { server, base } = await listen(
    createApp({
      frontendOrigins: ["https://arena.example"],
      runtimeConfig: { frontendOrigins: ["https://arena.example"], trustProxy: true, isProduction: true },
      persistence: { configured: false, mode: "in-memory-fallback", ready: true },
    }),
  );
  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });
    const readiness = await fetch(`${base}/readyz`);
    assert.equal(readiness.status, 200);
    assert.deepEqual(await readiness.json(), {
      status: "ready",
      liveness: { status: "ok" },
      questionBank: { status: "ready", mode: "in-memory-fallback", publishedQuestions: 50 },
      persistence: { status: "fallback", configured: false, guestGameplay: true, outbox: "not-configured" },
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test("readiness rejects a partial playable question bank", async () => {
  const { server, base } = await listen(
    createApp({
      runtimeConfig: { frontendOrigins: ["https://arena.example"], trustProxy: true, isProduction: true },
      questionBank: { ready: false, mode: "supabase", publishedQuestions: 4 },
      persistence: {
        configured: true,
        mode: "supabase",
        ready: true,
        outbox: "ready",
      },
    }),
  );
  try {
    const response = await fetch(`${base}/readyz`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      status: "not_ready",
      liveness: { status: "ok" },
      questionBank: { status: "unavailable", mode: "supabase", publishedQuestions: 4 },
      persistence: { status: "configured", configured: true, guestGameplay: true, outbox: "ready" },
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test("readiness reports a degraded outbox without hiding a live question bank", async () => {
  const { server, base } = await listen(
    createApp({
      questionBank: { ready: true, mode: "supabase", publishedQuestions: 5 },
      persistence: {
        configured: true,
        mode: "supabase",
        ready: true,
        outbox: "degraded",
      },
    }),
  );
  try {
    const response = await fetch(`${base}/readyz`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      status: "not_ready",
      liveness: { status: "ok" },
      questionBank: { status: "ready", mode: "supabase", publishedQuestions: 5 },
      persistence: { status: "configured", configured: true, guestGameplay: true, outbox: "degraded" },
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test("readiness waits for configured outbox startup replay", async () => {
  const { server, base } = await listen(
    createApp({
      runtimeConfig: { frontendOrigins: ["https://arena.example"], trustProxy: true, isProduction: true },
      questionBank: { ready: true, mode: "supabase", publishedQuestions: 5 },
      persistence: {
        configured: true,
        mode: "supabase",
        ready: true,
        outbox: "ready",
        readiness: () => ({ status: "starting" as const }),
      },
    }),
  );
  try {
    const response = await fetch(`${base}/readyz`);
    const body = (await response.json()) as { status: string; persistence: { outbox: string } };
    assert.equal(response.status, 503);
    assert.equal(body.status, "not_ready");
    assert.equal(body.persistence.outbox, "starting");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test("security headers and exact CORS allowlist are applied", async () => {
  const { server, base } = await listen(createApp({ frontendOrigins: ["https://arena.example"] }));
  try {
    const allowed = await fetch(`${base}/api/topics`, { headers: { Origin: "https://arena.example" } });
    const { topics } = await allowed.json();
    for (const topic of topics) assert.equal(topic.questionCount, questionRepository.list([topic.id]).length);
    assert.equal(allowed.headers.get("access-control-allow-origin"), "https://arena.example");
    assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");
    assert.equal(allowed.headers.get("x-frame-options"), "DENY");
    assert.equal(
      allowed.headers.get("content-security-policy"),
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    const denied = await fetch(`${base}/api/topics`, { headers: { Origin: "https://evil.example" } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
    const oversized = await fetch(`${base}/api/unknown`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "x".repeat(20_000) }),
    });
    assert.equal(oversized.status, 413);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});
