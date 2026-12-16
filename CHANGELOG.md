# Changelog

All notable changes to StockChess are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- Play against the real Stockfish 17.1, with click or drag moves, clocks, hints, undo, pause, resignation and all standard rules.
- Bot strength from 100 to 3190 Elo, plus unrestricted Stockfish. Ratings below 1320 are simulated from engine evaluations and marked as simulated.
- Six editable bots: Evil Rozman, The Berserker, The Coward, The Sleeping Dragon, The Mirror and Stockfish Unleashed.
- Bot creator with avatar, strength, style, openings, deliberate mistakes and dialogue.
- Dynamic abilities: a visual WHEN, IF, THEN, FOR rule builder with 22 triggers and 14 actions that change how the engine really plays.
- Six coaches and a coach creator. Advice comes from a separate Stockfish and the rules of chess.
- Bot battles with adjustable speed, automatic rematches, tournaments, a leaderboard and an ability history.
- Match history and full-game analysis with accuracy, move grades, evaluation and Elo graphs, replay, and PGN import and export.
- Bot and coach sharing through validated JSON files.
- Cinematic menu, original artwork, synthesised sound and music, five board themes and four piece themes.
- Settings for audio, display, engine and updates, and this changelog inside the game.
- Safe saving: atomic writes, backups before format changes, quarantine for damaged files, and a trash folder for deleted items.

### Security

- Sandboxed interface, validated messages between processes, and a strict content security policy.
- The official Stockfish builds are checked against pinned SHA-256 hashes before packaging.

### Known Issues

- Installers are not code-signed yet, so Windows SmartScreen may show a warning.
- The game can report new versions but cannot install them until releases are signed.
- Simulated ratings are approximate. See docs/ELO.md for measurements.
- Threefold repetition and the fifty-move rule end the game automatically. There are no draw offers.
- Every bot battle is saved to the match history, so long unattended sessions create many entries.
- Only Windows x64 is supported for now.
