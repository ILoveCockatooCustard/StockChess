<div align="center">
  <img src="docs/images/logo.svg" width="128" alt="StockChess logo">
  <h1>StockChess</h1>
  <p>A cinematic desktop chess game where your opponents have tempers, weaknesses and the real Stockfish engine.</p>

  [![CI](https://github.com/ILoveCockatooCustard/StockChess/actions/workflows/ci.yml/badge.svg)](https://github.com/ILoveCockatooCustard/StockChess/actions/workflows/ci.yml)
  [![Release](https://img.shields.io/github/v/release/ILoveCockatooCustard/StockChess?include_prereleases)](https://github.com/ILoveCockatooCustard/StockChess/releases)
  [![Licence: GPL v3](https://img.shields.io/badge/licence-GPL--3.0-1fa876)](LICENSE)
</div>

![Main menu](docs/images/menu.png)

> **Alpha.** StockChess is in early development. The game is playable, but expect rough edges.

## Features

- **Real Stockfish 17.1.** From 100 Elo to unrestricted strength. Ratings below 1320 are [simulated and labelled](docs/ELO.md).
- **Classic opponents** from Rookie at 400 Elo to Grandmaster at 2800, plus unlimited Stockfish. They keep one strength for the whole match.
- **Ability opponents that change during the match.** Check Evil Rozman and he loses 200 Elo. Take his queen and he gains 800 for five turns.
- **Build your own bots**: classic ones with a fixed rating, or ability bots with no-code rules. Choose personality, openings, style, mistakes, dialogue and a voice. Try every ability in the built-in tester.
- **Coaches** from encouraging to evil, whose advice is always based on real evaluations.
- **Bot battles**, tournaments and a leaderboard.
- **Autosave.** Close the game at any time and continue later.
- **Make it yours** with custom boards, pieces, music, name and avatar.
- **Analysis** with accuracy, graphs and replay. Every move is graded brilliant, great, best, excellent, good, book, inaccuracy, mistake, miss or blunder, with an icon on the board. [How it works](docs/ANALYSIS.md).
- **Move Calculator.** Set up any position, or open one from a review, and Stockfish shows the best moves and the lines that follow.
- **Safe updates.** The game updates itself, but only with releases signed by the owner.
- **Yours.** Offline, free, no account, no tracking. Share bots and coaches as files.

![Choosing an opponent](docs/images/opponents.png)
![A match against Evil Rozman](docs/images/game.png)
![The ability builder](docs/images/rules.png)
![The ability tester](docs/images/sandbox.png)

## Download and install

You need 64-bit Windows 10 or later.

1. Open the [releases page](https://github.com/ILoveCockatooCustard/StockChess/releases) and choose the newest version.
2. Download `StockChess-Setup-v…-x64.exe` to install, or `StockChess-Portable-v…-x64.exe` to run without installing.
3. Optionally compare the file with `SHA256SUMS.txt`: `Get-FileHash .\StockChess-Setup-v…-x64.exe`

Alpha builds are not code-signed, so Windows SmartScreen may warn about an unknown publisher. Check the file first (step 3), then choose **More info** and **Run anyway**.

The installer works without administrator rights. The portable version keeps its saves in the same
place as the installed one, so you can switch between them. Uninstalling keeps your saves.

## Develop

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm run engine:fetch
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run check` | Lint, type check, unit and engine tests |
| `npm run test:e2e` | Build, then drive the real app |
| `npm run package:win` | Create the installer and portable version in `release/` |
| `npm run calibrate` | Measure bot strength by playing matches |
| `npm run smoke -- <StockChess.exe>` | Play, save and resume in a packaged build |
| `npm run soak -- 30` | Run a tournament for 30 minutes and watch memory use |
| `npm run engine:source` | Build the source archive for the bundled Stockfish |

Press F3 in the game for the debug overlay. [docs/TESTING.md](docs/TESTING.md) explains what is tested and how.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. See the [roadmap](ROADMAP.md),
[changelog](CHANGELOG.md) and [security policy](SECURITY.md).

## Licence and credits

StockChess is free software under the [GNU General Public License v3](LICENSE) or later.

The engine is [Stockfish](https://stockfishchess.org) 17.1 by the Stockfish developers, also under
GPL v3. Packaged versions include its licence and the matching source code, and every release comes
with a complete source archive. [SOURCE.md](engines/stockfish-17.1/SOURCE.md) has the details.
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

StockChess is not affiliated with the Stockfish project. Characters are fictional.
