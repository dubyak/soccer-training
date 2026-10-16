# Drill

A drill page plays the video above a footer that holds the timer and the save controls.

## Sub-features

- `drill-save` stores a warm-up score and shows it after reload.
- `drill-pin` keeps Start and Save inside the viewport at every supported size.
- `drill-empty-video` shows coming soon and no play control.

## How to get to it (user POV)

- From Train, choose Next up or open a session and choose a drill.
- Warm-up is `#/drill/warmup-juggling`.
- A reps drill is `#/drill/day1-open-hips-different-change-of-direction-move`.
- A drill with no file is `#/drill/day3-choose-2-other-turns-touches-to-repeat-or-test-your-high-score`.

## Driving it with Chrome

Preconditions:

- The board is healthy at `http://127.0.0.1:8080`.
- Guest storage is empty.

- **Save a score.** On the warm-up, type `17` in `[data-score-input]` and choose `SAVE SCORE`.
- **Reload.** Load the same hash again. The page reads `17 juggles`, and `localStorage["soccer-training-v1"]["warmup-juggling"]` contains `score: 17`.
- **Leave a running timer.** Choose `START TIMER`, then Train, then the warm-up again. The button reads `START TIMER` and the log did not gain a row.
- **Keep a draft.** Type `12` and choose `START TIMER`. The field still reads `12`.
- **Blank save.** Clear the field and choose `SAVE SCORE`. The footer reads `Enter a score to save.` and the log is unchanged. `0` and `-3` do not save and do not show that sentence.
- **Sets.** On `day2-sole-touch-box-one-foot`, Add 1 before Start leaves the count at 0. Start, Add 1, and Save moves the label to set 2 and clears the count.
- **Speed.** On the five-rep dribble, a sixth start stays disabled, and Save stays disabled while a rep is running.
- **Beginner.** Choose the Beginner chip. The video `src` contains `FreestyleBoxBeginner`. Choose it again and the drill video returns.
- **Check the footer.** At 390x844, 844x390, 820x1180, 1180x820, and 1440x900, every node in `.dock .action-dock` is inside the viewport and does not intersect `.video-frame`.
- **Empty video.** The coming-soon drill has no `.play` button.
- **Proof.** `save-*.png`, `reload-*.png`, and `drill-*.png` in the output directory.

## Gotchas

- At 844x390 the video may shrink to nothing. The controls still have to be fully visible.
- `SAVE SCORE` with an empty field does not write a row. Proof uses a positive score.
- Do not treat a toast as the saved score. Read the page after reload.
