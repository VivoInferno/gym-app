# Standing rules (from Colby)
- Free, personal, offline-first; his data stays on his device. No accounts, no analytics, no secrets in this public repo.
- Units: lbs. Phone-first, dark-friendly, large tap targets, fast logging (pre-filled with targets).
- Program (confirmed 2026-12-04): Schedule A Strength = 3x5, Schedule B Hypertrophy = 2x10, fixed numbers (no ranges), 5 lb steps. See `PROGRAM_DEFAULTS` in logic.js.
- Progression: every set hits target reps at target weight -> +5 lb (+2.5 lb dumbbell and arm/isolation work).
- Shared exercises keep separate progress per schedule; PR is shown per schedule and overall.
- Small releases; tell him to close and reopen the Home Screen app after each release.

- Session PR (v1.1): the line under each exercise is the best session for that schedule, grouped as "N x reps @ weight lb" (joined by " & ", heaviest first). Best session = heaviest top set, then highest volume (weight × reps of all working sets), then most recent. Until a session is logged, seed from the starting program (e.g. "3 x 5 @ 145 lb"). A and B stay separate; overall is also shown on the exercise screen when it differs. Dumbbell / per-leg notes stay on the line.
