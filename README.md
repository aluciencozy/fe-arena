# FE Arena

Unofficial UCF Computer Science Foundation Exam practice. Challenge a friend, join the public queue or work through a topic on your own. No account is required.

![FE Arena guest lobby](docs/screenshots/fe-arena.png)

## Play with a friend

Use Node.js 22.12+ and npm. From the repository root:

```sh
npm ci --prefix shared
npm ci --prefix backend
npm ci --prefix frontend
npm run play:lan
```

On the same **trusted Wi-Fi**, open the printed address, enter a guest name and choose **Create private room**. Send the invite link to a friend. Both players select **Ready up**. Stay in the same room for ten complete duels to see all 50 questions without repeats. LAN preview is guest-only over HTTP; it needs ports 4173 and 3002 reachable on the host. Set `LAN_IP` if the wrong network adapter is selected. Stop with Ctrl+C.

For local development, run `npm start --prefix backend` and `npm run dev --prefix frontend` in separate terminals. Open [localhost:5173](http://localhost:5173) in two independent browser profiles. The C sandbox needs localhost or HTTPS with cross-origin isolation and network access to the compiler registry.

## How it works

- Five rounds: two C, two algorithms/data structures and one math checkpoint. Each correct answer earns one point. Ties stand. **Lock In** is final; otherwise the server grades your last valid saved draft at timeout. An opponent's lock never reduces your time.
- Both players see answers, reasoning and the official exam link after the round. Both can skip the 60-second review. Refresh a dropped connection within 30 seconds to recover the same seat. Server restarts clear live sessions.
- A public queue warmup is optional after 20 seconds. Choose up to ten untimed solo questions per run. Misses are saved on this device; the duel recap also lets you save missed questions for solo practice. Executable C runs only in a separate browser worker in the sandbox.
- The [50-question set](docs/FE_ARENA_BETA.md) adapts reasoning from [released UCF exams](https://www.cs.ucf.edu/registration/exm/) using independent prompts and solutions. FE Arena is unaffiliated with UCF. See [review policy](backend/src/data/QUESTION_BANK_POLICY.md).

## Verification

`npm run ci` runs backend typechecking and tests, frontend lint, tests and build. With both development servers running, use Playwright and a local Chromium installation:

```sh
export CHROMIUM_BIN=/usr/bin/chromium
node frontend/scripts/duel-smoke.mjs
FULL_BANK=1 node frontend/scripts/duel-smoke.mjs # optional: ten matches, about six minutes
node --test frontend/scripts/*.test.mjs
```

The duel smoke test uses the live server. The browser interaction tests also use controlled socket fixtures for timing and failure cases. For hosted play, see [deployment](DEPLOYMENT.md) and [account persistence](backend/PERSISTENCE.md).
