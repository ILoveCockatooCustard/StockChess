// Discovers installed engines and owns one process per role.
// To add an engine version: create engines/<id>/engine.json and run engine:fetch.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { EngineInfo, EngineRole, EngineStat, SearchRequest, SearchResult } from '@shared/engine-types'
import { UciEngine, type UciOptions } from './uci-engine'

const manifestSchema = z.object({
  id: z.string(), name: z.string(), version: z.string(), sourceUrl: z.string(),
  eloMin: z.number(), eloMax: z.number(),
  binaries: z.record(z.string(), z.array(z.object({ file: z.string().regex(/^[\w.-]+$/) })))
})

interface Installed extends EngineInfo { candidates: string[] }

export class EngineManager {
  private engines: Installed[]
  private running = new Map<EngineRole, UciEngine>()
  private binary: Promise<string> | null = null
  private selected: string
  private options: UciOptions = { threads: 1, hashMb: 64 }

  constructor(dir: string, private readonly log: (m: string) => void) {
    this.engines = this.discover(dir)
    this.selected = this.engines[0]?.id ?? ''
  }

  private discover(dir: string): Installed[] {
    if (!existsSync(dir)) return []
    const target = `${process.platform}-${process.arch}`
    return readdirSync(dir).flatMap((id) => {
      try {
        const m = manifestSchema.parse(JSON.parse(readFileSync(path.join(dir, id, 'engine.json'), 'utf8')))
        const candidates = (m.binaries[target] ?? []).map((b) => path.join(dir, id, 'bin', target, b.file)).filter((f) => existsSync(f))
        return [{ id: m.id, name: m.name, version: m.version, sourceUrl: m.sourceUrl, eloMin: m.eloMin, eloMax: m.eloMax, available: candidates.length > 0, candidates }]
      } catch (e) {
        this.log(`ignoring engine ${id}: ${String(e)}`)
        return []
      }
    })
  }

  list(): EngineInfo[] {
    return this.engines.map(({ id, name, version, sourceUrl, eloMin, eloMax, available }) => ({ id, name, version, sourceUrl, eloMin, eloMax, available }))
  }

  configure(engineId: string, options: UciOptions): void {
    if (engineId !== this.selected && this.engines.some((e) => e.id === engineId)) {
      this.selected = engineId
      this.binary = null
      this.disposeAll()
    }
    this.options = options
    for (const [role, e] of this.running) e.setOptions(this.optionsFor(role))
  }

  /** Analysis runs beside play, so it gets a smaller share of the CPU. */
  private optionsFor(role: EngineRole): UciOptions {
    return role === 'analysis' ? { threads: Math.max(1, Math.floor(this.options.threads / 2)), hashMb: this.options.hashMb } : this.options
  }

  /** The fastest build this CPU can execute. An unsupported build crashes on start. */
  private resolveBinary(): Promise<string> {
    return (this.binary ??= (async () => {
      const engine = this.engines.find((e) => e.id === this.selected)
      if (!engine?.candidates.length) throw new Error('Stockfish is not installed. Run "npm run engine:fetch", or reinstall StockChess.')
      for (const file of engine.candidates) {
        const probe = new UciEngine(file, { threads: 1, hashMb: 16 }, this.log)
        try {
          const r = await probe.search({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 4 })
          if (r?.best) { this.log(`engine: ${probe.name} (${path.basename(file)})`); this.build = path.basename(file); return file }
        } catch (e) {
          this.log(`build ${path.basename(file)} unusable: ${String(e)}`)
        } finally { probe.dispose() }
      }
      throw new Error('No bundled Stockfish build runs on this computer.')
    })().catch((e) => { this.binary = null; throw e }))
  }

  /** Validates that the engine really works; used by the loading screen. */
  async warmUp(): Promise<string> { return path.basename(await this.resolveBinary()) }

  /** File name of the build in use, once one has been found to work. */
  build: string | null = null
  stats(): EngineStat[] { return [...this.running].map(([role, e]) => ({ role, ...e.stat })) }

  /** Bumped by stop(), so a search still waiting for the binary is cancelled too. */
  private epoch: Record<EngineRole, number> = { white: 0, black: 0, analysis: 0 }

  async search(role: EngineRole, req: SearchRequest): Promise<SearchResult | null> {
    const epoch = this.epoch[role]
    const file = await this.resolveBinary()
    if (epoch !== this.epoch[role]) return null
    let e = this.running.get(role)
    if (!e) {
      e = new UciEngine(file, this.optionsFor(role), (m) => this.log(`[${role}] ${m}`))
      this.running.set(role, e)
    }
    return e.search(req)
  }

  stop(role: EngineRole): void { this.epoch[role]++; this.running.get(role)?.stop() }

  disposeAll(): void {
    for (const role of this.running.keys()) this.epoch[role]++
    this.running.forEach((e) => e.dispose())
    this.running.clear()
  }
}
