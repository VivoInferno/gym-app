# Standing rules (from Colby)
- Free, personal, offline-first; his data stays on his device. No accounts, no analytics, no secrets in this public repo.
- Units: lbs. Phone-first, dark-friendly, large tap targets, fast logging (pre-filled with targets).
- Program (confirmed 2026-12-04): Schedule A Strength = 3x5, Schedule B Hypertrophy = 2x10, fixed numbers (no ranges), 5 lb steps. See `PROGRAM_DEFAULTS` in logic.js.
- Progression: every set hits target reps at target weight -> +5 lb (+2.5 lb dumbbell and arm/isolation work).
- Shared exercises keep separate progress per schedule; PR is shown per schedule and overall.
- Small releases; tell him to close and reopen the Home Screen app after each release.

- Session PR (v1.1): the line under each exercise is the best session for that schedule, grouped as "N x reps @ weight lb" (joined by " & ", heaviest first). Best session = heaviest top set, then highest volume (weight × reps of all working sets), then most recent. Until a session is logged, seed from the starting program (e.g. "3 x 5 @ 145 lb"). A and B stay separate; overall is also shown on the exercise screen when it differs. Dumbbell / per-leg notes stay on the line.

## v1.2 (2026-12-09)
- Keep Schedule A Strength / B Hypertrophy as the first tap. Second tap: Chest & Tris, Legs, Back & Bis (replaces Legs/Torso/Arms). Both schedules use Colby's own exercise list, in his order.
- Old-program exercises not in his list (Romanian deadlift, DB Bulgarian split squat, incline DB curl, cable overhead triceps extension) are hidden by default but kept, with their logs.
- He logs whatever he hits. No progression suggestion. Always 3 set rows by default (B still aims 10 reps, A 5).
- Notes notation: "W xN" with N = 1, 2, 3 means N sets of 10 reps; other N = one set of N reps to failure. Bare number = bodyweight set. "+2" = partial reps (note). "WU" = warm-up, excluded. "Pl" = plates per side. Trailing "x" = unknown reps, skipped from PR.
- Notes are parsed into a "From notes" baseline dated 2026-12-08, shared by A and B: starting PR and pre-fill until real logs in that schedule. Verbatim notes shown as "From your notes".
