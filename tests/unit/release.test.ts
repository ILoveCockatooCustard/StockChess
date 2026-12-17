// The release scripts run in a throwaway folder, so the real version is never touched.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

function project(version: string, changelog: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stockchess-release-'))
  cpSync('scripts', path.join(dir, 'scripts'), { recursive: true })
  for (const f of ['package.json', 'package-lock.json']) writeFileSync(path.join(dir, f), JSON.stringify({ version }))
  writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog)
  return {
    dir,
    run: (script: string, ...args: string[]) => {
      const r = spawnSync(process.execPath, [`scripts/${script}.mjs`, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_REF_NAME: undefined } })
      return { ok: r.status === 0, text: r.stdout + r.stderr }
    },
    version: () => JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).version as string,
    changelog: () => readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8')
  }
}
const NEW = '# Changelog\n\n## [Unreleased]\n\n- Something new\n'
const RELEASED = `${NEW}\n## [0.1.0] - 2026-12-17\n\n- First\n`

describe('release scripts', () => {
  it('dates the first release without changing its version', () => {
    const p = project('0.1.0', NEW)
    expect(p.run('verify-tag', 'v0.1.0').ok).toBe(false)
    expect(p.run('bump-version', '0.1.0').ok).toBe(true)
    expect(p.version()).toBe('0.1.0')
    expect(p.changelog()).toMatch(/## \[0\.1\.0\] - \d{4}-\d\d-\d\d\n\n- Something new/)
    expect(p.run('verify-tag', 'v0.1.0').ok).toBe(true)
  })

  it.each([['patch', '0.1.1'], ['minor', '0.2.0'], ['major', '1.0.0'], ['0.2.0-beta.1', '0.2.0-beta.1']])('%s goes from 0.1.0 to %s', (arg, next) => {
    const p = project('0.1.0', RELEASED)
    expect(p.run('bump-version', arg).ok).toBe(true)
    expect(p.version()).toBe(next)
    expect(p.run('verify-tag', `v${next}`).ok).toBe(true)
  })

  it.each([['0.1.0', '0.1.0'], ['0.1.0', '0.0.9'], ['0.1.0', '0.1.0-rc.1'], ['0.2.0-beta.10', '0.2.0-beta.9'], ['0.1.0', '0.2']])('from %s refuses %s', (current, next) => {
    const p = project(current, RELEASED.replace('[0.1.0]', `[${current}]`))
    expect(p.run('bump-version', next).ok).toBe(false)
    expect(p.version()).toBe(current)
  })

  it('refuses a tag that differs from package.json', () => {
    expect(project('0.1.0', RELEASED).run('verify-tag', 'v0.2.0').ok).toBe(false)
  })

  it('marks alphas, betas and 0.x versions as prereleases', () => {
    const kind = (v: string) => project(v, RELEASED.replace('[0.1.0]', `[${v}]`)).run('verify-tag', `v${v}`, '--prerelease').text.trim()
    expect(kind('0.1.0')).toBe('true')
    expect(kind('1.1.0-beta.1')).toBe('true')
    expect(kind('1.0.0')).toBe('false')
  })

  it('prefers hand-written release notes and falls back to the changelog', () => {
    const p = project('0.1.0', RELEASED)
    expect(p.run('release-notes').text).toContain('- First')
    mkdirSync(path.join(p.dir, 'docs/releases'), { recursive: true })
    writeFileSync(path.join(p.dir, 'docs/releases/v0.1.0.md'), 'Welcome!\n')
    const { text } = p.run('release-notes')
    expect(text).toContain('Welcome!')
    expect(text).not.toContain('- First')
    expect(text).toContain('GPL-3.0')
  })
})
