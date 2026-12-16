# StockChess development guide

Read this file, `CHANGELOG.md` and `ROADMAP.md` before starting a session.
Update the status below, the roadmap and the changelog before finishing one.

## Status

- Version 0.1.0, unreleased. Roadmap milestones 0.1 to 0.7 work and are tested; 0.8 is in progress.
- Open decisions for the owner: confirm GPL-3.0-or-later, and provide the GitHub address (`repository` in `package.json`, `OWNER` in `README.md`).
- In-app update installation is deliberately off (`UPDATE_INSTALL_ENABLED`).

## Commands

`npm run dev`, `npm run check` (lint, types, unit and engine tests), `npm run test:e2e`, `npm run package:win`.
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
| `src/shared/coach.ts`, `tactics.ts`, `analysis.ts` | Advice, rule-based tactics, grading |
| `src/main` | Window, validated IPC, engine processes, storage, updates, logs |
| `src/preload` | The only bridge; implements `StockChessApi` from `src/shared/api.ts` |
| `src/renderer/game/match.ts` | Match controller for human games and bot battles, free of UI |
| `src/renderer/screens`, `ui` | React interface |
| `engines/<id>/engine.json` | Engine manifest with pinned download hashes |

Three engine roles (`white`, `black`, `analysis`) are separate Stockfish processes. Analysis never runs in an opponent's process.

## Rules that must hold

- **Stale responses:** `Match.gen` changes when a line of play is abandoned. After every `await`, check it before applying anything.
- **Abilities end:** a rule fires at most once per event batch, also through chains. Effects expire before new rules activate.
- **State-like triggers** (winning, low time) fire on entering the state, not while it lasts.
- **Legal moves only:** all moves go through chess.js, including the engine's.
- **Never lose player files:** damaged files go to `quarantine/`, deleted ones to `trash/`, old formats to `backups/`. Files from newer versions stay untouched.
- **Imports are data.** Validate with the schemas. Never evaluate, never render as HTML, no SVG or remote images.
- **Honest labels:** Elo below 1320 is simulated. Advice must come from evaluations or chess rules.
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
- Bump the app version for releases, not for edits. Follow `docs/RELEASING.md`.

## Testing

- Rules, strength, analysis, storage and match changes need unit tests. New screens need an end-to-end path.
- Look at `test-results/shots` after interface changes. Tests once passed with the board colours inverted.

## Git

- Branches from `main`, Conventional Commits.
- Never push, tag, publish, force-push or rewrite history without the owner's approval.
- Never commit engine binaries, installers, saves or credentials.

## Decisions

- Stockfish is a native process, not WebAssembly: faster, replaceable, and clearly separate.
- Two Windows builds ship (AVX2, then SSE4.1). The first one that runs is used.
- `exp(-loss / T)` sampling was calibrated with `scripts/calibrate.ts`; see `docs/ELO.md`.
- Built-in bots are code. Editing one saves an override with the same id; reset removes it.
- TypeScript stays on 6.x until typescript-eslint supports 7.
