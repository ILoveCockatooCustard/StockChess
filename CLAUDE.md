# StockChess development guide

Read this file, `CHANGELOG.md` and `ROADMAP.md` before starting a session.
Update the status below, the roadmap and the changelog before finishing one.

## Status

- Version 0.4.0 Alpha, prepared locally, not pushed or published. 0.3.0, published on 19 December 2026, is the latest published version. The version changes only when the owner approves a new release, however many roadmap items are done.
- 0.4.0 removes Bot vs Bot, tournaments and the leaderboard, requested by the owner. Saved matches with mode `battle` stay viewable, and `leaderboard.json` is neither read nor written.
- 0.3.0 adds the Move Calculator (`screens/Calculator.tsx`), requested by the owner.
- v0.1.0 was published as a prerelease on 17 December 2026, v0.2.0 on 18 December 2026, the first signed release, and v0.2.1 and v0.2.2 on 19 December 2026. Every new tag and every publication needs the owner's approval.
- The owner updated their installed 0.2.0 to 0.2.1 through the in-game updater on 19 December 2026: the first real signed update, and it worked.
- 0.2.2 makes the review repeatable: `REVIEW_SEARCH` in `src/renderer/game/review.ts` fixes threads, memory, depth and nodes, independent of the engine settings, and the review clears the engine's memory when it starts. Never give the review a time limit.
- 0.2.0 and later update themselves from signed releases. 0.1.0 players install a newer version by hand once.
- GPL-3.0-or-later is confirmed by the owner.
- The GitHub address in `package.json` and `README.md` is the live repository. The owner pushes `main` with GitHub Desktop. The credential stored on the development PC expired once; a temporary GitHub CLI device sign-in, revoked afterwards, works instead.
- Commits use the owner's GitHub noreply address, set in this repository's Git config. Never commit with a personal address.
- In-game updates install only releases whose `SHA256SUMS.txt` is signed, together with the exact version, with a key listed in `build/update-public-key.txt` (`docs/RELEASING.md`). The private key lives only on the owner's PC. Never change the signed message format without a new label.

## Commands

`npm run dev`, `npm run check` (lint, types, unit and engine tests), `npm run test:e2e`, `npm run package:win`.
`npm run calibrate` measures ratings, `npm run soak -- <minutes>` looks for leaks, `npm run engine:source` builds the Stockfish source archive.
Engine tests are skipped if `npm run engine:fetch` has not been run.
On the original development PC, Node is in `.tools/node` and Git comes with GitHub Desktop; neither is on PATH.

## Architecture

| Path | Responsibility |
| --- | --- |
| `src/shared` | Pure logic and types, no Electron or DOM |
| `src/shared/schema.ts` | Zod schemas for everything saved, imported or sent; schema versions |
| `src/shared/migrations.ts` | Upgrades between file format versions |
| `src/shared/rules.ts` | Ability engine: immutable state in, new state out |
| `src/shared/strength.ts` | Chooses a bot's move: unrestricted, native Elo, simulated Elo, errors, style |
| `src/shared/coach.ts`, `tactics.ts`, `analysis.ts` | Advice, rule-based tactics, grading. Live play uses `classify`; the review uses `reviewClass` with brilliant, great, book and miss |
| `src/shared/book.ts` | Opening book for the review, compared by position |
| `src/shared/position.ts` | Hand-made positions: FEN, editing, castling and en passant, legality (`problems`, `isLegalFen`) |
| `src/renderer/game/calculator.ts` | The move calculator's repeatable search and its lines |
| `src/shared/draw.ts`, `library.ts` | Draw offers and timeout rule; search, sorting and history limits |
| `src/shared/roster.ts` | Classic, ability and custom categories, difficulty bands, rating labels, favourites |
| `src/shared/updates.ts` | Which releases an update check looks at, and what a failed check means |
| `src/main` | Window, validated IPC, engine processes, storage, updates, logs |
| `src/main/updater.ts`, `update-verify.ts` | electron-updater, signature and checksum checks, portable downloads |
| `src/preload` | The only bridge; implements `StockChessApi` from `src/shared/api.ts` |
| `src/renderer/game/match.ts` | Match controller, free of UI |
| `src/renderer/game/voice.ts`, `audio.ts` | Offline speech; synthesised sound and music |
| `src/renderer/screens`, `ui` | React interface. `screens/Play.tsx` is the character select, `ui/Sandbox.tsx` the ability tester, `ui/Debug.tsx` the F3 overlay, `ui/marks.tsx` the review class icons, `screens/Calculator.tsx` the move calculator |
| `engines/<id>/engine.json` | Engine manifest with pinned download hashes |

Three engine roles (`white`, `black`, `analysis`) are separate Stockfish processes. Analysis never runs in an opponent's process.

## Rules that must hold

- **Stale responses:** `Match.gen` changes when a line of play is abandoned. After every `await`, check it before applying anything.
- **Abilities end:** a rule fires at most once per event batch, also through chains. Effects expire before new rules activate.
- **State-like triggers** (winning, low time) fire on entering the state, not while it lasts.
- **Legal moves only:** all moves go through chess.js, including the engine's.
- **Legal positions only:** Stockfish can crash on an impossible position. `isLegalFen` guards every search in `src/main/index.ts`; the calculator explains `problems` instead of calculating. Searches for the review and the calculator are repeatable: no time limit, fixed threads and memory.
- **Never lose player files:** damaged files go to `quarantine/`, deleted ones to `trash/`, old formats to `backups/`. Files from newer versions stay untouched.
- **Imports are data.** Validate with the schemas. Never evaluate, never render as HTML, no SVG or remote images.
- **Autosave:** `Match.serialise()` and the `restore` option must cover every piece of match state. Add new state to `unfinishedSchema` and to the resume tests.
- **History limits** delete only finished matches. Never bots, coaches, imported or kept matches, or bot battles saved before 0.4.0. `prunable` decides, in the interface and again in `Storage`.
- **Classic bots never change strength.** The schema refuses a classic bot with abilities, and `Match` ignores abilities for one anyway. Classic defaults have no deliberate mistakes, so the label is the whole story.
- **Categories:** built-in bots are Classic or Ability by their `classic` flag. Everything the player makes or imports is Custom, classic or not.
- **Every bot setting must change something real.** `tests/unit/bot-settings.test.ts` fails for a setting without a test.
- **Updates:** never install without a valid signature and matching checksum, never during a match, never on quit. Never put a private key in the repository, in CI or in a test that is committed. Run `scripts/update-test.mjs` after changing the updater.
- **Voices:** local system voices only. Dialogue never leaves the computer.
- **Honest labels:** Elo below 1320 is simulated. Advice must come from evaluations or chess rules. Review classes too: change `docs/ANALYSIS.md` and raise `ANALYSIS_VERSION` when their rules change.
- Validate every IPC argument in `src/main/index.ts`. FEN and moves are written to the engine's input, so keep their patterns strict.

## Conventions

- TypeScript strict, two spaces, no semicolons, single quotes, named exports.
- Interface text is plain British English in sentence case.
- Sizes in `rem`: the root size scales with the window.
- Colours come from the variables in `styles.css`. Graph colours were checked for colour blindness; check again if you change them.
- Artwork and sound are original and made in code. No likenesses of real people.

## Formats and versions

- The app version lives only in `package.json`. Show it through `app.getVersion()`.
- App, engine, bot, coach and save versions are independent.
- Changing a saved structure: raise its schema version, add a migration step and a test with an old file.
- Bump the app version for releases, not for edits, and only with `scripts/bump-version.mjs`. 0.x, alpha, beta and rc versions are published as prereleases. Follow `docs/RELEASING.md`.

## Testing

- Rules, strength, analysis, storage and match changes need unit tests. New screens need an end-to-end path.
- `docs/TESTING.md` lists the audits and what still needs a person. Run the smoke test on every packaged build.
- Look at `test-results/shots` after interface changes. Tests once passed with the board colours inverted.

## Git

- Branches from `main`, Conventional Commits.
- Never push, tag, publish, force-push or rewrite history without the owner's approval.
- Never commit engine binaries, installers, saves or credentials.

## Decisions

- Stockfish is a native process, not WebAssembly: faster, replaceable, and clearly separate.
- Two Windows builds ship (AVX2, then SSE4.1). The first one that runs is used.
- `exp(-loss / T)` sampling was calibrated with `scripts/calibrate.ts`; see `docs/ELO.md`. Repeat the calibration after any change to `strength.ts`.
- Bots below 1320 mix depth 1 and 2 searches. A fixed switch between them caused a jump in strength.
- Match history is pruned for good, because moving old matches to the trash would not save space.
- Built-in bots are code. Editing one saves an override with the same id; reset removes it.
- TypeScript stays on 6.x until typescript-eslint supports 7.
