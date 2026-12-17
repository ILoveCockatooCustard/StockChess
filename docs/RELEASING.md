# Releasing

Nothing here is automatic without a maintainer's approval.

## Before the first public release

1. Commit with a GitHub `noreply` address. Every commit contains its author's address, and it is public.
2. Publish the repository as `StockChess`. If the name or owner differs, change the address in `package.json` and `README.md`. The address switches on the GitHub, bug report and update links in the game.
3. Wait for the CI workflow to pass on `main`.
4. Enable private vulnerability reporting in the GitHub repository settings.

## Every release

1. `npm run check`, `npm run test:e2e` and the manual checks in [TESTING.md](TESTING.md)
2. `npm run version:patch`, `version:minor` or `version:major`. For a prerelease: `node scripts/bump-version.mjs 0.9.0-beta.1`. This updates `package.json` and dates the changelog section. It refuses a version that is not newer.
3. Write `docs/releases/vX.Y.Z.md` for players: highlights, downloads, the unsigned file warning and known issues. Without it, the changelog section is used.
4. Commit as `chore: release vX.Y.Z`, merge to `main`, push, and wait for the CI workflow to pass.
5. **With approval**, create and push the tag: `git tag vX.Y.Z`, then `git push origin vX.Y.Z`.
6. The Release workflow checks the tag and changelog, tests, packages and creates a **draft** release with the installer, portable version, Stockfish source archive, checksums, licence and notices. Versions below 1.0.0 and alpha, beta and rc versions are marked as prereleases.
7. Download the draft's files, check them against `SHA256SUMS.txt`, install and play a game.
8. **With approval**, publish the draft.

Never move or reuse a published tag. Fix a bad release with a new patch version.

| Change | Version |
| --- | --- |
| Fixes only | Patch: 0.1.0 to 0.1.1 |
| New features | Minor: 0.1.0 to 0.2.0 |
| First stable version, or a change that breaks old saves or shared files | Major |
| Test versions | `-alpha.N`, `-beta.N` or `-rc.N` after the number |

## Enabling in-app installation

`UPDATE_INSTALL_ENABLED` in `src/main/updater.ts` is `false`. Before changing it:

- sign the installer with a trusted code-signing certificate and set `publisherName` for electron-builder
- store the certificate as GitHub Actions secrets, never in the repository
- test a signed update from one released version to the next, and confirm that an unsigned or altered installer is refused
- confirm that bots, coaches, matches and settings survive the update
