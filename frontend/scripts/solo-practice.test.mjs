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
  await page.getByLabel("Topic", { exact: true }).selectOption("recursion", wait);
  await page.getByRole("button", { name: "Start practice" }).click(wait);
  await expect(page.getByText("Recursion · 1 / 1")).toBeVisible(wait);
  const prompt = await page.getByRole("heading", { level: 1 }).textContent(wait);
  assert.ok(prompt);
  await expect(page.getByRole("heading", { name: "Worked solution" })).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "Your answer" });
  await input.fill("incorrect output", wait);
  await input.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Not quite" })).toBeVisible(wait);
  await expect(page.getByRole("heading", { name: "Worked solution" })).toBeVisible(wait);
  await expect(page.getByRole("link", { name: "Source" })).toHaveAttribute("href", /^https:\/\/www\.cs\.ucf\.edu\//, wait);
  const correctOutput = await page.locator("dd").nth(1).textContent(wait);
  assert.ok(correctOutput);
  await page.getByRole("button", { name: "Finish practice" }).click(wait);
  await expect(page.getByText("0 / 1 correct", { exact: true })).toBeVisible(wait);

  await page.reload();
  await page.getByRole("button", { name: "Retry missed (1)" }).click(wait);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(prompt, wait);
  await input.fill(correctOutput, wait);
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
