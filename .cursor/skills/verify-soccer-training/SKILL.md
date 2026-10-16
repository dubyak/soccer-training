---
name: verify-soccer-training
description: "Drive the soccer training board in Chrome and prove Train, drill save, Progress, and Me. Use when checking layout, a saved score after reload, or the three-tab navigation. Playwright is not part of this harness."
---

# Verify soccer training

The board is a static site in `public/`. Scores for a signed-out player live in `localStorage` key `soccer-training-v1`. Routing is the URL hash.

## Launch

From the repo root:

```bash
cd public && python3 -m http.server 8080
```

Ready when `curl -sf -o /dev/null http://127.0.0.1:8080/` returns. The drills file is `GET /drills.json`. No database migration runs for the signed-out board.

Tear the server down with the pid you started. Do not kill every `python3`.

## Doctor

```bash
curl -sf -o /dev/null http://127.0.0.1:8080/ && curl -sf -o /dev/null http://127.0.0.1:8080/drills.json && test -x /usr/bin/google-chrome-stable
```

Use `/usr/bin/google-chrome-stable`. The `google-chrome` wrapper pins a shared profile and will hang.

## Drive

```bash
node .cursor/skills/verify-soccer-training/drive.mjs --port 8080 --out /opt/cursor/artifacts/pr1
```

The script launches headless Chrome with its own user-data-dir, sets the layout viewport with `Emulation.setDeviceMetricsOverride`, and clicks the real buttons. Viewports are 390x844, 844x390, 820x1180, 1180x820, and 1440x900.

Warm-up save path, in order:

1. Open `#/drill/warmup-juggling`.
2. Set `[data-score-input]` to `17`.
3. Click the button whose text is `SAVE SCORE`.
4. Reload the same hash.
5. Read `17 juggles` on screen and `score === 17` in `localStorage`.

Reps layout path opens `#/drill/day1-open-hips-different-change-of-direction-move` and measures `.dock .action-dock > *` against the viewport and `.video-frame`.

## Evidence

The script writes `report.json` plus PNGs into `--out`. A passing row has `"pass": true`. Proof of a save is the reload screenshot and the stored score, not the click alone.

Keep the PNGs. Cleanup deletes only the Chrome profile.

## Cleanup

The driver kills the Chrome pid it spawned and removes that run's user-data-dir. Stop the http server separately.

## Helpers

`drive.mjs` is the only helper. Invoke it with the command in Drive.
