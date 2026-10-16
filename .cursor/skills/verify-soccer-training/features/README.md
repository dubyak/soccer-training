# Soccer training verification map

Drive the signed-out board from `http://127.0.0.1:8080`. Launch and doctor steps are in `../SKILL.md`.

## Baseline preconditions

- `python3 -m http.server 8080` is serving this checkout's `public/` directory.
- Chrome is `/usr/bin/google-chrome-stable`.
- `localStorage` starts empty for the run. The driver clears `soccer-training-v1` before a save.
- Do not point the driver at the live Supabase project to create users.

## Driving conventions

- Use `node .cursor/skills/verify-soccer-training/drive.mjs --port 8080 --out <dir>`.
- The driver clicks visible buttons and reads the page after reload.
- A layout pass means every control in `.dock .action-dock` is fully inside the viewport and does not intersect `.video-frame`.

## Features

- `train.md` covers the Train tab, Next up, and the three-tab row.
- `drill.md` covers the pinned Start and Save column, including phone landscape.
- `progress.md` covers the score list reached from a drill.
- `me.md` covers the signed-out profile screen and the old account hashes.
