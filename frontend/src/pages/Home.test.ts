import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(new URL("./Home.tsx", import.meta.url), "utf8");

test("home explains server wake-up without advertising obsolete scoring", () => {
  assert.match(home, /The server may take a minute to wake up/);
  assert.doesNotMatch(home, /1,000 points|300 bonus points/);
});
