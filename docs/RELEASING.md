# Releasing

Nothing here is automatic without a maintainer's approval.

## Before the first public release

1. Choose the email address for commits. Every commit contains its author's address, and it becomes public with the repository. GitHub offers a private `noreply` address. Changing existing commits rewrites history, so it must happen before the first push.
2. Add `"repository": "https://github.com/OWNER/StockChess"` to `package.json`. This switches on the GitHub, bug report and update links in the game.
3. Replace `OWNER` in `README.md`.
4. Enable private vulnerability reporting in the GitHub repository settings.

## Every release

1. `npm run check`, `npm run test:e2e` and the manual checks in [TESTING.md](TESTING.md)
2. `npm run version:patch`, `version:minor` or `version:major`. For a prerelease: `node scripts/bump-version.mjs 0.9.0-beta.1`. This updates `package.json` and dates the changelog section.
3. Commit as `chore: release vX.Y.Z` and merge to `main`.
4. **With approval**, create and push the tag: `git tag vX.Y.Z`, then `git push origin vX.Y.Z`.
5. The Release workflow checks the tag, tests, packages and creates a **draft** release with the installer, portable version, Stockfish source archive, checksums, licence and notices.
6. Download the draft's files, check them against `SHA256SUMS.txt`, install and play a game.
7. **With approval**, publish the draft.

## Enabling in-app installation

`UPDATE_INSTALL_ENABLED` in `src/main/updater.ts` is `false`. Before changing it:

- sign the installer with a trusted code-signing certificate and set `publisherName` for electron-builder
- store the certificate as GitHub Actions secrets, never in the repository
- test a signed update from one released version to the next, and confirm that an unsigned or altered installer is refused
- confirm that bots, coaches, matches and settings survive the update
