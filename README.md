# Soccer Training

A mobile-first web app for kids' solo soccer practice, built with plain HTML, CSS, and JavaScript out of `public/`. It works immediately offline in guest mode using `localStorage`, and optionally connects to Supabase for player accounts, teams, and weekly leaderboards.

![Train tab, drill screen, and Progress tab](docs/images/showcase.png)

*Full-size screens: [Train](docs/images/train.png) | [Drill](docs/images/drill.png) | [Progress](docs/images/progress.png). Drill demo videos are omitted from this repo unless `videos.baseUrl` is set in `public/config.js`.*

## What you can do

- **46 guided drills:** A juggling warm-up (`Juggling Box`) plus three structured sessions covering dribbling, ball mastery, first touch, and turns.
- **Three built-in timers:** A 10-minute warm-up countdown, a multi-lap speed stopwatch (saves your fastest lap), and a 60-second rep counter with multi-set tracking.
- **Guest or synced progress:** Track total saves, weekly saves, recent practice, and personal bests on-device, or sign in to sync across devices.
- **Teams & weekly leaderboards:** Create or join a team with a 6-character code and compare weekly activity plus all-time juggling bests.

## Quick start

```bash
git clone https://github.com/dubyak/soccer-training.git
cd soccer-training
cd public && python3 -m http.server 8080
```

Open `http://localhost:8080`. Without Supabase configured, the app runs immediately in guest mode.

### Run with Docker

```bash
docker build -t soccer-training .
docker run --rm -p 8080:8080 -e PORT=8080 soccer-training
```

The container uses `nginx:alpine`, binds to `$PORT` (default `8080`), stamps `?v=__ASSET__` cache-busting hashes onto `.js` and `.css` at startup, and serves `public/`.

## How it works

Three hash-routed tabs keep the interface simple on a phone: **Train** (`#/`), **Progress** (`#/progress`), and **Me** (`#/me`).

```mermaid
flowchart LR
  train["Train Tab<br/>Next-up card + 3 sessions<br/>46 drills in drills.json"] --> drill["Drill Screen<br/>Warm-up timer, speed laps,<br/>or 1-min rep counter"]
  drill --> local[("Guest Mode<br/>localStorage")]
  local -->|optional sign-in| queue["Per-user Offline Queue<br/>Retryable sync + guest migration"]
  queue <--> sb[("Supabase Backend<br/>Auth, RLS tables, team leaderboard")]
```

- **Smart "Next up" flow:** Points to the warm-up until logged today, resumes any started session with remaining drills, or advances `Session 1 -> Session 2 -> Session 3`.
- **Resilient offline sync:** Signed-in saves write to a per-user pending queue first so flaky mobile connections never drop a drill score, and guest scores automatically migrate on sign-in.
- **Tamper-resistant weekly windows:** Server-side `received_at` timestamps ensure old migrated saves or future-dated device clocks cannot skew the 7-day leaderboard.

## Optional Supabase configuration

Runtime settings live in `public/config.js` (template in `public/config.example.js`):

```js
export const supabasePublic = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  anonKey: "YOUR-ANON-KEY",
};

export const videos = {
  baseUrl: "",
};
```

Never put a `service_role` key in client files; access is enforced by Postgres row-level security. Because accounts use username-only sign-up (`<username>@players.soccer-training.invalid`), disable **Confirm email** under **Authentication > Providers > Email** in Supabase, then apply migrations:

```bash
supabase link --project-ref YOUR-PROJECT-REF
supabase db push
```

<details>
<summary>Supabase schema, RLS policies, avatars, and offline queue details</summary>

### Schema and row-level security (`supabase/migrations/`)

- `public.profiles`: `id` (FK `auth.users`), unique lowercase `username`, nullable `team_id`, nullable `avatar_path` (`<id>/avatar.jpg`), created automatically via trigger. RLS lets players read their own profile and teammates on the same team (via `SECURITY DEFINER` `my_team_id()`); direct inserts/deletes and username edits are revoked.
- `public.teams`: `id`, `name`, unique 6-character `join_code`, `created_by`. Mutations go strictly through `create_team`, `join_team`, and `leave_team` RPCs.
- `public.entries`: drill scores with `(user_id, client_id)` idempotency, positive score checks, `details` JSONB (such as speed laps), `created_at`, and trigger-locked `received_at`. Weekly counts evaluate `least(created_at, received_at)` across the last 7 days.
- `avatars` bucket: private JPEG bucket (<= 204,800 bytes) center-cropped in-browser to 256x256, scoped strictly to `<auth.uid()>/avatar.jpg`.
- `anon` access to tables and RPCs is revoked; `team_leaderboard()` and team RPCs run as `SECURITY DEFINER` with an empty `search_path` for `authenticated` only.

### Guest migration and offline queue

Guest saves (`soccer-training-v1`) upsert to `public.entries` on sign-in matched by `clientId` or legacy `drillId|createdAt|score`. Temporary errors (network, 5xx, 401, 408, 429) keep items queued for retry; permanent errors (400, 403, 409, 422, constraint violations) show a notice and drop rejected copies. Signed-in caches retain up to 20 entries per drill under `soccer-training-v1:<userId>`, and pending saves tag `ownerId` so accounts never bleed into each other.

</details>

## Tests & layout

Run unit and migration guard checks with Node.js (zero dependencies):

```bash
node scripts/check-rules.mjs
```

*(There is also a headless Chrome cache-busting check in `scripts/check-cache.mjs` targeting Linux's `/usr/bin/google-chrome-stable`.)*

- `public/index.html`, `public/app.css`, `public/app.js`: SPA shell, styles, views, and timers
- `public/rules.js`: Pure state, routing, caching, offline queue, and weekly window logic
- `public/account.js`: Supabase auth, sync, guest migration, teams, leaderboard, and avatar upload
- `public/drills.json`: 46 drills across warm-up and Sessions 1 to 3
- `public/vendor/supabase.js`: Vendored `@supabase/supabase-js` browser bundle
- `supabase/migrations/`: SQL schema, triggers, RLS policies, and RPCs
- `Dockerfile`, `nginx.conf`, `scripts/docker-entrypoint.sh`: Container build and asset hashing

Licensed under the [MIT license](LICENSE).
