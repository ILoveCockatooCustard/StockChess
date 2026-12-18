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
7. Download **every** file of the draft into one empty folder. Install and play a game.
8. Sign the release on your own computer: `node scripts/sign-release.mjs <folder>`. It checks every file against `SHA256SUMS.txt`, signs that list with your private key, and writes `SHA256SUMS.txt.sig`.
9. Upload `SHA256SUMS.txt.sig` to the draft. Without it, the game finds the release but refuses to install it.
10. **With approval**, publish the draft.

Never move or reuse a published tag. Fix a bad release with a new patch version.

| Change | Version |
| --- | --- |
| Fixes only | Patch: 0.1.0 to 0.1.1 |
| New features | Minor: 0.1.0 to 0.2.0 |
| First stable version, or a change that breaks old saves or shared files | Major |
| Test versions | `-alpha.N`, `-beta.N` or `-rc.N` after the number |

## How in-game updates are secured

The game installs an update only if it can prove that the owner released it:

1. GitHub Actions builds the release and its update information (`latest.yml`, `SHA256SUMS.txt`). It never has the signing key.
2. The owner signs `SHA256SUMS.txt` with an Ed25519 key that exists only on their own computer (step 8 above).
3. The game contains the matching public key, `build/update-public-key.txt`. Before downloading, it checks the signature. After downloading, it checks the file against the signed list, and checks again just before installing.
4. electron-updater also checks the installer against the SHA-512 in `latest.yml`.
5. Nothing installs by itself: only **Install and restart**, never during a match. An unsigned, wrongly signed or altered update is refused, and a refused file is deleted.

Someone who took over the GitHub account or the release files could not make the game install their file, because they do not have the private key. The game cannot tell whether the key itself was stolen, so protect it.

### The signing key

- It is at `%USERPROFILE%\.stockchess-signing\update-signing-key.pem`. **Back it up** somewhere private, such as a password manager or an encrypted USB drive. Never commit it, upload it, email it or store it in GitHub secrets.
- `node scripts/update-keygen.mjs` made it and refuses to replace it.
- **If it is lost**, installed games can no longer update themselves. Make a new key, and tell players to download the next version by hand.
- **If it leaks**, make a new key, release a version with the new public key, and tell players. Until they update, someone with the old key could sign a fake update.

### Windows code signing

The files are not signed with a Windows code-signing certificate, so SmartScreen warns about an unknown publisher. That warning is about the first download. It does not weaken in-game updates, which rely on the owner's key. A certificate would remove the warning. If one is bought, keep it out of the repository, and set `publisherName` so that electron-updater checks it too.

### Testing updates

`node scripts/update-test.mjs` builds two versions under another name, with a throwaway key, and upgrades from one to the other through a local server. It also covers offline, unsigned, wrongly signed, interrupted and altered updates, a match in progress, kept saves, and the portable version. Run it after any change to the updater.
