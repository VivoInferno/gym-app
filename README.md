# Gym

A free, personal workout tracker. A static, client-only PWA: no build step, no backend, no accounts, no analytics.
Works as an iPhone Home Screen app and in any desktop browser (including Windows).

**Live:** https://vivoinferno.github.io/gym-app/

## What it does
- Tap a schedule (**A Strength** 3×5, **B Hypertrophy** 2×10), then a day (**Legs / Torso / Arms**).
- The day's exercises show your PR as a session line (e.g. "3 x 5 @ 145 lb", or "1 x 5 @ 150 lb & 2 x 5 @ 145 lb" when sets differ). Until you log a session, that line is the starting program.
- Tap an exercise: PRs (this schedule and overall), target, a progression suggestion, and one row per set pre-filled with the target. Tap **Log all sets as shown**, or adjust weight/reps with the steppers or by typing, and tick each set.
- Progression rule: when every set hits the target reps at the target weight, next time is +5 lb (+2.5 lb on dumbbell and arm/isolation work). Step sizes are editable per exercise.
- The PR is the best session for that schedule: heaviest top set, then highest volume, then most recent. It starts from the program (e.g. 3 x 5 @ 145 lb) and updates from logged working sets. Est. 1RM (Epley) is shown on the exercise screen.
- **Progress** tab: per exercise graph of top weight, est. 1RM or volume over time, for this month / 3 months / all time, per schedule or both. The overview shows an overload check (first vs latest session in the range) for every exercise.
- History (with delete), Export / Import (JSON), edit targets in-app, restore default targets.

## Data
Everything is stored on the device in `localStorage` under the fixed key `gym-app-state-v1` (never renamed). `normalize()` in `logic.js` fills new fields as optional defaults so old data always loads. Use **Settings > Export** for a backup.

## Layout
```
index.html  styles.css  manifest.json  sw.js   # shell + service worker (CACHE name must match APP_VERSION)
logic.js    # pure logic: program defaults, normalize, PRs, progression, series (unit-tested in Node)
app.js      # UI, routing, storage, service worker registration; exposes window.__app
icons/      tests/  docs/
```
The program lives in `PROGRAM_DEFAULTS` at the top of `logic.js`.

## Tests
`tests/run_all.sh`: Node unit tests, Playwright e2e on Chromium and WebKit (iPhone 15), and the deploy-while-open update flow.
`python3 tests/v1_e2e.py <url> <chromium|webkit>` also runs against the live URL.

## Release
Bump `APP_VERSION` in `app.js` and `CACHE` in `sw.js` together (a unit test enforces the match), add any new shell file to `ASSETS` in `sw.js`, run the suite, commit, push `main`, then poll the live `sw.js` for the new cache name. On the iPhone, close and reopen the Home Screen app once to pick up a release.
