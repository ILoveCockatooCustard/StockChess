# Contributing to StockChess

Thank you for helping. Bug reports, bots, coaches, translations, art and code are all welcome.

## Set up

You need Windows 10 or later, [Node.js](https://nodejs.org) 22.12 or newer, and Git.

```
npm install
npm run engine:fetch
npm run dev
```

`engine:fetch` downloads the official Stockfish 17.1 builds (about 130 MB) and verifies them.

## Workflow

1. Create a branch from `main`, for example `feat/puzzle-mode`.
2. Make the change and add tests. Rules, Elo, analysis and save formats always need tests.
3. Run `npm run check`, and `npm run test:e2e` for interface or engine changes.
4. Add a line under **Unreleased** in `CHANGELOG.md`.
5. Open a pull request.

Use [Conventional Commits](https://www.conventionalcommits.org): `feat: add puzzle mode`,
`fix: correct pawn promotion logic`, `docs: update installation instructions`.

`CLAUDE.md` describes the architecture and conventions. They apply to everyone, not just to AI tools.

## Licence

Contributions are accepted under the project licence, GPL-3.0-or-later. Only submit work
you may license this way. Do not add likenesses of real people or copyrighted artwork or audio.
