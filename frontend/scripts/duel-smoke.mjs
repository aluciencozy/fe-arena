import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const origin = process.env.ROOM_TEST_ORIGIN ?? "http://localhost:5173";
const matches = process.env.FULL_BANK === "1" ? 10 : 2;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
const failures = [];
const seen = new Set();
const button = (page, name) => page.getByRole("button", { name });
const pages = await Promise.all([1280, 375].map(async (width) => {
  const page = await browser.newPage({ viewport: { width, height: 840 } });
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("request", (request) => {
    if (/wasmer|clang|c-runner\.worker|monaco-editor/i.test(request.url())) failures.push("unexpected compiler request");
  });
  return page;
}));
const [host, guest] = pages;
const both = (action) => Promise.all(pages.map(action));
const fit = async (page) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "horizontal overflow");
};
const fill = async (page, choice = 0) => {
  const radios = page.getByRole("radio");
  if (await radios.count()) await radios.nth(choice).check();
  else await page.locator("#room-answer").fill("0");
};
try {
  await host.goto(origin);
  await host.getByLabel(/guest name/i).fill("Pat");
  await button(host, /create private room/i).click();
  await host.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  await guest.goto(host.url());
  await guest.getByLabel(/guest name/i).fill("Kim");
  await button(guest, /join room/i).click();
  for (let match = 1; match <= matches; match++) {
    await both((page) => button(page, /^ready up$/i).click());
    for (let round = 1; round <= 5; round++) {
      await both((page) => button(page, /^lock in$/i).waitFor());
      const prompt = await host.locator("article h1").innerText();
      assert.equal(await guest.locator("article h1").innerText(), prompt);
      assert.ok(!seen.has(prompt), "question repeated across matches");
      seen.add(prompt);
      await both(fit);
      await fill(host);
      await host.getByText(/saved draft:/i).first().waitFor();
      if (round === 1 && match === 1) {
        await host.reload();
        await host.getByText(/saved draft:/i).first().waitFor();
      }
      await button(host, /^lock in$/i).click();
      await button(host, /answer locked/i).waitFor();
      await expect(guest.getByText("Correct answer", { exact: true })).toHaveCount(0);
      await fill(guest);
      await button(guest, /^lock in$/i).click();
      await both(async (page) => {
        await page.getByText(/worked reasoning/i).first().waitFor();
        await expect(page.getByRole("timer")).toHaveAccessibleName(/^(5[5-9]|60) seconds remaining$/);
        await expect(page.locator('a[href*="cs.ucf.edu"]')).toHaveCount(1);
        await fit(page);
      });
      console.log(`Duel ${match}, round ${round}: ${prompt.slice(0, 55)}`);
      // Verify that both clocks advance, keeping extended runs within the submission rate limit.
      if (matches === 10) await both((page) =>
        expect(page.getByRole("timer")).toHaveAccessibleName(/^5[5-7] seconds remaining$/));
      await both((page) => button(page, /^skip review$/i).click());
    }
    await both(async (page) => {
      await page.getByRole("heading", { name: "Draw" }).waitFor();
      await expect(page.locator("details")).toHaveCount(5);
    });
    if (match < matches) await both((page) => button(page, /^rematch$/i).click());
  }
  assert.deepEqual(failures, []);
  console.log(`PASS: ${seen.size} unique questions, two guests, draft restore, reviews, draws, no compiler.`);
} catch (error) {
  for (const page of pages) console.error((await page.locator("body").innerText()).slice(0, 480));
  console.error(failures);
  throw error;
} finally {
  await browser.close();
}
