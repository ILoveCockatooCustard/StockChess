# Roadmap

A milestone is **done** when its features work and are tested. **Released** means a version was
published. The version number follows releases, not the original plan below.

## Releases

| Version | Contents | Status |
| --- | --- | --- |
| 0.1.0 alpha | Everything marked done in the original plan | Released on 17 December 2026 |
| 0.2.0 alpha | Classic, ability and custom bots; eight classic opponents; character select screen with filters and favourites; signed in-game updates | Released on 18 December 2026 |
| 0.2.1 alpha | Ten review grades with StockChess icons on the board, an opening book, no update error while a release is being prepared | Released on 19 December 2026 |
| 0.2.2 alpha | The review gives the same grades every time, whatever the engine settings | Released on 19 December 2026 |
| 0.3.0 alpha | Move Calculator: set up any position and find the best move | Released on 19 December 2026 |
| 0.4.0 alpha | Bot vs Bot, tournaments and the leaderboard removed; saved bot battles stay viewable | Released on 21 December 2026 |

## Original plan

| Planned as | Milestone | Status |
| --- | --- | --- |
| 0.1.0 | Main menu and functional Stockfish gameplay | Done, in 0.1.0 |
| 0.2.0 | Bot creator | Done, in 0.1.0 |
| 0.3.0 | Dynamic abilities | Done, in 0.1.0 |
| 0.4.0 | Custom coaches | Done, in 0.1.0 |
| 0.5.0 | Analysis and match history | Done, in 0.1.0 |
| 0.6.0 | Bot battles and tournaments | Done, in 0.1.0; removed in 0.4.0 |
| 0.7.0 | Bot and coach sharing (files) | Done, in 0.1.0 |
| 0.8.0 | Themes, audio and advanced customisation | Done except interface languages, in 0.1.0 |
| 0.9.0 | Public beta and performance improvements | Quality assurance done for the alpha; see below for the rest |
| 1.0.0 | First stable public release | Not started |
| 1.1.0+ | Community workshop, campaigns and boss battles | Not started |

## Next

- Confirm the in-game update to 0.4.0 on the owner's PC
- Run the rewritten soak test for 30 minutes. It has only been run for two
- Move calculator ideas: show the search while it runs, save positions, set up positions from a photo
- Collect feedback from players

## Left over from 0.8.0

- Interface language support

## Needed for 0.9.0

- Code signing, then in-app update installation
- A test on a real computer without AVX2, and profiling on low-end computers
- Engine memory in the debug overlay
- Linux and macOS builds: add engine builds to `engine.json` and packaging targets
- Accessibility: play moves from the keyboard, screen reader announcements
- Measure the classic ratings from 2000 up against longer thinking times

## Community workshop (1.1.0)

Bots and coaches already have versioned, validated, code-free files and separate ids for imports.
An online workshop would add a source next to the file dialog, and use the same validation.
