# Testing

| Command | What it does |
| --- | --- |
| `npm run check` | Lint, types, unit tests and tests against the real Stockfish |
| `npm run test:e2e` | Drives the built app with mouse and keyboard. Screenshots go to `test-results/shots` |
| `npm run smoke -- <StockChess.exe>` | Plays, saves, restarts and resumes in a packaged build |
| `node scripts/update-test.mjs` | Builds two versions and upgrades between them through a local server, including refused and interrupted updates. About 15 minutes |
| `npm run soak -- 30` | Plays, reviews and calculates in the real app for 30 minutes and records memory |
| `npm run calibrate -- 300` | Measures ratings by playing bots against each other. See [ELO.md](ELO.md) |

## What the audits cover

| Question | Where | How |
| --- | --- | --- |
| Are the rules of chess right? | `tests/engine/rules-audit.test.ts`, `tests/unit/chess-rules.test.ts` | Legal moves are compared with Stockfish in tricky positions and random games. Set `AUDIT_GAMES=150` for the full run of about 23,000 positions. Endings, repetition, timeouts and draw offers have their own tests |
| Do overlapping abilities stay correct? | `tests/unit/overlap.test.ts` | 150 random bots with up to 40 abilities and 60,000 random steps. Limits, stacking, expiry and saved state are checked throughout |
| Does every bot setting change something? | `tests/unit/bot-settings.test.ts` | One test per setting, trigger and action. The suite fails when a setting has no test |
| Do old saves still load? | `tests/unit/saves.test.ts`, `tests/unit/classic.test.ts` | Uses files written by the first 0.1.0 build (`saves-v1`) and by the released 0.1.0 (`saves-v2`): bots, settings and an unfinished match |
| Do old bot battles survive their removal? | `tests/unit/saves.test.ts`, `tests/e2e/old-saves.spec.ts` | The history limit never removes them, even when asked to. In the real app, three battles saved by 0.1.0 with a limit of one stay on disk, are listed and can be analysed, and the leaderboard file is unchanged |
| Do classic bots keep their strength? | `tests/unit/classic.test.ts`, end-to-end tests | A classic bot with abilities forced in still sends the same Elo after checks, captures, undo and resume. In the real app, Knight stays at 1600 through a check |
| Are review classes right? | `tests/unit/review-classes.test.ts`, `tests/engine/review.test.ts`, end-to-end tests | Every class rule and its exceptions, sacrifice and recapture detection, the legality of every book line, and save format 3. With the real Stockfish, Légal's trap and Morphy's Opera Game get Book openings, Brilliant queen sacrifices and no errors for the winner, and the review time is compared with 0.2.0's. In the real app, a badge appears on the board |
| Does the move calculator work? | `tests/unit/position.test.ts`, `tests/engine/calculator.test.ts`, end-to-end tests | FEN reading and writing, castling and en passant kept only when possible, every legality rule, checkmate and stalemate, editing, lines from White's view and numbered. With the real Stockfish: mates in one for both sides, distinct lines, the same answer in a new process with other settings, and the time of each depth. In the real app: a position placed square by square and by dragging, a mate found, an impossible and a finished position explained, moves played and taken back, and Calculate from here in a review |
| Is the review repeatable? | `tests/unit/review.test.ts`, `tests/engine/review.test.ts`, `tests/e2e/review-repeat.spec.ts` | The review asks for one thread, its own 64 MB, depth and node limits and no time limit, and clears the engine's memory once per review. The same game reviewed three times, in new engine processes with 1 to 8 threads and 16 to 1024 MB, and after live searches, gets identical grades, evaluations and best moves. Three app launches with different engine settings save the same review. That end-to-end test fails with the 0.2.1 search |
| Does a release being prepared look like an error? | `tests/unit/updates.test.ts`, `scripts/update-test.mjs` | electron-updater's own GitHub provider is fed a release feed that lists a tag whose files are missing, as on GitHub before publishing. The installed test build must say a new version is being prepared |
| Does the game run without AVX2? | `tests/engine/rules-audit.test.ts` | The fast engine is replaced by a program that Windows stops for an illegal instruction, by a damaged file, and by nothing |
| Is memory stable? | `scripts/soak.ts` | Reads memory after forced garbage collection |

## Results of the 0.1.0 alpha audit, 16 December 2026

- Memory: 150 tournament games in 15 minutes. The interface used 7.1 MB of script memory in the second quarter of the run and 7.1 MB in the last.
- Rules: no differences from Stockfish.
- Installer: installing, reinstalling over an existing copy and uninstalling were tested in silent mode. Saves stay, everything else is removed.

## Results of the 0.2.0 release, 18 December 2026

- The draft's files matched GitHub's digests, the licence and notices matched the repository, and the signature was valid for 0.2.0 only, checked by `sign-release.mjs` and by the game's own code.
- The GitHub-built installer upgraded the owner's installed 0.1.0 in place: uninstall entry and shortcuts updated, saves kept (2 bots, 1 coach, 22 matches), both engines byte-for-byte the official builds. The installed and portable versions passed the smoke test.
- After publishing, the public files were identical to the ones tested, the signature verified from the public URLs, and the installed game reported that it was up to date.
- Updating from 0.2.0 to a later version through GitHub has not happened yet. The two-version test covers the same path with a local server.

## Not covered by automated tests

Check these by hand before a release:

- the pages of the installer wizard
- how music, sounds and voices sound
- a computer whose processor really lacks AVX2
- more than one monitor, and display scaling other than the developer's
- update checks against a published release, which need the GitHub repository
