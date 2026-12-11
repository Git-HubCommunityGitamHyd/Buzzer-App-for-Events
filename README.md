# Tech Trivia Buzzer

Live buzzer, host screen, scorer and scoreboard for quiz events, built for Tech Trivia by GitHub Community GITAM Hyd.
Next.js 16 on Vercel, Postgres on Neon.

## How it's organised

Everything belongs to an **event**: Tech Trivia at EPOCH 5 is one event, next year's is another.

- **Teams** are added per event, with their members and a generated username and password. Next year you start a new event with new teams, and the old event stays as a record of who played and how they did.
- **Rounds** are per event. Each has its own points for a correct answer, a wrong answer and a steal. New events start with the rounds from the rules slide, or copy rounds from an earlier event.
- **Questions** are optional. Add them per round as open-answer or multiple-choice (2 to 8 options, one marked correct), reorder them, or paste many at once as `question | answer` lines. Any question can have a picture (a code screenshot, a flag, a logo): pick a file or paste a screenshot into the question. Pictures are PNG, JPEG, WebP or GIF up to 3 MB, stored in Postgres. The host, scorer and stage see question N when the host is on question N; teams never receive question text, answers or pictures. You can also import a whole deck (see below), or leave rounds empty and read questions from slides.
- **Stage theme** is per event: 21 themes for the projector screen, from GitHub Dark (the default) to themes for any club (game show, sports, cinema, library, festival and more). Pick one in the event's Settings, with a live preview.

An event moves through four states:

| State | Teams can | Who moves it on |
| --- | --- | --- |
| Draft | Nothing yet. The admin sets up teams and rounds | Admin: **Open check-in** |
| Check-in open | Sign in and wait in the lobby | Host or admin: **Go live** (admin can also go back to draft) |
| Live | Buzz | Host or admin: **End event** |
| Ended | See their final place, then nothing | Admin: **Resume** if it was ended by mistake |

Only one event can be open or live at a time. The database enforces it.

## Screens

| Path | Who | What |
| --- | --- | --- |
| `/` | Everyone | Public page for the upcoming or running event: rounds and points, how a question works, FAQ |
| `/play` | Teams | Sign in, the big red buzzer, buzzer sound, leaderboard |
| `/staff` | Staff and admin | Sign in, then choose host, scorer or admin |
| `/host` | Host laptop | Who buzzed first (plays their sound), the prepared question and answer, buzz queue, round switcher, next / lock / reset / close, what the stage shows, reveal the answer on stage |
| `/stage` | Projector (the laptop's second display) | The slides, driven by the game: welcome with a join QR code during check-in, round cards, the question with its options or picture, the buzz and steal moments, the correct answer, leaderboard, and the podium after the event ends. Press `F` for full screen |
| `/scorer` | Scorer phone | The answer, then big Correct / Wrong buttons for whoever is answering, undo |
| `/admin` | Admin | All events and organisation settings |
| `/admin/events/[id]` | Admin | One event: status and live scores, teams and logins, rounds and questions, results and CSV export, settings |

Host keyboard shortcuts: `N` next question, `L` lock or open buzzers, `R` reset buzzers, `A` show or hide the answer on stage, `B` leaderboard on stage.

Who can do what, and how it's enforced, is in [docs/roles.md](docs/roles.md).

## Running an event

1. **Admin > New event.** Name it, and copy rounds from a past event or start with the default rounds.
2. **Teams tab.** Paste the registered teams, one per line: `Team name | member, member`. Logins are generated. Copy them or download the CSV now, because passwords can't be shown again.
3. **Rounds tab.** Adjust names and points. Optionally open a round's questions to add open-answer or multiple-choice questions.
4. **Settings tab.** Date, venue and tagline for the public page, whether teams see the full leaderboard, and the stage theme.
5. **Overview > Open check-in.** Teams sign in at `/play` and appear on the host lobby.
6. **Projector.** Extend the laptop's display to the projector, open **Stage** from the host screen, drag it to the projector and press `F`. It shows the welcome QR now and follows the game from here.
7. **Host screen > Go live**, then **Next question** for each question. Use **On stage** to show the rounds or the leaderboard between questions, and **Show answer on stage** once the room has heard the answer.
8. **End event** when you're done. The stage shows the podium for the next few hours. Results stay under the event, with a per-round breakdown and the full scoring log.

## How a question works

1. The host presses **Next question**. Buzzers open (or stay locked until **Open buzzers**, if the host unticks auto-open).
2. Teams buzz. The order is decided by the database clock when each buzz arrives, not by the phones.
3. The first team in the queue answers. The scorer taps **Correct** (round's correct points, question closes) or **Wrong** (round's wrong points, usually negative).
4. After a wrong answer the next team in the queue answers as a **steal**, using the round's steal points (smaller reward, no penalty by default). Teams that haven't buzzed yet can still buzz.
5. **Reset** clears all buzzes on the question and reopens it, optionally removing points already given on it.
6. On the stage, the answer appears when a team gets it right or the host reveals it.

## Importing a deck

If the questions already live in a PowerPoint deck, import them instead of typing:

```bash
npm run import:deck -- "Quiz.pptx" --key "Answer Key.md"                         # preview
npm run import:deck -- "Quiz.pptx" --key "Answer Key.md" --event <eventId> --apply  # save
```

It expects round title slides (a section header, or just a number and a name) followed by question slides with the question in one text box and the options in another, one per line. A picture on a question slide comes along. The answer key is Markdown with `## Round N` headings and lines like `1. Question → **C (Option 3): Answer**`. `--apply` replaces the questions of the event's rounds in order (deck round 1 into the first round) in one transaction through the admin API, so `npm run dev` or the deployed URL (`--url`) must be reachable. Keep decks and answer keys out of this repo.

## Edge cases handled

- **Double taps and two scorers.** Every Correct/Wrong names the exact buzz it scores, and the server locks the question row. A second tap gets "already scored" instead of double points.
- **Late buzzes.** A buzz carries the question id the phone was showing, so one sent just before the host moved on can't land on the next question.
- **Locked or closed buzzers.** Rejected with a message on the phone.
- **One buzz per team per question**, even with several phones signed in to the same team.
- **Everyone wrong.** The question closes by itself once every team that has signed in has answered wrong.
- **Undo** reverts the last call on the current question and reopens it if needed. Manual adjustments (bonus or penalty) show in the scoring log with an optional reason.
- **Phones locking or dropping Wi-Fi.** The page reconnects when it becomes visible, falls back to polling while the live stream is down, and keeps the screen awake while playing.
- **Changing a team's password** signs that team out on every device.
- **Logins from an old event** stop working once it ends, even if a username is reused next year.
- **Ended an event by mistake?** Resume it from the event's Overview tab.
- **Editing round points mid-game** affects only answers scored afterwards. Deleting a round keeps its points on the board.

## Architecture

- **Database** (`db/migrations`): `events` own `teams`, `rounds` (with optional `prompts`) and `questions`. Question pictures live in `images`, keyed by the SHA-256 of their bytes. `buzzes` and `score_events` hang off those. Scores are always the sum of `score_events`, so undo and adjustments are just rows.
- **Game engine** (`src/lib/game.ts`): every state change runs in a transaction that bumps `app_state.version`.
- **Live updates** (`src/lib/hub.ts`, `/api/stream`): each server instance polls the version and pushes a fresh snapshot over Server-Sent Events when it changes. Streams close after 4 minutes and the browser reconnects, which keeps them inside Vercel's function time limit. If the stream drops, clients poll `/api/state`.
- **Stage** (`src/lib/stage.ts`, `src/components/stage`): `stageModel()` turns the live snapshot into the slide to show; `<Stage>` draws it at 1920x1080 in any theme and scales it to the screen. Themes are CSS variables in `stage.css` plus background art in `decor.ts`; their list is `src/lib/themes.ts`.
- **Auth** (`src/lib/auth.ts`): signed cookies, no session table. See [docs/roles.md](docs/roles.md).

## Local setup

Needs Node 20+ and a Postgres database (local Postgres or a Neon branch).

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:migrate
npm run dev
```

`.env.local`:

- `DATABASE_URL`: Postgres connection string.
- `ADMIN_PASSWORD`: full access.
- `STAFF_PASSWORD`: optional. Opens host and scorer only, for volunteers.
- `SESSION_SECRET`: random string that signs login cookies (`openssl rand -hex 32`).

Migrations are plain SQL files in `db/migrations`, applied in order and tracked in `schema_migrations`. Add a new numbered file for schema changes; don't edit one that has already run.

## Deploying (Vercel + Neon)

1. Create a Neon project and copy the **pooled** connection string (host contains `-pooler`).
2. Import the GitHub repo in Vercel. Framework preset: Next.js.
3. Add the four environment variables above in Vercel project settings.
4. Deploy. The `vercel-build` script runs `db:migrate` before `next build`, so new migrations apply on every deploy.

Fluid compute (on by default) lets one function instance serve many live streams.

## Using it for another club

Deploy your own copy with its own Neon database, then change the organisation name and website in Admin. Replace `public/club-logo.png` and the name in `Logo` (`src/components/ui.tsx`) for your branding.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
npm test        # needs `npm run dev` running and no open event
```

`npm test` plays a full event through the API: question pictures and who can see them, stage themes, answer reveal and stage slides, buzz order under simultaneous buzzes, steals and penalties, double-tap protection, undo, reset, stale and locked buzzes, auto-close, password changes, role checks, and team isolation between events. It creates its own events and deletes them afterwards, and refuses to run while a real event is open.
