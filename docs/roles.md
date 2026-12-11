# Roles and permissions

The app has three roles. A device holds one role at a time, stored in a signed login cookie.

| Role | How you sign in | Meant for |
| --- | --- | --- |
| **Admin** | `/staff` with `ADMIN_PASSWORD` | Organisers who set up events: teams, logins, rounds, questions, results |
| **Staff** | `/staff` with `STAFF_PASSWORD` (optional) | Volunteers running the host laptop or the scorer phone on the day |
| **Team** | `/play` with the username and password the admin generated | Players. One login per team, usable on several phones |

Admin includes everything staff can do. Staff and admin can't buzz.

## What each role can do

| Action | Team | Staff | Admin |
| --- | :-: | :-: | :-: |
| See the public event page | yes | yes | yes |
| Buzz, pick a buzzer sound | own team | | |
| See the live game: question number, buzz order, scores | yes | yes | yes |
| See prepared question text, answers and pictures | | yes | yes |
| Show the projector screen (`/stage`) | | yes | yes |
| Full leaderboard during the game | if the event allows it | yes | yes |
| Run the game: go live, next question, lock, reset, change round, end | | yes | yes |
| Control the stage: reveal the answer, show rounds or leaderboard | | yes | yes |
| Score answers: correct, wrong, undo | | yes | yes |
| Adjust a score by hand | | running event only | any event |
| Read an event's results | | yes | yes |
| Create, edit or delete events | | | yes |
| Open check-in, move back to draft, resume an ended event | | | yes |
| Add, edit or delete teams; set passwords | | | yes |
| Add, edit, reorder or delete rounds and their questions; upload question pictures | | | yes |
| Pick the stage theme | | | yes |
| Change organisation name and website | | | yes |

Without `STAFF_PASSWORD`, only the admin password works on `/staff`, so the admin runs everything.

## Where it's enforced

Every API route checks the role on the server with `requireRole()` in `src/lib/auth.ts`. Hiding a button in the UI is never the only guard.

| Route | Allowed |
| --- | --- |
| `POST /api/auth/staff`, `POST /api/auth/team` | Anyone (password checked) |
| `GET /api/auth/me`, `POST /api/auth/logout` | Anyone |
| `GET /api/state`, `GET /api/stream` | Signed in. Teams get the team view, staff and admin get the staff view |
| `POST /api/team` (buzz, sound), `GET /api/team` (own final standing) | Team |
| `POST /api/game` (host and scorer actions) | Staff, admin |
| `GET /api/images/[id]` (question pictures) | Staff, admin |
| `GET /api/admin/events/[id]`, `GET /api/admin/events/[id]/results` | Staff, admin |
| Everything else under `/api/admin` | Admin |

### Teams never see answers

The live snapshot is built in two versions (`buildSnapshot()` in `src/lib/game.ts`). The team version has `staff: null`, so question text and answers aren't sent to team devices at all. `src/lib/hub.ts` caches and streams the two versions separately. Question pictures are served only to staff and admin, since a picture can give the question away, and the stage page needs a staff sign-in. Revealing the answer on stage sends phones only a `revealed` flag, never the answer.

Uploaded pictures are checked by their first bytes and must be PNG, JPEG, WebP or GIF. SVG is refused because it can carry script, and pictures are served with `nosniff` and a sandboxing CSP.

### Teams are scoped to one event

A team belongs to exactly one event. Its login only works while that event is open for check-in or live. Once the event ends, existing sessions can read their own final standing. New team sign-ins and game actions require an active event. Usernames only need to be unique within an event, so next year's event can reuse them without clashing with the old ones.

## Sessions and signing out

- Login cookies are HMAC-signed with `SESSION_SECRET`. They're `httpOnly`, `sameSite=lax`, `secure` in production, and last 14 hours.
- Each cookie carries a fingerprint of the password it was issued for:
  - **Changing a team's password** (Admin > Event > Teams > edit) signs that team out on every device.
  - **Changing `ADMIN_PASSWORD` or `STAFF_PASSWORD`** in Vercel and redeploying signs out every device that used it.
  - **Rotating `SESSION_SECRET`** signs out everyone.
- Passwords are hashed with scrypt and a random salt. Generated team passwords are shown once when created, so copy them or download the CSV then.

## Good practice on the day

- Give volunteers the staff password, not the admin one. They can run the game but can't touch teams or events.
- Use long random values for `ADMIN_PASSWORD` and `SESSION_SECRET` (`openssl rand -hex 32`).
- After the event, rotate `STAFF_PASSWORD` so volunteers' devices are signed out.

## Known limits

- There is one admin password and one staff password, shared by everyone who holds them. The app doesn't log who did what beyond the scoring log.
- Staff access covers whichever event is live; there's no per-event staff.
- One organisation per deployment. Another club should deploy its own copy with its own database.

Per-person accounts, per-event staff and multi-organisation support would each need a users table and are left for later.
