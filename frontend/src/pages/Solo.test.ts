import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("ordinary solo practice has no compiler, worker prewarm, editor, or deadline", () => {
  const solo = readFileSync(new URL("./Solo.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(solo, /c-runner|CRunner|prewarmCWorker|monaco|DeadlineTimer|questionTimer/i);
});
