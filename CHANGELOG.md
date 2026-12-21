# Changelog

All notable changes to StockChess are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.4.0] - 2026-12-21

### Removed

- **Bot vs Bot**: duels, tournaments and the leaderboard, with the Best battle score order in My Bots and the bot battle limit in Settings.
  - Bot battles you already saved stay in Match History under their own filter. You can still replay, analyse and export them, and the history limit no longer deletes them.
  - The leaderboard file stays in your save folder, unread and unchanged.

### Changed

- The history limit deletes only your own finished games. The game now checks this a second time just before deleting.

## [0.3.0] - 2026-12-19

### Added

- **Move Calculator**, a new screen on the main menu. Set up any position and Stockfish finds the best move, with up to five lines, their evaluations and the moves that follow.
  - Place pieces from a palette, drag them to move them, or drag them off the board to remove them. Choose the side to move, castling rights and en passant.
  - Paste or copy a position as FEN.
  - Impossible positions are explained instead of calculated: a missing king, pawns on the last rank, more pieces than a game allows, or the wrong side in check. Checkmate and stalemate are recognised.
  - Three depths: Quick, Normal and Deep. Like the review, the same position always gives the same answer, whatever the engine settings.
  - Play moves on the board to explore a line, take them back, and calculate after every move if you like.
  - **Calculate from here** in a game review opens that position in the calculator.

### Changed

- The engine refuses impossible positions, also when asked by something other than the calculator.

## [0.2.2] - 2026-12-19

### Fixed

- Analysing the same game again gives the same grades, also after restarting the game. Before, a brilliant or great move could move to another move between reviews, because the engine searched against the clock and kept what it had learnt from earlier searches.
- The review has its own fixed engine threads and memory, so the CPU threads and memory settings no longer change its grades. They still apply to play.

## [0.2.1] - 2026-12-19

### Added

- The game review grades moves as Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss or Blunder. Brilliant is a sound sacrifice, Great is the only good move, Book is known opening theory, and Miss is a chance the opponent gave you that you let slip.
- Each grade has its own StockChess icon, a hexagon like the logo's, shown on the corner of the moved piece, in the move list, in the summary table and on the evaluation graph.
- An opening book of about 160 main lines, so opening theory is recognised even when moves come in another order.
- The review says what a grade means and, for older reviews, offers to analyse the game again with the new grades.

### Changed

- The review looks at Stockfish's two best moves in every position. A full analysis takes about twice as long as before: around 4 seconds for a 33-move game on the development PC.
- The review's Missed opportunities row is replaced by the Miss grade.
- While a new version's release is being prepared on GitHub, the update check says so instead of reporting an error.
- Match files use save format 3. Format 2 files are upgraded automatically and the originals are kept in the backups folder. StockChess 0.2.0 leaves format 3 files untouched instead of reading them.

## [0.2.0] - 2026-12-18

### Added

- In-game updates. StockChess checks for a new version when it starts (you can switch this off), shows the version and release notes, and offers Download update and Install and restart, with progress, speed and errors. It never interrupts a match.
- Every update is checked against a signature made with the StockChess owner's private key. The signature covers the exact version and every downloadable file, so unsigned, altered, replayed and older releases are refused, and a refused file is deleted.
- The portable version downloads the new portable file and checks it, so you can replace the old one by hand. Saves are shared.

- Opponents are grouped into Classic, Ability and Custom bots on a new character select screen. Each opponent shows a portrait, rating, how the rating is made, difficulty, personality, playing style, a quote and its abilities.
- Eight classic opponents that keep one strength for the whole match: Rookie (400), Scout (800), Ace (1200), Knight (1600), Bishop (2000), Master (2400), Grandmaster (2800) and Stockfish Unleashed. Each has an original avatar, personality, dialogue, voice, openings and playing style.
- Classic bots in the bot creator: choose a rating, style and personality without setting up any abilities.
- Difficulty filters (Beginner, Intermediate, Advanced, Master), favourite bots, and arrow keys and Enter on the opponent screen.
- A Classic filter in My bots.

### Changed

- Stockfish Unleashed is now a classic bot.
- Bot files use format 3. Format 2 files are upgraded automatically, the originals are kept in the backups folder, and existing bots keep their abilities.
- Classic bots start at their own rating. Ability and custom bots can still start anywhere between their limits.
- Checking for updates at startup is now on by default and is a new setting. The old setting was off by default and is no longer read.
- The opponent screen no longer shows a board preview. Board and piece themes can still be chosen there and previewed in Settings.

### Fixed

- From 1320 Elo up, a bot's playing style could swap Stockfish's move for a better one, so styled bots played about 90 Elo stronger than labelled. Style now only chooses among moves that are no better, and at most its risk tolerance worse.
- On the default Stable channel, the update check said it had failed, because StockChess has no stable release yet. Until there is one, Stable also finds alpha versions, and a channel without releases is explained instead of reported as an error.

## [0.1.0] - 2026-12-17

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
- First-launch tutorial with working examples of bots and abilities.
- Ability tester in the bot creator: trigger any event by hand, see what fired and why, and ask Stockfish for moves at the resulting strength.
- Ability activation sounds, visual effects and colours that you choose for each ability.
- Optional bot voices through the offline text-to-speech in Windows, with a voice, pitch and speed for each bot.
- Autosave after every move. Unfinished matches appear as Continue on the main menu, with clocks, abilities and undo intact.
- Draw offers. Bots answer from a real evaluation and their temperament, and sometimes offer a draw themselves.
- Player name and avatar.
- Custom board colours, and custom pieces with three shapes, your own colours and your own pictures. Six board and six piece themes in total.
- Five music tracks for menus and matches, and separate volumes for music, effects, abilities, interface and voices.
- Search, filters and sorting for bots and coaches.
- Match history limits (1,000 matches and 200 bot battles unless changed). Matches marked Keep and imported games are never removed.
- Title card before each match, screen transitions, capture and victory effects, and a featured rival on the main menu.
- F3 debug overlay with version, engine, frame rate, processor, memory, Elo, abilities and search data.
- Credits screen.
- Cinematic menu, original artwork, and synthesised sound and music.
- Settings for audio, display, storage, engine and updates, and this changelog inside the game.
- Safe saving: atomic writes, backups before format changes, quarantine for damaged files, and a trash folder for deleted items.

### Fixed

- Sacrifices and risk tolerance had little or no effect on bots below 1320 Elo.
- Simulated ratings jumped at 710 Elo, which made the step from 600 to 800 about twice as large as labelled.
- Thinking time had no effect on bots below 1320 Elo. It now sets their pace, and the bot creator says so.
- A timeout is now a draw whenever the opponent could not possibly checkmate, not only against a bare king.
- The installer left a copy of itself, about 240 MB, on the computer even after uninstalling.
- Long tournaments slowly used more and more memory, because every finished game stayed in memory.
- Pausing right after a quick reply could lose the grading of an earlier move.

### Changed

- Bot, coach and match files use format 2. Format 1 files are upgraded automatically, and the originals are kept in the backups folder.

### Security

- Dependencies with known vulnerabilities were updated.
- Sandboxed interface, validated messages between processes, and a strict content security policy.
- The official Stockfish builds are checked against pinned SHA-256 hashes before packaging.
- Every release includes the complete source of the Stockfish builds, with the neural networks compiled into them.

### Known Issues

- Installers are not code-signed yet, so Windows SmartScreen may show a warning.
- 0.1.0 cannot install updates by itself. Players on 0.1.0 install 0.2.0 by hand once; later versions can update from inside the game.
- Ratings compare bots with each other. They do not match any website or federation. See docs/ELO.md for measurements.
- Style and deliberate mistakes shift a bot's real strength away from its rating.
- Threefold repetition and the fifty-move rule end the game automatically.
- Bot battles and tournaments cannot be resumed after closing the game. Finished games are kept.
- The debug overlay does not show the memory used by the engine processes.
- Only Windows x64 is supported for now.
