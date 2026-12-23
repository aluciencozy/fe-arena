import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, expect } from "@playwright/test";

const origin = process.env.ROOM_TEST_ORIGIN ?? "http://localhost:5173";
const roomId = "ABC123";
const seatId = "self";
const requestLog = () => window.roomHarness.sent;
const testTimeout = { timeout: 5000 };
const timeout = { timeout: 1500 };
const officialSource = "https://www.cs.ucf.edu/registration/exm/";
const question = { id: "q-test", topicId: "arrays-memory", difficulty: "core", type: "numeric", prompt: "What integer is stored?" };
const config = { topicIds: ["arrays-memory"], roundCount: 5, questionTimerSeconds: 90, includeCoding: false };
const submissions = {
  self: { submitted: false, correct: null, score: null, answer: null },
  other: { submitted: false, correct: null, score: null, answer: null },
};
const snapshot = (overrides = {}) => ({
  roomId, source: "private", phase: "QUESTION", config, question, roundIndex: 0, totalRounds: 5,
  questionEndsAt: Date.now() + 60_000, ownDraft: null, submissions,
  ready: {}, codingReady: {}, revealSkips: {}, rematchRequests: {}, topicSummary: {},
  scores: { self: { total: 0, correct: 0 }, other: { total: 0, correct: 0 } }, history: [],
  ...overrides,
});

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
});
after(async () => browser?.close());

const openRoom = async (t, { name, width = 380 } = {}) => {
  const context = await browser.newContext({ viewport: { width, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  if (name) await page.addInitScript((name) => localStorage.setItem("fe-arena-guest-name", name), name);
  await page.route("**/src/lib/socket.ts", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `
      const events = new Map();
      const sent = [];
      const deliver = (event, payload) => events.get(event)?.forEach((handler) => handler(payload));
      export const socket = {
        connected: true,
        on(event, handler) {
          if (!events.has(event)) events.set(event, new Set());
          events.get(event).add(handler);
        },
        off(event, handler) { events.get(event)?.delete(handler); },
        emit(event, payload) { sent.push({ event, payload }); },
      };
      export const socketUrl = "http://localhost:3001";
      export const connectSocket = () => {};
      export const scheduleSocketDisconnect = () => {};
      export const setSocketAccessToken = () => {};
      window.roomHarness = {
        sent, deliver,
        disconnect() {
          socket.connected = false;
          deliver("disconnect");
        },
        reconnect() {
          this.disconnect();
          socket.connected = true;
          deliver("connect");
        },
      };
    `,
  }));
  await page.goto(`${origin}/room/${roomId}`);
  await page.waitForFunction(() => window.roomHarness);
  return page;
};

const send = (page, event, payload) =>
  page.evaluate(({ event, payload }) => window.roomHarness.deliver(event, payload), { event, payload });

const admit = async (page, state) => {
  await send(page, "room:session", { roomId, seatId, reconnectToken: "same-seat-token" });
  await send(page, "room:state", {
    metadata: { roomId, source: "private", hostSeatId: seatId, config },
    seats: [{ seatId, name: "One", connected: true }, { seatId: "other", name: "Two", connected: true }],
  });
  await send(page, "match:state", state);
};

test("refresh retries the same seat while the previous connection closes", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  await admit(page, snapshot());
  await page.evaluate(() => window.roomHarness.reconnect());
  await send(page, "room:reconnect-failed", { message: "That guest seat is connected elsewhere." });
  const request = { event: "room:reconnect", payload: { roomId, reconnectToken: "same-seat-token" } };
  await expect.poll(async () => (await page.evaluate(requestLog)).filter(x => x.event === request.event), timeout)
    .toEqual([request, request]);
  await admit(page, snapshot());
  await expect(page.getByRole("button", { name: "Lock in" })).toBeVisible(timeout);
});

test("duel lineup carries both knights into the scoreboard and splits desktop code from input", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One", width: 1280 });
  await admit(page, snapshot({ phase: "LOBBY", question: null }));
  await expect(page.locator("main .knight")).toHaveCount(2, timeout);
  await page.getByRole("button", { name: "Ready up" }).click(timeout);
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({ event: "match:ready", payload: undefined });
  await send(page, "match:state", snapshot({
    question: { ...question, type: "code-output", code: "int i = 1;" },
    submissions: { ...submissions, other: { ...submissions.other, submitted: true } },
  }));
  await expect(page.locator("header .knight")).toHaveCount(2, timeout);
  await expect(page.locator("header")).toContainText("Locked", timeout);
  const code = await page.locator("pre").boundingBox();
  const answer = await page.locator("#room-answer").boundingBox();
  assert.ok(answer.x > code.x + code.width);
});

test("chat clears the scoreboard, keeps desktop answers accessible and follows messages", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One", width: 1280 });
  await admit(page, snapshot({ question: { ...question, type: "code-output", code: "int i = 1;" } }));
  const toggle = page.getByRole("button", { name: "Toggle room chat" });
  await toggle.click();
  const panel = page.getByRole("complementary", { name: "Room chat" });
  expect((await panel.boundingBox()).y).toBeGreaterThanOrEqual((await page.locator("header").boundingBox()).height);
  const answer = await page.locator("#room-answer").boundingBox();
  expect(answer.x + answer.width).toBeLessThanOrEqual((await panel.boundingBox()).x);
  await expect(page.getByRole("textbox", { name: "Chat message" })).toBeFocused(timeout);
  for (let i = 0; i < 22; i++) {
    await send(page, "chat:message", { sender: "Two", type: "user", text: `Reply ${i}`, sentAt: Date.now() });
  }
  await expect(page.getByText("Reply 21")).toBeInViewport(timeout);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0, timeout);
  await expect(toggle).toBeFocused(timeout);
});

test("a fresh phone guest can join through the invite link and copy it", testTimeout, async (t) => {
  const page = await openRoom(t);
  await page.getByRole("textbox", { name: "Guest name" }).fill("One", timeout);
  await page.getByRole("button", { name: "Join room" }).click(timeout);
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  await admit(page, snapshot({ phase: "LOBBY", question: null }));
  await expect(page.getByRole("button", { name: "Copy invite link" })).toBeVisible(timeout);
  await expect(page.getByText("Five questions", { exact: false })).toBeVisible(timeout);
  await expect(page.getByText("host controls")).toHaveCount(0);
});

test("numeric drafts save zero, clear on invalid input, and restore the latest saved revision", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  await admit(page, snapshot());
  const answer = page.getByRole("textbox", { name: "Your answer" });
  const lock = page.getByRole("button", { name: "Lock In" });
  const drafts = async () => (await page.evaluate(requestLog)).filter(({ event }) => event === "match:draft");
  await answer.fill("0", timeout);
  await expect.poll(async () => (await drafts()).at(-1)?.payload.answer, timeout).toBe(0);
  const zero = (await drafts()).at(-1).payload;
  await send(page, "match:state", snapshot({ ownDraft: { answer: 0, revision: zero.revision } }));
  await expect(page.getByText("Saved draft: 0")).toBeVisible(timeout);
  await expect(lock).toBeEnabled(timeout);

  await answer.fill("-", timeout);
  await expect.poll(async () => (await drafts()).at(-1)?.payload.answer, timeout).toBe("");
  const cleared = (await drafts()).at(-1).payload;
  assert.ok(cleared.revision > zero.revision);
  await send(page, "match:state", snapshot({ ownDraft: { answer: 0, revision: zero.revision } }));
  await expect(answer).toHaveValue("-", timeout);
  await expect(lock).toBeDisabled(timeout);
  await send(page, "match:state", snapshot());
  await expect(page.getByText("Enter a valid number to save a draft.")).toBeVisible(timeout);

  await page.evaluate(() => window.roomHarness.reconnect());
  await admit(page, snapshot({ ownDraft: { answer: 0, revision: cleared.revision + 1 } }));
  await expect(answer).toHaveValue("0", timeout);
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:reconnect", payload: { roomId, reconnectToken: "same-seat-token" },
  });
  await lock.click(timeout);
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "match:submit", payload: { questionId: question.id, answer: 0 },
  });
});

test("editing after a clear and page reload sends a newer revision", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  await admit(page, snapshot({ ownDraft: { answer: 0, revision: 3_000_000_000_000 } }));
  const answer = page.getByRole("textbox", { name: "Your answer" });
  const latestDraft = async () => (await page.evaluate(requestLog)).findLast(({ event }) => event === "match:draft")?.payload;
  await answer.clear(timeout);
  await expect.poll(async () => (await latestDraft())?.answer, timeout).toBe("");
  const cleared = await latestDraft();
  await send(page, "match:state", snapshot());
  await expect(page.getByText("No draft saved yet.")).toBeVisible(timeout);
  await page.reload();
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:reconnect", payload: { roomId, reconnectToken: "same-seat-token" },
  });
  await admit(page, snapshot());
  await answer.fill("1", timeout);
  await expect.poll(async () => (await latestDraft())?.answer, timeout).toBe(1);
  assert.ok((await latestDraft()).revision > cleared.revision, "the revision must survive a clear and reload");
});

test("question prompts are compact on phones and desktop and choices retain their letters", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  const options = [
    { id: "a", label: "First answer" }, { id: "b", label: "Second answer" },
    { id: "c", label: "Third answer" }, { id: "d", label: "Fourth answer" },
  ];
  const choice = { ...question, type: "multiple-choice", options };
  await admit(page, snapshot({ question: choice }));
  const prompt = page.getByRole("heading", { name: question.prompt });
  await expect(prompt).toHaveCSS("font-size", "16px", timeout);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(prompt).toHaveCSS("font-size", "17px", timeout);
  for (const option of options) {
    await expect(page.getByRole("radio", { name: `${option.id.toUpperCase()}. ${option.label}` })).toBeVisible(timeout);
  }
});

test("leaving an active room offline explains that forfeit cannot be sent", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  await admit(page, snapshot());
  await page.evaluate(() => window.roomHarness.disconnect());
  await expect(page.getByRole("heading", { name: "Reconnecting to your seat" })).toBeVisible(timeout);
  const nextDialog = page.waitForEvent("dialog");
  const leave = page.getByRole("button", { name: "Leave room" }).click(timeout);
  const dialog = await nextDialog;
  const message = dialog.message();
  await dialog.accept();
  await leave;
  assert.match(message, /a forfeit can’t be sent while (?:you’re )?disconnected/i);
  assert.equal((await page.evaluate(requestLog)).some(({ event }) => event === "room:leave"), false);
});

test("mobile results start above the fold after scrolling through a long review", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One" });
  const reviewed = {
    ...question, answer: 0, explanation: "Worked calculation. ".repeat(100), assumptions: [],
    provenance: { source: officialSource, note: "Exam" },
  };
  const history = Array.from({ length: 5 }, (_, i) => ({ round: i + 1, question: reviewed, submissions }));
  await admit(page, snapshot({
    phase: "REVEAL", question: null, revealedQuestion: reviewed, revealEndsAt: Date.now() + 60_000, history,
  }));
  await page.getByRole("button", { name: "Skip review" }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await send(page, "match:state", snapshot({ phase: "RESULTS", question: null, endReason: "completed", history }));
  await expect(page.getByRole("heading", { name: "Draw" })).toBeVisible(timeout);
  await expect.poll(() => page.evaluate(() => window.scrollY), timeout).toBe(0);
});

test("reveal and final review show solutions and official links with accuracy-only scoring", testTimeout, async (t) => {
  const page = await openRoom(t, { name: "One", width: 1100 });
  await expect.poll(() => page.evaluate(requestLog), timeout).toContainEqual({
    event: "room:join", payload: { roomId, username: "One" },
  });
  const reviewed = {
    ...question, answer: 0, explanation: "The assignment stores zero.",
    assumptions: ["Treat the stored value as an integer."],
    provenance: { source: officialSource, note: "Fall 2025, Section A, Problem 1" },
  };
  const answers = {
    self: { ...submissions.self, submitted: true, answer: 0, correct: true },
    other: { ...submissions.other, submitted: true, answer: 1, correct: false },
  };
  const round = { round: 1, question: reviewed, submissions: answers };
  await admit(page, snapshot({
    phase: "REVEAL", question: null, revealedQuestion: reviewed, revealEndsAt: Date.now() + 60_000,
    submissions: answers, history: [round],
  }));
  const official = page.getByRole("link", { name: "Official exam source" });
  await expect(page.getByLabel("Duel score")).toHaveText("You 0 : 0 Opponent", timeout);
  await expect(page.getByRole("timer")).toHaveAccessibleName(/^(59|60) seconds remaining$/, timeout);
  await expect(official).toHaveAttribute("href", officialSource, timeout);
  await expect(page.getByText(reviewed.explanation)).toBeVisible(timeout);
  await expect(page.getByText("+1", { exact: true }).first()).toBeVisible(timeout);
  await expect(page.getByText("Fall 2025, Section A, Problem 1", { exact: false })).toBeVisible(timeout);
  await send(page, "match:state", snapshot({
    phase: "RESULTS", question: null, endReason: "completed", winnerSeatId: null,
    scores: { self: { total: 1, correct: 1 }, other: { total: 1, correct: 1 } },
    history: [round],
  }));
  await expect(page.getByRole("heading", { name: "Draw" })).toBeVisible(timeout);
  await expect(page.locator("main .knight")).toHaveCount(2, timeout);
  await expect(page.getByText("One point per correct answer.")).toBeVisible(timeout);
  await expect(page.getByText(/speed/i)).toHaveCount(0);
  await page.locator("summary").click(timeout);
  await expect(official).toBeVisible(timeout);
  await send(page, "match:state", snapshot({
    phase: "RESULTS", question: null, endReason: "completed", winnerSeatId: "other",
    history: [round, { ...round, round: 2, question: { ...reviewed, id: "q-beta-m-2" }, submissions }],
  }));
  await page.getByRole("button", { name: "Save 1 missed for solo" }).click(timeout);
  await expect(page.getByText("Saved for solo practice")).toBeVisible(timeout);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("fe-arena:solo-retry:v1")))).toEqual(["q-beta-m-2"]);
});
