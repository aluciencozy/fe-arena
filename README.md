# FE Arena

Practice for UCF’s Computer Science Foundation Exam in a five-question duel, or work through one topic at your own pace. **No account required.**

**[Play at fearena.study](https://fearena.study)** · [Practice solo](https://fearena.study/solo) · [Open the C sandbox](https://fearena.study/practice/c)

[![FE Arena lobby with a pixel-art castle at sunset and controls for public and private duels](docs/screenshots/fe-arena.png)](https://fearena.study)

## Play a duel

Enter a guest name, choose **Create private room**, and send the invite link to a friend. Once you both select **Ready up**, you’ll see the same five questions in the same order. You can also join the **Public queue**. After 20 seconds, you can try a warmup without losing your place.

| Subject | Per duel | Full set | What you’ll do |
| --- | ---: | ---: | --- |
| C | 2 | 20 | Trace pointers, struct copies, and recursive calls |
| Data structures and algorithms | 2 | 20 | Rebuild heaps, rotate trees, and follow hash probes |
| Math and analysis | 1 | 10 | Expand recurrences and compare runtimes |

**Each correct answer earns one point.** A 4–4 finish is a draw, even if one player answered faster. Stay in the same room for ten complete duels to see all 50 questions without repeats.

- **Answer.** Edit until you select **Lock in**. If time runs out, the server grades your last valid saved draft. Your opponent locking in early never shortens your turn.
- **Review.** Once both players lock in or time expires, compare answers, read the worked solution, and open the original exam. Review lasts 60 seconds unless both players skip.
- **Retry.** Save missed questions from the recap to your device. In [solo practice](https://fearena.study/solo), retry those questions or choose a topic for up to ten untimed questions with immediate feedback.

If you disconnect mid-duel, reopen the room in the same browser tab within **30 seconds** to recover your seat, saved answer, score, and remaining time.

## Try a question

Two pointers refer to the same array. What does this C snippet print?

```c
int a[] = {3, 5, 8, 13};
int *p = a + 1;
int *q = p + 1;
*q += *p;
p++;
*p -= a[0];
printf("%d %d", a[1], *q);
```

<details>
<summary>Show the answer and trace</summary>

**Output: `5 10`**

1. `p` points to `a[1]` and `q` points to `a[2]`. Adding `*p` to `*q` changes `a[2]` from `8` to `13`.
2. `p++` moves the pointer. It leaves `a[1]` at `5` and makes both pointers refer to `a[2]`.
3. Subtracting `a[0]` through `p` changes that shared element to `13 - 3 = 10`. Reading it through `q` gives `10`.

</details>

The practice bank covers **12 topics**. Each question has an independently written prompt and solution, a source link to a [released UCF exam](https://www.cs.ucf.edu/registration/exm/), and grading tests. See the [question review policy](backend/src/data/QUESTION_BANK_POLICY.md). FE Arena is an independent project unaffiliated with UCF.

## How it works

The React and TypeScript client runs on Cloudflare Pages. A single Node.js process on Render handles the Express API and real-time Socket.IO connections. The first connection can take about a minute while the free server wakes up.

| Code | Responsibility |
| --- | --- |
| [Match service](backend/src/services/match.service.ts) | Selects questions, enforces deadlines and locks, and withholds answers and scores until reveal |
| [Room service](backend/src/services/room.service.ts) | Maps reconnect tokens to player seats so a new socket can resume a match |
| [Shared domain](shared/domain.ts) | Defines TypeScript contracts, validates messages, and implements the grading rules the server applies |
| [C sandbox](frontend/src/pages/CPractice.tsx) | Compiles and runs C in a timed WebAssembly worker in the browser. Duels and ordinary practice never load the compiler |

Rooms, queues, and active matches live in memory. A server restart ends them. Guest play uses the bundled question bank and needs no database credentials. Supabase is optional for [accounts and history](backend/PERSISTENCE.md).

## Run locally

Use Node.js 22.12+ and npm. From the repository root, install each package’s dependencies:

```sh
npm ci --prefix shared
npm ci --prefix backend
npm ci --prefix frontend
```

Start the servers in separate terminals:

```sh
npm run dev --prefix backend   # Terminal 1 · http://localhost:3001
npm run dev --prefix frontend  # Terminal 2 · http://localhost:5173
```

Open [localhost:5173](http://localhost:5173) in a regular window and a private window to play both sides. The C sandbox requires localhost or HTTPS, cross-origin isolation, and access to the compiler registry.

<details>
<summary>Play on two devices over trusted Wi-Fi</summary>

Run `npm run play:lan` from the repository root and open the printed address on both devices. This guest-only HTTP preview uses ports `4173` and `3002`. Set `LAN_IP` if the script picks the wrong network adapter. Press Ctrl+C to stop it.

</details>

## Test

Run `npm run ci` for backend type checks and tests, frontend lint and tests, and a production build.

With both development servers running, point `CHROMIUM_BIN` at your local Chromium executable:

```sh
export CHROMIUM_BIN=/usr/bin/chromium
node --test frontend/scripts/*.test.mjs
node frontend/scripts/duel-smoke.mjs
FULL_BANK=1 node frontend/scripts/duel-smoke.mjs  # All 50 questions, about six minutes
```

The browser tests use controlled socket events for timing and failure cases. The duel smoke test connects two independent guests to the running server and checks draft recovery, reveal privacy, rematches, and compiler isolation.

[Deployment guide](DEPLOYMENT.md) · [Match rules and acceptance checks](docs/FE_ARENA_BETA.md) · [CI workflow](.github/workflows/ci.yml)
