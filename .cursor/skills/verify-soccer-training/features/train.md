# Train

Train is the home tab. It shows the next drill and the three sessions.

## Sub-features

- `train-open` shows Next up and three colored session cards. A session started today stays next up until its drills are saved.
- `train-tabs` shows Train, Progress, and Me on one row.

## How to get to it (user POV)

- Open the site root.
- Choose the Train tab.

## Driving it with Chrome

Preconditions:

- The board is healthy at `http://127.0.0.1:8080`.
- The viewport is 390 by 844.

- **Open Train.** Go to `#/`. The heading area includes `Next up`.
- **Read the tabs.** The tab buttons read `Train`, `Progress`, and `Me`. Their tops match and each height is at least 44.
- **Proof.** `drive.mjs` writes `train-phone.png` and a `train-tabs-390` row.

## Gotchas

- Window size is not the layout viewport. The driver must set device metrics.
- A wrapped tab row fails the check even if the labels are present.
