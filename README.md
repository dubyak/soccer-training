# Soccer Training

A mobile-first static web app for solo soccer practice. It runs out of `public/` with plain HTML, CSS, and JavaScript, and optionally connects to a Supabase backend for player accounts, teams, and weekly leaderboards.

## What you can do

- Work through a juggling warm-up and three training sessions (46 drills total across dribbling, ball mastery, first touch, and turns).
- Run the built-in countdown timer, stopwatch, or 1-minute rep counter on each drill screen.
- Save scores on your device as a guest or sync them to an account across devices.
- Track total saves, weekly saves, recent practice, and personal bests.
- Create or join a team with a 6-character code and compare weekly activity on a team leaderboard.

## Quick start

Clone the repository:

```bash
git clone <repository-url> soccer-training
cd soccer-training
```

### Run locally with Python

```bash
cd public && python3 -m http.server 8080
```

Open `http://localhost:8080`. Without Supabase configured, the app works immediately in guest mode using browser `localStorage`.

### Run with Docker

```bash
docker build -t soccer-training .
docker run --rm -p 8080:8080 -e PORT=8080 soccer-training
```

Open `http://localhost:8080`. The Docker image uses `nginx:alpine`, binds to `$PORT` (default `8080`), hashes the `.js` and `.css` files at startup to stamp `?v=__ASSET__` query strings, and serves `public/` with `no-cache` on HTML, JS, and CSS and a 7-day cache on media, JSON, and image files.

## Screenshots

![Train tab, drill screen and Progress tab](docs/images/showcase.png)

Full-size screens: [Train](docs/images/train.png), [Drill](docs/images/drill.png), [Progress](docs/images/progress.png).

Drill demo videos are not included in this repository. The drill video area shows a placeholder in this copy unless `videos.baseUrl` is configured in `public/config.js`.

## How it works

### Training flow

The app has three tabs: **Train** (`#/`), **Progress** (`#/progress`), and **Me** (`#/me`). Older hash links (`#/account`, `#/team`, `#/leaderboard`) redirect to `#/me` with a notice.

- **Train tab**: Shows a "Next up" card, links to the three sessions, and the three most recent saves. "Next up" points to the warm-up (`Juggling Box`) until it is logged today, then resumes any session already started today that still has unlogged drills, or advances to the next session in order (`Session 1` -> `Session 2` -> `Session 3`).
- **Session view**: Lists all drills for a session grouped by section (`Dribbling`, `First Touch/Turns`, `Ball Mastery`, `First Touch`), showing each drill's mode, personal best, and whether it has been logged.
- **Drill screen**: Displays the drill title, session position, personal best, last saved timestamp, video area, setup and focus notes from `public/drills.json`, and previous/next navigation. Drills with an alternate clip (such as the beginner clip for `Juggling Box`) provide toggle chips to switch between clips.

### Timers and saving scores

Each drill uses one of three scoring panels docked at the bottom of the drill screen:

- **Warm-up timer (`timer`)**: A countdown clock (10 minutes for `Juggling Box`) with a numeric input. Entering a positive number and tapping **SAVE SCORE** logs the count.
- **Timed speed drill (`speed`)**: A stopwatch measuring up to 5 clean runs in hundredths of a second. Stopping the clock records a lap; tapping **SAVE DRILL** saves the fastest (lowest) lap as the score and stores all captured laps in `details.laps`. Lower scores are better.
- **1-minute rep drill (`reps`)**: A 60-second countdown timer with an **ADD 1 GOOD REP** button that is active only while the clock is running with time remaining. Tapping **SAVE SCORE** saves the rep count, resets the timer and counter, and advances the set counter on multi-set drills (3 sets for Ball Mastery drills). Higher scores are better.

Navigating to another route stops and resets a running timer; a paused timer keeps its state. Saving a score updates the view and local storage immediately and shows a short toast when it sets a new personal best.

### Progress tab

The **Progress** tab shows total saves, saves from the last 7 days, a card linking back to the most recent drill, and the full history in reverse chronological order. Selecting a saved entry or tapping **See all scores** on a drill screen opens `#/progress/<drillId>` to filter the list to that drill.

### Guest play and signed-in accounts

Players can use the app without an account. Guest scores are saved in `localStorage` under `soccer-training-v1`.

On the **Me** tab, players can create an account or sign in with a username (3 to 20 lowercase letters, numbers, or underscores) and a password (at least 6 characters). The client maps the username to `<username>@players.soccer-training.invalid` for Supabase password auth and stores the username in user metadata.

- **Migrating guest scores**: When a signed-in player loads records, any guest saves in `soccer-training-v1` that are not yet on the server (matched by `clientId` or the legacy `drillId|createdAt|score` key) are upserted to `public.entries` using `(user_id, client_id)` conflict handling. After the upload and reload succeed, the guest storage key is cleared. If the upload fails with a retryable error (network outage, 5xx, 401, 408, or 429), guest saves stay in local storage and retry on the next load. If the server rejects them with a permanent error (400, 403, 409, 410, 413, 415, 422, or constraint violations `23514`/`23505`), a notice is displayed and the rejected guest copy is dropped.
- **Local cache and offline queue**: Signed-in players cache up to 20 entries per drill under `soccer-training-v1:<userId>`, keeping the personal best and newest saves, while fetching full history from Supabase in pages of 1,000 rows. Each new save is first written to a per-user pending queue (`soccer-training-pending-v1`, tagged with `ownerId`) before uploading. Successful uploads and permanent rejections remove the item from the queue; temporary failures leave it queued for automatic retry on the next load, scoped strictly to that player's `ownerId`. If browser storage is full or blocked, pending items and records are held in memory for the current session and a warning banner is shown.
- **Server-side `received_at` timestamps**: Every entry keeps the player's client-side `created_at` timestamp alongside a server-managed `received_at` column. A database trigger sets `received_at` to `now()` on insert and locks it on update. Both the weekly count in the app and the SQL leaderboard evaluate the 7-day window using `least(created_at, received_at)` between `now() - 7 days` and `now()`. Older migrated saves do not inflate the current week, and a clock set in the future cannot push saves into future days.

### Teams and weekly leaderboard

Signed-in players can manage team membership on the **Me** tab:

- Create a team (1 to 40 characters) to get a generated 6-character uppercase alphanumeric join code.
- Join an existing team with its 6-character code, switch teams, or leave the current team. Each player belongs to at most one team.
- View the team **Leaderboard**, which ranks teammates by saves in the last 7 days, then distinct practice days in the last 7 days, then username, and also shows each player's all-time best `Juggling Box` score.

### Avatars

Signed-in players can upload or remove a profile photo on the **Me** tab. The browser center-crops the selected image to a 256x256 JPEG (`0.85` quality), uploads it to the private `avatars` storage bucket at `<user_id>/avatar.jpg`, and saves that path on `profiles.avatar_path`. When no photo is set, the profile displays the first two uppercase letters of the username.

### Supabase schema and row-level security

The four migrations in `supabase/migrations/` define the backend:

- `public.profiles`: `id` (references `auth.users` with cascade delete), unique lowercase `username`, nullable `team_id` (references `public.teams`), nullable `avatar_path` (constrained to `<id>/avatar.jpg`), and `created_at`. Created automatically by a trigger on `auth.users`. RLS allows authenticated users to read their own profile and teammates on the same non-null team (via a `SECURITY DEFINER` `my_team_id()` helper). Direct inserts, deletes, and username updates are revoked; players may only update their own `avatar_path`.
- `public.teams`: `id`, `name`, unique 6-character `join_code`, `created_by`, and `created_at`. RLS allows authenticated users to read only their current team. Direct inserts, updates, and deletes are revoked; all changes go through the `create_team`, `join_team`, and `leave_team` RPCs.
- `public.entries`: drill scores with `user_id`, `client_id` (unique per user), drill metadata, `entry_type` (`speed` or `count`), positive `score` check (`score > 0`), `value_label`, `details` (`jsonb`), `created_at`, and trigger-managed `received_at`. RLS allows authenticated users to select, insert, and delete only their own rows; updates are revoked.
- `avatars` storage bucket: private bucket limited to `image/jpeg` files up to 204,800 bytes. Policies on `storage.objects` restrict select, insert, update, and delete to authenticated users accessing only `<auth.uid()>/avatar.jpg`.
- `anon` access to `public.profiles`, `public.teams`, `public.entries`, and the RPC functions is revoked. `team_leaderboard()` and team mutation RPCs run as `SECURITY DEFINER` with an empty `search_path` and are executable only by `authenticated`.

## Configuration

Runtime settings live in `public/config.js` (see `public/config.example.js` for the template):

```js
export const supabasePublic = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  anonKey: "YOUR-ANON-KEY",
};

export const videos = {
  baseUrl: "",
};
```

- `supabasePublic.url` and `supabasePublic.anonKey`: your Supabase project URL and anon key from **Project Settings > API**. The anon key is public by design because browsers send it directly and access is enforced by row-level security, but you must supply your own project's key. Never put a `service_role` key in `public/config.js` or any client file.
- `videos.baseUrl`: optional base URL for a folder or storage bucket serving `<clip name>.mp4` files matching the `video` fields in `public/drills.json` (for example `https://videos.example.com/drills` serving `FreestyleBox.mp4`). Leave it empty (`""`) to display the built-in placeholder.

### Applying migrations to a Supabase project

Using the Supabase CLI:

```bash
supabase link --project-ref YOUR-PROJECT-REF
supabase db push
```

Alternatively, run the four files in `supabase/migrations/` in filename (timestamp) order using the Supabase SQL Editor.

Because accounts sign up with username-derived addresses (`<username>@players.soccer-training.invalid`) and no email confirmation step, disable **Confirm email** under **Authentication > Providers > Email** in your Supabase project (this matches `enable_confirmations = false` in `supabase/config.toml`).

## Tests

Run the rules and migration checks with Node.js (no extra dependencies required):

```bash
node scripts/check-rules.mjs
```

This tests routing, session selection, timer state transitions, cache capping, offline queue handling, weekly timestamp rules, vendored Supabase checks, and guard assertions on `supabase/migrations/20261016140000_entry_guards.sql`.

The cache-busting integration check is in `scripts/check-cache.mjs`:

```bash
node scripts/check-cache.mjs
```

This script verifies `nginx.conf` headers and `__ASSET__` markers, then starts a local server and launches headless Chrome to verify recovery from a stale cached `account.js`. It invokes `/usr/bin/google-chrome-stable` directly, so it requires Google Chrome installed at that path (typical on Linux; on macOS or other systems where Chrome is elsewhere, it will fail unless Chrome is available at that path).

## Repository layout

- `public/index.html`, `public/app.css`, `public/app.js`: single-page app shell, styles, views, and timers
- `public/rules.js`: pure state, routing, caching, offline queue, and weekly window logic
- `public/account.js`: Supabase auth, score sync, guest migration, teams, leaderboard, and avatar upload
- `public/drills.json`: 46 drills across the warm-up and Sessions 1 to 3
- `public/config.js`, `public/config.example.js`: Supabase and optional video base URL configuration
- `public/vendor/supabase.js`, `public/vendor/README.md`: vendored `@supabase/supabase-js` 2.118.0 browser bundle
- `public/icon.png`, `public/favicon.ico`, `public/50x.html`: app icon and static error page
- `supabase/migrations/`: SQL migrations for tables, triggers, RLS policies, RPCs, and avatar storage
- `supabase/config.toml`: Supabase local development configuration
- `scripts/check-rules.mjs`: Node.js unit and migration guard checks
- `scripts/check-cache.mjs`: headless Chrome cache-busting check
- `scripts/docker-entrypoint.sh`: startup script that binds `$PORT` and stamps `__ASSET__` versions
- `Dockerfile`, `nginx.conf`: `nginx:alpine` image and caching configuration
