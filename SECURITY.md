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
- The game works offline. It contacts GitHub only to check for updates, and only when the player asks or opts in.
- In-app installation of updates is off until releases are signed and verification has been tested.
