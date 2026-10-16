# Progress

Progress is the only history screen. A drill links here instead of keeping its own log.

## Sub-features

- `progress-drill` lists one drill's saves.
- `progress-all` lists every save.

## How to get to it (user POV)

- Choose the Progress tab.
- On a drill, choose `See all scores`.

## Driving it with Chrome

Preconditions:

- A warm-up score of 17 is already stored in this browser profile.

- **Open the drill log.** Choose `See all scores` on the warm-up. The hash becomes `#/progress/warmup-juggling` and the page includes `17 juggles`.
- **Proof.** `drill-progress.png` and the `see-all-scores` row.

## Gotchas

- The list is the saved rows, not a second copy embedded on the drill.
- A hash for an unknown drill id still opens Progress and does not invent a session title.
