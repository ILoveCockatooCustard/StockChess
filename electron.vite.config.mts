import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = { '@shared': resolve(import.meta.dirname, 'src/shared') }

// The repository URL has one home: the "repository" field in package.json.
const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { repository?: string | { url: string } }
const rawRepo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
const repoUrl = rawRepo?.replace(/^git\+/, '').replace(/\.git$/, '') ?? null

export default defineConfig({
  main: { resolve: { alias: shared }, define: { __REPO_URL__: JSON.stringify(repoUrl) } },
  preload: { resolve: { alias: shared } },
  renderer: { resolve: { alias: shared }, plugins: [react()] }
})
