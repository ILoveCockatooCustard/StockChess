// One UCI engine process. Searches are serialised; a search can be cancelled at any
// time and then resolves to null. A new `go` is only sent after the previous
// `bestmove` arrived, so responses can never be attributed to the wrong search.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { EngineLine, EngineStat, SearchRequest, SearchResult } from '@shared/engine-types'

interface Job {
  req: SearchRequest
  cancelled: boolean
  resolve: (r: SearchResult | null) => void
  reject: (e: Error) => void
}

export interface UciOptions { threads: number; hashMb: number }

/** Parse a UCI `info` line that carries a score and a PV. */
export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ') || line.includes('lowerbound') || line.includes('upperbound')) return null
  const t = line.split(/\s+/)
  const num = (key: string) => { const i = t.indexOf(key); return i < 0 ? undefined : Number(t[i + 1]) }
  const pvAt = t.indexOf('pv')
  const scoreAt = t.indexOf('score')
  if (pvAt < 0 || scoreAt < 0) return null
  const value = Number(t[scoreAt + 2])
  return {
    multipv: num('multipv') ?? 1, depth: num('depth') ?? 0, pv: t.slice(pvAt + 1),
    ...(t[scoreAt + 1] === 'mate' ? { mate: value } : { cp: value })
  }
}

export class UciEngine {
  private proc: ChildProcessWithoutNullStreams | null = null
  private ready: Promise<void> | null = null
  private queue: Job[] = []
  private current: Job | null = null
  private lines = new Map<number, EngineLine>()
  private buffer = ''
  private waiters: { token: string; resolve: () => void }[] = []
  private applied = new Map<string, string>()
  private watchdog: NodeJS.Timeout | null = null
  name = ''
  private startedAt = 0
  private last: Omit<EngineStat, 'role' | 'busy'> = { limitElo: null, depth: 0, nodes: 0, nps: 0, ms: 0 }

  constructor(private readonly path: string, private options: UciOptions, private readonly log: (m: string) => void = () => {}) {}

  setOptions(o: UciOptions): void { this.options = o }

  get stat(): Omit<EngineStat, 'role'> {
    const busy = this.startedAt > 0
    return { ...this.last, busy, ms: busy ? Date.now() - this.startedAt : this.last.ms }
  }

  private start(): Promise<void> {
    return (this.ready ??= new Promise<void>((resolve, reject) => {
      const proc = spawn(this.path, [], { windowsHide: true, stdio: 'pipe' })
      this.proc = proc
      const fail = (e: Error) => { reject(e); this.teardown(proc, e) }
      const timeout = setTimeout(() => fail(new Error('The engine did not respond.')), 20_000)
      proc.on('error', fail)
      proc.stdin.on('error', () => {}) // surfaced through 'exit'
      proc.on('exit', (code) => fail(new Error(`The engine stopped unexpectedly (code ${code}).`)))
      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data', (d: string) => { if (this.proc === proc) this.onData(d) })
      this.waitFor('uciok').then(() => { clearTimeout(timeout); resolve() })
      this.send('uci')
    }))
  }

  private teardown(proc: ChildProcessWithoutNullStreams, e: Error): void {
    if (this.proc !== proc) return
    if (e.message !== 'disposed') this.log(`engine down: ${e.message}`)
    this.proc = null
    this.ready = null
    this.buffer = ''
    this.waiters = []
    this.applied.clear()
    this.startedAt = 0
    if (this.watchdog) clearTimeout(this.watchdog)
    proc.kill()
    const job = this.current
    this.current = null
    if (job) { if (job.cancelled) job.resolve(null); else job.reject(e) }
    void this.pump()
  }

  private send(cmd: string): void { this.proc?.stdin.write(cmd + '\n') }
  private waitFor(token: string): Promise<void> { return new Promise((resolve) => this.waiters.push({ token, resolve })) }

  private onData(chunk: string): void {
    this.buffer += chunk
    let nl: number
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl).trim()
      this.buffer = this.buffer.slice(nl + 1)
      if (line) this.onLine(line)
    }
  }

  private onLine(line: string): void {
    if (line.startsWith('id name ')) this.name = line.slice(8)
    const i = this.waiters.findIndex((w) => w.token === line)
    if (i >= 0) { this.waiters.splice(i, 1)[0].resolve(); return }
    if (!this.current) return
    const info = parseInfo(line)
    if (info) {
      this.lines.set(info.multipv, info)
      if (info.multipv === 1) {
        const num = (key: string) => Number(new RegExp(` ${key} (\\d+)`).exec(line)?.[1] ?? 0)
        this.last = { limitElo: this.last.limitElo, ms: this.last.ms, depth: info.depth, cp: info.cp, mate: info.mate, nodes: num('nodes'), nps: num('nps') }
      }
      return
    }
    if (line.startsWith('bestmove')) {
      const job = this.current
      this.current = null
      this.last.ms = Date.now() - this.startedAt
      this.startedAt = 0
      if (this.watchdog) clearTimeout(this.watchdog)
      const best = line.split(/\s+/)[1]
      const lines = [...this.lines.values()].sort((a, b) => a.multipv - b.multipv)
      job.resolve(job.cancelled ? null : { best: best && best !== '(none)' ? best : null, lines, depth: lines[0]?.depth ?? 0 })
      void this.pump()
    }
  }

  private setOption(name: string, value: string | number | boolean): void {
    const v = String(value)
    if (this.applied.get(name) === v) return
    this.applied.set(name, v)
    this.send(`setoption name ${name} value ${v}`)
  }

  search(req: SearchRequest): Promise<SearchResult | null> {
    return new Promise((resolve, reject) => {
      this.queue.push({ req, cancelled: false, resolve, reject })
      void this.pump()
    })
  }

  /** Cancel the running search and everything queued. */
  stop(): void {
    this.queue.splice(0).forEach((j) => j.resolve(null))
    if (this.current && !this.current.cancelled) { this.current.cancelled = true; this.send('stop') }
  }

  private async pump(): Promise<void> {
    if (this.current || !this.queue.length) return
    const job = (this.current = this.queue.shift()!)
    this.lines.clear()
    try {
      await this.start()
      const { req } = job
      this.setOption('Threads', req.threads ?? this.options.threads)
      this.setOption('Hash', req.hashMb ?? this.options.hashMb)
      this.setOption('UCI_LimitStrength', req.limitElo !== undefined)
      if (req.limitElo !== undefined) this.setOption('UCI_Elo', req.limitElo)
      this.setOption('MultiPV', req.multipv ?? 1)
      if (req.newGame) this.send('ucinewgame')
      const ready = this.waitFor('readyok')
      this.send('isready')
      await ready
      if (this.current !== job) return
      if (job.cancelled) { this.current = null; job.resolve(null); void this.pump(); return }
      this.send(`position fen ${req.fen}${req.moves?.length ? ` moves ${req.moves.join(' ')}` : ''}`)
      const limits = [req.depth ? `depth ${req.depth}` : '', req.nodes ? `nodes ${req.nodes}` : '', req.movetime ? `movetime ${req.movetime}` : ''].filter(Boolean).join(' ')
      this.send(`go ${limits || 'movetime 1000'}`)
      this.startedAt = Date.now()
      this.last = { limitElo: req.limitElo ?? null, depth: 0, nodes: 0, nps: 0, ms: 0 }
      const proc = this.proc
      // Two stages: after the computer sleeps the first timer fires at once although the
      // engine is healthy, so ask it to answer before giving up on it.
      this.watchdog = setTimeout(() => {
        this.send('stop')
        this.watchdog = setTimeout(() => { if (proc) this.teardown(proc, new Error('The engine stopped responding.')) }, 10_000)
      }, (req.movetime ?? 60_000) + 10_000)
    } catch (e) {
      // teardown() normally settles the job; this covers failures before the process existed.
      if (this.current === job) { this.current = null; job.reject(e as Error); void this.pump() }
    }
  }

  dispose(): void {
    this.queue.splice(0).forEach((j) => j.resolve(null))
    if (this.current) this.current.cancelled = true
    const proc = this.proc
    if (proc) { this.send('quit'); this.teardown(proc, new Error('disposed')) }
  }
}
