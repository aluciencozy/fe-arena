import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, expect } from "@playwright/test";

const origin = process.env.SOLO_TEST_ORIGIN ?? "http://localhost:5173";
const wait = { timeout: 5000 };
const retryKey = "fe-arena:solo-retry:v1";
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
});
after(async () => browser?.close());

test("a mobile guest sees a worked reveal and retries the same missed question after reload without a compiler", async (t) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 800 }, hasTouch: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const compilerRequests = [];
  const workers = [];
  page.on("request", (request) => {
    if (/wasmer|monaco|c-runner|clang|\.wasm\b/i.test(request.url())) compilerRequests.push(request.url());
  });
  page.on("worker", (worker) => workers.push(worker.url()));
  await page.addInitScript(() => { window.Worker = undefined; });
  await page.goto(origin);
  await page.getByRole("link", { name: "solo practice" }).click(wait);
  const topic = page.getByLabel("Topic", { exact: true });
  await topic.selectOption("recursion", wait);
  const counts = page.getByRole("group", { name: "Questions", exact: true });
  const one = counts.getByRole("radio", { name: "1", exact: true });
  await expect(one).toBeVisible(wait);
  await topic.focus();
  await page.keyboard.press("Tab");
  await expect(counts.getByRole("radio", { checked: true })).toBeFocused(wait);
  if (!(await one.isChecked())) await page.keyboard.press("ArrowLeft");
  await expect(one).toBeChecked(wait);
  const start = page.getByRole("button", { name: "Start practice" });
  await expect(start).toBeEnabled(wait);
  await page.keyboard.press("Tab");
  await expect(start).toBeFocused(wait);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Recursion · 1 / 1")).toBeVisible(wait);
  const prompt = await page.getByRole("heading", { level: 1 }).textContent(wait);
  assert.ok(prompt);
  await expect(page.getByRole("heading", { name: "Worked solution" })).toHaveCount(0);
  const input = page.getByRole("textbox", { name: /^(Your answer|Answer \()/ });
  await input.fill("999999999", wait);
  await input.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Not quite" })).toBeVisible(wait);
  await expect(page.getByRole("heading", { name: "Worked solution" })).toBeVisible(wait);
  await expect(page.getByRole("link", { name: "Source" })).toHaveAttribute("href", /^https:\/\/www\.cs\.ucf\.edu\//, wait);
  const expectedAnswer = await page.locator("dd").nth(1).textContent(wait);
  assert.ok(expectedAnswer);
  await page.getByRole("button", { name: "Finish practice" }).click(wait);
  await expect(page.getByText("0 / 1 correct", { exact: true })).toBeVisible(wait);

  await page.reload();
  await page.getByRole("button", { name: "Retry missed (1)" }).click(wait);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(prompt, wait);
  await input.fill(expectedAnswer, wait);
  await input.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Correct", exact: true })).toBeVisible(wait);
  await page.getByRole("button", { name: "Finish practice" }).click(wait);
  await expect(page.getByText("1 / 1 correct", { exact: true })).toBeVisible(wait);
  await expect(page.getByRole("button", { name: "Retry missed (1)" })).toHaveCount(0);
  assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), retryKey), []);
  assert.deepEqual(compilerRequests, []);
  assert.deepEqual(workers, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 380);
  await page.getByRole("link", { name: "Home", exact: true }).click(wait);
  await expect(page.getByRole("link", { name: "solo practice" })).toBeVisible(wait);
});

test("an open solo run preserves misses saved by a second tab", async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(`${origin}/solo`);
  await page.getByLabel("Topic", { exact: true }).selectOption("recursion", wait);
  await page.getByRole("button", { name: "Start practice" }).click(wait);
  const input = page.getByRole("textbox", { name: /Your answer/ });
  await input.fill("999999999", wait);
  const second = await context.newPage();
  await second.goto(origin);
  await second.evaluate((key) => localStorage.setItem(key, JSON.stringify(["q-beta-m-1"])), retryKey);
  await page.getByRole("button", { name: "Check answer" }).click(wait);
  await expect(page.getByRole("heading", { name: "Not quite" })).toBeVisible(wait);
  await page.reload();
  await expect(page.getByRole("button", { name: "Retry missed (2)" })).toBeVisible(wait);
});

test("retired retry items are removed from the on-device list", async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(`${origin}/solo`);
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify(["q-retired-example"])), retryKey);
  await page.reload();
  await page.getByRole("button", { name: "Retry missed (1)" }).click(wait);
  await expect(page.getByRole("heading", { name: "No questions to retry" })).toBeVisible(wait);
  await expect(page.getByRole("button", { name: "Retry missed (1)" })).toHaveCount(0);
  assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), retryKey), []);
});

test("question counts default to five and adapt to the selected topic's availability", async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.route("**/api/topics", (route) => route.fulfill({
    json: {
      topics: [
        { id: "recursion", label: "Recursion", questionCount: 3 },
        { id: "stacks", label: "Stacks", questionCount: 7 },
      ],
    },
  }));
  await page.goto(`${origin}/solo`);
  const topic = page.getByLabel("Topic", { exact: true });
  const counts = page.getByRole("group", { name: "Questions", exact: true });
  await expect(counts.getByRole("radio", { name: "5", exact: true })).toBeChecked(wait);
  await expect(counts.getByRole("radio", { name: "10", exact: true })).toBeVisible(wait);

  await topic.selectOption("recursion");
  await expect(page.getByText("3 questions available", { exact: true })).toBeVisible(wait);
  await expect(counts.getByRole("radio")).toHaveCount(2, wait);
  await expect(counts.getByRole("radio", { name: "3", exact: true })).toBeChecked(wait);

  await topic.selectOption("stacks");
  await expect(page.getByText("7 questions available", { exact: true })).toBeVisible(wait);
  await expect(counts.getByRole("radio")).toHaveCount(3, wait);
  await expect(counts.getByRole("radio", { name: "5", exact: true })).toBeChecked(wait);
  await expect(counts.getByRole("radio", { name: "7", exact: true })).toBeVisible(wait);
});

test("a guest can start ten questions across all topics", async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(`${origin}/solo`);
  const counts = page.getByRole("group", { name: "Questions", exact: true });
  const five = counts.getByRole("radio", { name: "5", exact: true });
  const ten = counts.getByRole("radio", { name: "10", exact: true });
  await expect(five).toBeChecked(wait);
  await five.focus();
  await page.keyboard.press("ArrowRight");
  await expect(ten).toBeChecked(wait);
  await page.getByRole("button", { name: "Start practice" }).click(wait);
  await expect(page.getByText(/ · 1 \/ 10$/)).toBeVisible(wait);
});
