# Tech Trivia Buzzer

Live buzzer, host screen, scorer and scoreboard for Tech Trivia by GitHub Community GITAM Hyd.
Next.js 16 on Vercel, Postgres on Neon.

## Screens

| Path | Who | What |
| --- | --- | --- |
| `/` | Everyone | Event page: rounds and points (live from the database), how a question works, FAQ |
| `/play` | Teams | Sign in, join the session, the big red buzzer, pick a buzzer sound, leaderboard |
| `/staff` | Staff | Sign in, then choose host, scorer or admin |
| `/host` | Host laptop (next to the PPT) | Who buzzed first (plays their sound), buzz queue, next / lock / reset / close, scoreboard |
| `/scorer` | Scorer phone | Big Correct / Wrong buttons for whoever is answering, undo |
| `/admin` | Admin | Teams and passwords, rounds and points, sessions, final scores, CSV export, event settings |

Host keyboard shortcuts: `N` next question, `L` lock or open buzzers, `R` reset buzzers.

## How a question works

1. The host presses **Next question**. Buzzers open (or stay locked until **Open buzzers**, if the host unticks auto-open).
2. Teams buzz. The order is decided by the database clock when each buzz arrives, not by the phones.
3. The first team in the queue answers. The scorer taps **Correct** (round's correct points, question closes) or **Wrong** (round's wrong points, usually negative).
4. After a wrong answer the next team in the queue answers as a **steal**, using the round's steal points (smaller reward, no penalty by default). Teams that haven't buzzed yet can still buzz.
5. **Reset** clears all buzzes on the question and reopens it, optionally removing points already given on it.

Default rounds come from the rules slide: Tech Basics and AI, Cloud & Dev at +5 / -3, Programming at +10 / -5. The PPT doesn't give a steal value, so steals default to +3 and +5 with no penalty. Change all of it in Admin > Rounds.

## Edge cases handled

- **Double taps and two scorers.** Every Correct/Wrong names the exact buzz it scores, and the server locks the question row. A second tap gets "already scored" instead of double points.
- **Late buzzes.** A buzz carries the question id the phone was showing, so one sent just before the host moved on can't land on the next question.
- **Locked or closed buzzers.** Rejected with a message on the phone.
- **One buzz per team per question**, even with several phones signed in to the same team.
- **Everyone wrong.** The question closes by itself once every joined team has answered wrong.
- **Undo** reverts the last call on the current question and reopens it if needed. Admins can also add manual adjustments (bonus or penalty) with a reason.
- **Phones locking or dropping Wi-Fi.** The page reconnects when it becomes visible, falls back to polling while the live stream is down, and keeps the screen awake while playing.
- **Changing a team's password** signs that team out on every device.
- **Ended a session by mistake?** Resume it from Admin > Sessions.
- **Editing round points mid-game** affects only answers scored afterwards. Deleting a round keeps its points on the board.
- Only one session can be open at a time, which the database enforces.

## Local setup

Needs Node 20+ and a Postgres database (local Postgres or a Neon branch).

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:migrate           # creates tables and the default rounds
npm run dev
```

`.env.local`:

- `DATABASE_URL`: Postgres connection string.
- `ADMIN_PASSWORD`: full access.
- `STAFF_PASSWORD`: optional. Opens host and scorer only, for volunteers.
- `SESSION_SECRET`: random string that signs login cookies (`openssl rand -hex 32`).

## Deploying (Vercel + Neon)

1. Create a Neon project and copy the **pooled** connection string (host contains `-pooler`).
2. Import the GitHub repo in Vercel. Framework preset: Next.js.
3. Add the four environment variables above in Vercel project settings.
4. Deploy. The `vercel-build` script runs `db:migrate` before `next build`, so the schema is created or updated on every deploy (it's idempotent).

Live updates use Server-Sent Events from `/api/stream`. Each stream closes after 4 minutes and the browser reconnects on its own, which keeps it inside Vercel's function time limit. Fluid compute (on by default) lets one function instance serve many streams.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
npm test        # needs `npm run dev` running and no open session
```

`npm test` plays a full game through the API: buzz order under simultaneous buzzes, steals and penalties, double-tap protection, undo, reset, stale and locked buzzes, auto-close, password changes and role checks. It creates its own teams, round and session, removes them afterwards, and refuses to run while a real session is open.
