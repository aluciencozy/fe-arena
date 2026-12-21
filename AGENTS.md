# AGENTS.md

Behavioral guidelines and essential project context for FE Arena. Bias toward caution over speed; use judgment for trivial tasks.

## 1. Think before coding

- State consequential assumptions and tradeoffs before implementing.
- If requirements are ambiguous, present the interpretations and ask rather than silently choosing.
- Suggest a simpler approach when it meets the goal; push back on unnecessary complexity.
- Separate verified facts from guesses. Stop and ask when uncertainty blocks safe progress.

## 2. Simplicity first

- Write the minimum code that solves the requested problem.
- No speculative features, single-use abstractions, unrequested configurability, or defensive handling for impossible states.
- Keep validation at real trust boundaries; do not confuse simplicity with removing safety checks.
- If a senior engineer would call the solution overcomplicated, simplify it.

## 3. Surgical changes

- Every changed line should trace to the request. Avoid unrelated cleanup, refactoring, or formatting.
- Match surrounding patterns and style.
- Remove imports, variables, and functions made unused by your changes; mention pre-existing dead code rather than deleting it.
- Preserve user work. Do not discard existing changes or perform destructive operations without explicit authorization.

## 4. Goal-driven execution

- Define verifiable success criteria before implementing.
- For bugs, add a reproducing test when practical; for validation, test invalid inputs; for refactors, check behavior before and after.
- For multi-step work, give a brief plan with a verification check for each step.
- Run the relevant checks, inspect the final diff, and report what passed, failed, or was not run. Never claim unperformed verification.

## Project context

FE Arena is an unofficial UCF Computer Science Foundation Exam study tool, not affiliated with UCF. The stack is React/Vite, Node/Express, Socket.IO, and optional Supabase Auth/persistence. Live room, match, queue, solo, and reconnect state is in memory; account history has optional server-backed persistence with an in-memory fallback.

Follow [the beta spec](docs/FE_ARENA_BETA.md). Preserve the reviewed 50-question rotation (20 C, 20 data structures/algorithms, 10 math), 60-second reviews and separate 30-second reconnect pause. Keep the UI sparse: readable JetBrains Mono, clear actions, reduced-motion support, no filler. Compiler execution belongs exclusively in the opt-in solo sandbox.

### Working as a team

- Split independent work by file and agree on socket contracts first. For each behavior change, capture a focused failing test on the old behavior, then show the same test passing after integration. Run `npm run ci` plus browser checks for changed journeys.
- Have an exam researcher verify official date, PDF, section and problem. Use independent wording and inputs. Give a second solver only the public prompt and options; compare their reasoning with the key. Resolve ambiguity before accepting an item. Include correct, incorrect and malformed grading cases.
- For multiplayer changes, use separate browser contexts, exercise at least one narrow viewport, inspect reveal privacy and reconnect, and check that ordinary routes never load a compiler. Report unverified scenarios.

## Common commands

- Requirements and setup: Node.js 22.12+ and npm. Run `npm ci` separately in `shared`, `backend`, and `frontend`.
- Frontend dev: `cd frontend && npm run dev`
- Frontend checks: `cd frontend && npm run lint && npm test && npm run build`
- Backend dev: `cd backend && npm run dev`
- Backend checks: `cd backend && npm run typecheck && npm test`
- Full CI-equivalent gate from the repository root: `npm run ci`

Defaults are frontend `http://localhost:5173` and backend `http://localhost:3001`; see `frontend/.env.example` and `backend/.env.example`.

## Authoritative locations

- Domain contracts and pure grading: `shared/domain.ts`.
- Reviewed content: `backend/src/data/{pilot,production}-*.ts`; publication rules: `backend/src/data/QUESTION_BANK_POLICY.md`; selection: `backend/src/services/pilot.ts`. The legacy bank is for history and tests.
- Browser coding fixtures: `shared/coding-problems.ts`; Supabase question loading: `backend/src/services/question-bank.service.ts`.
- Match state/deadlines/scoring, stable seats/reconnect, and FIFO queue: `backend/src/services/{match,room,queue}.service.ts`.
- Validated socket events and server-verified Auth: `backend/src/sockets/handlers.ts` and `backend/src/services/auth.service.ts`.
- Account persistence: `backend/src/persistence/account-history.ts`, `backend/src/services/account-history.service.ts`, and `backend/PERSISTENCE.md`.
- Product screens: `frontend/src/pages/`; schema changes: ordered migrations in `supabase/migrations/`.
- Behavior and setup: `README.md`; production requirements: `DEPLOYMENT.md`.

## Safety and domain boundaries

- The server owns question selection, submission locks, deadlines, and scoring. Server-graded answers stay private until the authorized reveal; never trust client-supplied scores or user IDs.
- Browser coding outcomes are client-reported, not anti-cheat verified. Execute user code only in the timed WebAssembly worker with locked signatures and deterministic harnesses, never on the server.
- Reconnect must restore the same guest seat. Preserve the 30-second active-match disconnect pause and safe expiry behavior.
- Validate incoming socket payloads and verify Auth on the server. Never expose `SUPABASE_SECRET_KEY` to the frontend; guest play must work without Supabase.
- New server-graded questions require answers, explanations, assumptions, provenance, schema validation, and tests. Adapt real exam reasoning and cite the original. Never copy exam text or answer keys.

## Maintaining this file

Keep only guidance useful across sessions. Link to authoritative files instead of duplicating implementation details; prune stale entries rather than continually appending.
