import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = { '@shared': resolve(import.meta.dirname, 'src/shared') }

// The repository URL has one home: the "repository" field in package.json.
const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { repository?: string | { url: string } }
const rawRepo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
const repoUrl = rawRepo?.replace(/^git\+/, '').replace(/\.git$/, '') ?? null
// Public keys that release checksums must be signed with, one per line (docs/RELEASING.md). Update tests build with a throwaway key.
const updateKeys = readFileSync(process.env.STOCKCHESS_UPDATE_PUBLIC_KEY_FILE ?? resolve(import.meta.dirname, 'build/update-public-key.txt'), 'utf8')

export default defineConfig({
  main: { resolve: { alias: shared }, define: { __REPO_URL__: JSON.stringify(repoUrl), __UPDATE_PUBLIC_KEYS__: JSON.stringify(updateKeys) } },
  preload: { resolve: { alias: shared } },
  renderer: { resolve: { alias: shared }, plugins: [react()] }
})
