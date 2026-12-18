# Security policy

## Supported versions

Only the latest release receives security fixes while StockChess is in alpha.

## Reporting a problem

Please do not open a public issue. Use **Security → Report a vulnerability** on the
GitHub repository to send a private report. Include the version, the steps and the impact.

## How StockChess protects players

- The interface runs in a sandboxed renderer with context isolation and no Node.js access.
- The preload script exposes a fixed list of functions. The main process checks the sender and validates every argument.
- A strict content security policy blocks remote code. Navigation and new windows are blocked.
- Imported bots and coaches are plain data. They are checked against a schema, unknown fields are dropped, and SVG or remote avatars are refused.
- Engine downloads are checked against pinned SHA-256 hashes.
- The game works offline. It contacts GitHub only to check for updates: once at start, unless the player switches that off, and when the player asks. Nothing about the player or their games is sent.
- Updates are installed only if they are signed with the owner's private key, which is never stored in GitHub, and only when the player chooses Install and restart. Unsigned or altered updates are refused and deleted. See [docs/RELEASING.md](docs/RELEASING.md).
