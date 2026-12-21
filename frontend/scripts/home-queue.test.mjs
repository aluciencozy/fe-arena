import { after, before, test } from "node:test";
import { chromium, expect } from "@playwright/test";

const origin = process.env.HOME_TEST_ORIGIN ?? "http://localhost:5173";
const wait = { timeout: 2500 };
const testTimeout = { timeout: 10_000 };
const question = {
  id: "warmup",
  type: "numeric",
  topicId: "arrays-memory",
  difficulty: "core",
  prompt: "What integer is stored?",
};
const revealedQuestion = {
  ...question,
  answer: 0,
  explanation: "The assignment stores zero.",
  assumptions: [],
  provenance: { source: "https://www.cs.ucf.edu/registration/exm/", note: "Original warmup" },
};

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
});
after(async () => browser?.close());

const openHome = async (t, { noWorker = false, fillName = true } = {}) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  if (noWorker) await page.addInitScript(() => { window.Worker = undefined; });
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page.route(/\/src\/pages\/Solo\.tsx(?:\?|$)/, (route) => route.fulfill({
    contentType: "application/javascript",
    body: "export default function Solo() { return null; }",
  }));
  await page.route(/\/src\/lib\/c-runner\.ts(?:\?|$)/, (route) => route.fulfill({
    contentType: "application/javascript",
    body: `
      export const prewarmCWorker = async () => {};
      export const getCPrewarmStatus = () => ({ phase: "idle" });
      export const runCInWorker = async () => {};
    `,
  }));
  await page.route(/\/src\/lib\/socket\.ts(?:\?|$)/, (route) => route.fulfill({
    contentType: "application/javascript",
    body: `
      const events = new Map();
      const sent = [];
      const acks = [];
      const deliver = (event, payload) => events.get(event)?.forEach((handler) => handler(payload));
      const emit = (event, payload, callback) => {
        sent.push({ event, payload });
        if (callback) acks.push({ event, callback });
      };
      export const socket = {
        connected: true,
        on(event, handler) {
          if (!events.has(event)) events.set(event, new Set());
          events.get(event).add(handler);
        },
        off(event, handler) { events.get(event)?.delete(handler); },
        emit,
        timeout(milliseconds) {
          return { emit(event, payload, callback) {
            const timeout = setTimeout(() => callback(new Error("timed out")), milliseconds);
            emit(event, payload, (reply) => {
              clearTimeout(timeout);
              callback(null, reply);
            });
          } };
        },
      };
      export const socketUrl = "http://localhost:3001";
      export const connectSocket = () => {};
      export const scheduleSocketDisconnect = () => {};
      export const setSocketAccessToken = () => {};
      window.homeHarness = {
        sent, deliver,
        reply(event, reply) {
          const index = acks.findIndex((ack) => ack.event === event);
          acks.splice(index, 1)[0].callback(reply);
        },
      };
    `,
  }));
  await page.goto(origin);
  if (fillName) await page.getByRole("textbox", { name: "guest name" }).fill("QueueGuest", wait);
  return page;
};

const send = (page, event, payload) =>
  page.evaluate(({ event, payload }) => window.homeHarness.deliver(event, payload), { event, payload });
const reply = (page, event, payload) =>
  page.evaluate(({ event, payload }) => window.homeHarness.reply(event, payload), { event, payload });
const watch = async (page, event) =>
  (await page.evaluate(() => window.homeHarness.sent)).filter((item) => item.event === event);
const enterQueue = (page) => page.getByRole("button", { name: "public queue" }).click(wait);
const waiting = (page, token = "entry", elapsed = 0) =>
  page.evaluate(({ token, elapsed }) => window.homeHarness.deliver("queue:state", {
    status: "waiting", queueToken: token, expiresAt: Date.now() + 300_000 - elapsed,
  }), { token, elapsed });
const offer = (page) => page.getByRole("button", { name: "Try a warmup" });
const sendSeat = (page) => send(page, "queue:seat", {
  roomId: "WARMUP", seatId: "queue-seat", reconnectToken: "queue-reconnect",
});

test("failed readiness carries the warmup token through a page reload and requeue", testTimeout, async (t) => {
  const page = await openHome(t);
  await enterQueue(page);
  await waiting(page, "original");
  await sendSeat(page);
  await expect(page.getByRole("button", { name: "Leave room" })).toBeVisible(wait);
  await send(page, "room:reconnect-failed", { message: "Pair cancelled" });
  await expect(page.getByText("Pair cancelled")).toBeVisible(wait);
  await page.goto(origin);
  await enterQueue(page);
  expect((await watch(page, "queue:join"))[0].payload).toEqual({ username: "QueueGuest", queueToken: "original" });
});

test("empty queue entry returns keyboard focus to the guest name", testTimeout, async (t) => {
  const page = await openHome(t, { fillName: false });
  await enterQueue(page);
  await expect(page.getByLabel("Guest name")).toBeFocused(wait);
});

test("home groups guest actions in view with one validation message after interaction", testTimeout, async (t) => {
  const page = await openHome(t, { fillName: false });
  await expect(page.getByRole("heading", { name: "Foundation Exam practice" })).toBeVisible(wait);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByText(/enter a guest name|choose a guest name/i)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "guest name" })).toBeInViewport(wait);
  await expect(page.getByRole("button", { name: "public queue" })).toBeInViewport(wait);
  await expect(page.getByRole("button", { name: "create private room" })).toBeInViewport(wait);
  await expect(page.getByRole("button", { name: "join private room" })).toBeInViewport(wait);
  await enterQueue(page);
  await expect(page.getByText("Choose a guest name first.")).toHaveCount(1);
  await page.getByRole("textbox", { name: "room code" }).fill("abc123", wait);
  await page.getByRole("button", { name: "join private room" }).click(wait);
  await expect(page).toHaveURL(`${origin}/room/ABC123`, wait);
  await expect(page.getByRole("textbox", { name: "guest name" })).toBeVisible(wait);
});

test("public queue joins without the browser compiler and private rooms use five quiz rounds", testTimeout, async (t) => {
  const page = await openHome(t, { noWorker: true });
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toEqual([
    { event: "queue:join", payload: { username: "QueueGuest" } },
  ]);
  await waiting(page);
  await page.getByRole("button", { name: "leave queue" }).click(wait);
  await expect.poll(() => watch(page, "queue:leave"), wait).toHaveLength(1);
  await page.getByRole("button", { name: "create private room" }).click(wait);
  await expect.poll(async () => (await watch(page, "room:create-private"))[0]?.payload.config.roundCount, wait).toBe(5);
  await expect.poll(async () => (await watch(page, "room:create-private"))[0]?.payload.config.includeCoding, wait)
    .toBeUndefined();
  await expect(page.getByText("question timer")).toHaveCount(0);
});

test("optional warmup starts after twenty seconds and keeps its review until the queue seats the player", testTimeout, async (t) => {
  const page = await openHome(t);
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toHaveLength(1);
  await waiting(page, "entry", 10_000);
  await expect(page.getByText("4:50 left")).toBeVisible(wait);
  await page.clock.runFor(9_999);
  await expect(offer(page)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(offer(page)).toBeVisible(wait);
  await expect.poll(() => watch(page, "queue:warmup"), wait).toHaveLength(0);
  await offer(page).click(wait);
  await expect.poll(() => watch(page, "queue:warmup"), wait).toEqual([{ event: "queue:warmup", payload: {} }]);
  await reply(page, "queue:warmup", { question });
  await page.getByRole("textbox", { name: "Your answer" }).fill("0", wait);
  await page.getByRole("button", { name: "Check answer" }).click(wait);
  await expect.poll(() => watch(page, "queue:answer"), wait).toEqual([
    { event: "queue:answer", payload: { questionId: question.id, answer: 0 } },
  ]);
  await reply(page, "queue:answer", { correct: false, revealedQuestion });
  await expect(page.getByText("The assignment stores zero.")).toBeVisible(wait);
  await expect(offer(page)).toHaveCount(0);
  await send(page, "queue:matched", { roomId: "WARMUP" });
  await expect(page.getByText("The assignment stores zero.")).toBeVisible(wait);
  await expect.poll(() => watch(page, "queue:leave"), wait).toHaveLength(0);
  await sendSeat(page);
  await expect(page).toHaveURL(`${origin}/room/WARMUP`, wait);
  await expect.poll(() => watch(page, "match:ready"), wait).toHaveLength(0);
});

test("late warmup replies cannot reopen a queue that the player left or was seated from", testTimeout, async (t) => {
  const page = await openHome(t);
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toHaveLength(1);
  await waiting(page, "first", 20_000);
  await offer(page).click(wait);
  await page.getByRole("button", { name: "leave queue" }).click(wait);
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toHaveLength(2);
  await waiting(page, "second", 20_000);
  await reply(page, "queue:warmup", { question });
  await expect(offer(page)).toBeVisible(wait);
  await offer(page).click(wait);
  await reply(page, "queue:warmup", { question });
  await page.getByRole("textbox", { name: "Your answer" }).fill("0", wait);
  await page.getByRole("button", { name: "Check answer" }).click(wait);
  await sendSeat(page);
  await reply(page, "queue:answer", { correct: true, revealedQuestion });
  await expect(page).toHaveURL(`${origin}/room/WARMUP`, wait);
  await expect(page.getByText(revealedQuestion.explanation)).toHaveCount(0);
});

test("a delayed cancellation does not cancel a subsequent queue entry", testTimeout, async (t) => {
  const page = await openHome(t);
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toHaveLength(1);
  await waiting(page, "first");
  await page.getByRole("button", { name: "leave queue" }).click(wait);
  await enterQueue(page);
  await expect.poll(() => watch(page, "queue:join"), wait).toHaveLength(2);
  await send(page, "queue:state", { status: "cancelled" });
  await waiting(page, "second", 20_000);
  await expect(offer(page)).toBeVisible(wait);
});
