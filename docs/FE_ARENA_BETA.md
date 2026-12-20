# FE Arena beta specification

**Goal:** A student who has finished CS1 can challenge a friend, find a public opponent, or practice alone for the UCF Foundation Exam. Winning depends on solving unfamiliar problems accurately. The beta must run for $0.

## First milestone: two playable matches

Deliver 10 reviewed questions (4 C, 4 data structures/algorithms, 2 math) as two distinct five-question sets. Two guests must be able to join via an invitation link, complete both sets without repeats, inspect worked solutions and review their results. Demonstrate the experience in two isolated browser sessions. **Stop for Alex's difficulty and usability review before authoring the remaining 40.** The full beta checklist below applies at launch.

## Match rules

- Guest entry from a shareable private room or public queue. The standard duel targets 8–12 minutes with scratch paper. Both players get the same five questions in the same order: two C, two data structures/algorithms and one math. No more than two multiple-choice items. No executable C.
- The server chooses questions, owns deadlines and locks, grades submissions and computes results. Avoid recent repeats for both players where the pool permits. Never repeat an item within a match or silently fill gaps with unreviewed content.
- Set each question's time from its estimated solve time. Initial calibration: roughly 90 seconds on average per question plus up to 30 seconds of shared review. Adjust after the pilot. A first submission never changes the other player's deadline.
- Players may edit until **Lock In**. Show the draft saved by the server. Saving checks format only and must reveal no correctness information. Clearing or invalidating a draft clears the saved answer. Ignore stale updates. Explicit lock is final; at timeout grade the latest valid saved draft, otherwise mark unanswered. Reject late changes. Zero is a valid numeric answer; blanks and booleans are not.
- Never send an opponent's draft, either player's correctness, the solution, or score changes before both lock or time expires. Preserve the same guest seat, private draft, lock and remaining time through reconnect. Retain the 30-second active-match disconnect pause and safe expiry.
- One point per correct answer. Wrong or unanswered earns zero. Equal totals draw, regardless of time. No speed bonuses or timing tiebreakers.
- Reveal both answers, correct result, worked reasoning and relevant source links. Advance when both skip or after 30 seconds. End with a per-question recap including solutions.
- Public queue: after 20 seconds offer optional solo warmups without losing queue position. Exclude seen warmups from the upcoming duel; stop offering them before they would exhaust eligible sets. When paired, require both to confirm readiness. No silent bots. Verify cancellation, failed readiness and requeue without duplicate seats or stranded players.

## Content and grading

- **Launch:** 50 reviewed items, split 20/20/10. Mix original work with adaptations informed by [released UCF exams](https://www.cs.ucf.edu/registration/exm/). For adaptations, record the date, section, problem number and official link. Write independent prompts and solutions; preserve the reasoning challenge. Keep historical imports and account records intact. Exclude old questions from the beta pool unless explicitly reviewed and admitted.
- **C:** trace mutation and recursive returns, diagnose errors or fill tightly constrained blanks. **Data structures/algorithms:** evaluate intermediate states, operations or invariants. **Math:** grade one meaningful checkpoint such as expansion coefficients or a runtime ratio; show the full derivation afterward. No standalone vocabulary or trivial recall in duels.
- Use exact numeric fields, ordered traces, code output, constrained tokens and plausible multiple choice. State assumptions, accepted format, units and required identifiers. Normalize harmless formatting only. If multiple expressions are valid, explicitly allow them or narrow the question. No fuzzy semantic grading.
- Every item needs topic, estimated time, difficulty, provenance, assumptions, answer, worked explanation, schema validation and automated grading cases for valid, incorrect and malformed inputs. Document the misconception behind each distractor. A second solver attempts it blind; resolve disagreement or ambiguity before release. Verify both stored and fallback pools meet the same criteria.

## Solo and infrastructure

- Untimed topic practice by default, immediate worked feedback and an on-device retry list for missed items. Guests need no account. Keep existing account functionality. Separate optional C sandbox; ordinary practice and duels must not load the compiler or wait for coding readiness. Execute C only in the isolated, timed browser worker.
- Target Cloudflare Pages, one Render Free realtime server and Supabase Free. Avoid billable overages. Show server wake-up and recovery states. Server restarts may end in-memory matches; show a clear way back to play. Guest play must survive unavailable Supabase. Oracle is a future option, outside beta scope.
- Prioritize legible prompts, answer entry, lock status, timers, feedback and recovery on desktop and mobile. Defer visual redesign. Only after a working match is verified, remove demonstrably unused files and dependencies in a separate reviewed change. Preserve migrations, history, useful tests and unrelated user work.

## Acceptance evidence

1. For each behavior change, show a focused test failing for the intended reason before implementation, then the identical test passing afterward. Report actual commands and results. Disclose any missing evidence.
2. Exercise bank composition, grading boundaries, draft ordering, expiry, premature reveal prevention, reconnect, ties, warmup exclusions and queue races with deterministic tests. Check both guests and signed-in regressions.
3. Run backend and frontend checks and a production build. Exercise friend and public matches in independent browser contexts, plus solo retry, keyboard/mobile answer entry and guest fallback. Verify no compiler requests during ordinary play.
4. Report observed solve times, ambiguous items and pilot feedback before scaling. Distinguish local checks from hosted verification. Deployment and destructive database operations require separate authorization.
