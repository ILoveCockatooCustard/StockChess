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
8. Sign the release on your own computer, from the repository folder: `node scripts/sign-release.mjs <folder>`. It refuses unless every file is listed in `SHA256SUMS.txt`, matches it, and carries the version named in `latest.yml`. Then it signs and writes `SHA256SUMS.txt.sig`.
9. Upload `SHA256SUMS.txt.sig` to the draft. Without it, the game finds the release but refuses to install it.
10. **With approval**, publish the draft.
11. From the public release page, without signing in, download the files and run `node scripts/sign-release.mjs --verify <folder>`.

Between pushing a tag and publishing its release, GitHub lists the tag before its release is public. From 0.2.1, the game then says a new version is being prepared. 0.2.0 shows an update error in Settings instead, so publish soon after the draft is checked.

Never move or reuse a published tag. Fix a bad release with a new patch version. A tag whose release build failed before any draft was published may be moved to a fixed commit, with the owner's approval, as happened for v0.2.1.

The release build runs every test again on GitHub's runners, which are about twice as slow as a desktop PC. Timing tests compare against the engine's search time, never a fixed limit tuned on a fast PC.

| Change | Version |
| --- | --- |
| Fixes only | Patch: 0.1.0 to 0.1.1 |
| New features | Minor: 0.1.0 to 0.2.0 |
| First stable version, or a change that breaks old saves or shared files | Major |
| Test versions | `-alpha.N`, `-beta.N` or `-rc.N` after the number |

## How in-game updates are secured

The game installs an update only if it can prove that the owner released that exact version:

1. GitHub Actions builds the release and its update information. `SHA256SUMS.txt` lists every downloadable file: installer, portable version, source archive, `latest.yml` and the block map. Actions never has the signing key.
2. The owner signs, with an Ed25519 key that exists only on their own computer, these exact bytes: `StockChess update signature 1`, the line `version X.Y.Z`, and `SHA256SUMS.txt` (step 8 above).
3. The game contains the public keys in `build/update-public-key.txt`. Before downloading anything large, it checks that:
   - the version is a StockChess version and newer than the installed one; on the Stable channel, test versions are offered only while StockChess is itself in alpha
   - the signature is valid for that exact version, so an old signed release cannot be offered again under a new number
   - the signed list covers the installer, the portable file and `latest.yml` for that version
   - the `latest.yml` that electron-updater read is the signed one, and names the expected installer and SHA-512
4. electron-updater checks the installer against that SHA-512 while downloading. The game then checks it against the signed list, and again just before installing, and confirms that the file to be run is the file that was checked.
5. Nothing installs by itself: only **Install and restart**, never during a match, never on quit. A refused file is deleted.

Release notes are shown as plain text and are not covered by the signature: for GitHub releases they come from the release page. Treat them as information, not proof.

### What this does not protect against

- **A stolen private key.** Whoever has it can sign updates. Protect it, and follow the rotation steps below if it leaks.
- **Malware already running as the player.** It could change the installed game directly, so no updater can stop it. The game rechecks the installer immediately before running it, which leaves only a moment in which a file could be swapped.
- **Old versions.** 0.1.0 has no updater at all.

### The signing key

- It is at `%USERPROFILE%\.stockchess-signing\update-signing-key.pem`. **Back it up** somewhere private, such as a password manager or an encrypted USB drive. Never commit it, upload it, email it or store it in GitHub secrets.
- `node scripts/update-keygen.mjs` made it and refuses to replace it.

### Rotating the key (planned, or after a leak)

1. Make a new key in a new place: `node scripts/update-keygen.mjs %USERPROFILE%\.stockchess-signing\update-signing-key-2.pem`. The script adds the new public key to `build/update-public-key.txt`, so the file lists both.
2. Release a version with both keys, signed with the **old** key. Installed games accept it, and from then on trust both keys.
3. Sign later releases with the new key. Once most players have updated, release a version that lists only the new key.
4. **After a leak**, skip the waiting: release the new-key version as soon as possible, announce it on the releases page, and remove the old key in the release after. Until players update, whoever has the old key could sign a fake update for them.

### Recovering from a lost key

Installed games cannot accept a release signed with a new key unless they already trust it. Make a new key, list only the new key in `build/update-public-key.txt`, and release the next version. Tell players to download and install that version by hand once. In-game updates work again from then on.

### Windows code signing

The files are not signed with a Windows code-signing certificate, so SmartScreen warns about an unknown publisher. That warning is about the first download. It does not weaken in-game updates, which rely on the owner's key. A certificate would remove the warning. If one is bought, keep it out of the repository, and set `publisherName` so that electron-updater checks it too.

### Testing updates

`node scripts/update-test.mjs` builds two versions under another name, with a throwaway key, and upgrades from one to the other through a local server. It covers offline, unsigned, wrongly signed, replayed and downgraded releases, altered metadata and notes, swapped and interrupted downloads, an installer changed after verification, a match in progress, kept saves, and the portable version. Run it after any change to the updater.
