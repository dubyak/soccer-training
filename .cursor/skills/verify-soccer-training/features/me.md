# Me

Me is the profile, team, and leaderboard screen.

## Sub-features

- `me-signed-out` shows the username form.
- `me-legacy` sends `#/account`, `#/team`, and `#/leaderboard` to `#/me`.
- `me-team` hides Create team and Join team until Change team, once a team is loaded.

## How to get to it (user POV)

- Choose the Me tab.
- Old links still use `#/account`, `#/team`, or `#/leaderboard`.

## Driving it with Chrome

Preconditions:

- The player is signed out. This harness does not create a live Supabase user.

- **Open Me.** Go to `#/me`. The page shows `Me` and the username field.
- **Follow an old link.** Open `#/team`. The address bar becomes `#/me`. The tab row is still Train, Progress, Me.
- **Proof.** `legacy-me.png`.

## Gotchas

- Signed-in team behavior needs a local Supabase stack. Do not write test users to the project in `public/config.js`.
- If that stack is not running, report the team gate, the guest upload, and the avatar fallback as not driven. Do not mark them passed from the signed-out form.
- A guest score uploads once, including when the account already has other rows. The guest key is removed only after that upsert succeeds. `scripts/check-rules.mjs` covers the merge. It does not open the live project.
- A missing `avatar_path` column (Postgres `42703`) still loads the profile id and shows the username with initials.
