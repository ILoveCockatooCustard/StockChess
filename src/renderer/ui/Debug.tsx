// F3 developer overlay. Reads only; it never changes a match.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { formatEval } from '@shared/analysis'
import type { DebugInfo } from '@shared/api'
import type { EngineStat } from '@shared/engine-types'
import { describeExpiry } from '@shared/rules'
import type { Match } from '../game/match'
import { api, useStore } from '../store'

const POLL_MS = 500
const NAMES = { white: 'White', black: 'Black', analysis: 'Analysis' } as const
const score = (s: EngineStat) => (s.cp === undefined && s.mate === undefined ? '–' : formatEval(s.mate !== undefined ? { mate: s.mate } : { cp: s.cp }))
const big = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n))

function useFps(): number {
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let raf = 0; let frames = 0; let since = performance.now()
    const tick = (t: number) => {
      frames++
      if (t - since >= POLL_MS) { setFps(Math.round((frames * 1000) / (t - since))); frames = 0; since = t }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return fps
}

export function DebugOverlay() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'F3') { e.preventDefault(); setOpen((x) => !x) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return open ? <Panel /> : null
}

function Panel() {
  const info = useStore((s) => s.info)
  const live = useStore((s) => s.live)
  const screen = useStore((s) => s.screen.name)
  const limit = useStore((s) => s.settings.fpsLimit)
  const fps = useFps()
  const [d, setD] = useState<DebugInfo | null>(null)
  useEffect(() => {
    let on = true
    const poll = () => api.app.debug().then((x) => { if (on) setD(x) }, () => { /* shown as missing values */ })
    void poll()
    const t = setInterval(poll, POLL_MS)
    return () => { on = false; clearInterval(t) }
  }, [])
  const engine = info?.engines[0]
  return (
    <aside className="debug" data-testid="debug" aria-label="Debug overlay">
      <h4>Debug <small>F3 to close</small></h4>
      <dl>
        <dt>StockChess</dt><dd>{info?.version ?? '–'}</dd>
        <dt>Engine</dt><dd>{engine ? `${engine.name} ${engine.version}` : 'none'}</dd>
        <dt>Engine build</dt><dd>{d?.engineBuild?.replace(/^stockfish-windows-|\.exe$/g, '') ?? '–'}</dd>
        <dt>Screen</dt><dd>{screen}</dd>
        <dt>FPS</dt><dd>{fps}{limit ? ` (scenery limited to ${limit})` : ''}</dd>
        <dt>CPU, StockChess</dt><dd>{d ? `${d.appCpu.toFixed(1)}%` : '–'}</dd>
        <dt>CPU, whole computer</dt><dd>{d ? `${d.systemCpu.toFixed(0)}%` : '–'}</dd>
        <dt>Memory, StockChess</dt><dd>{d ? `${d.appMemoryMb} MB, without engines` : '–'}</dd>
        <dt>Memory free</dt><dd>{d ? `${d.freeMemoryMb} MB` : '–'}</dd>
      </dl>
      <table><thead><tr><th>Process</th><th>Limit</th><th>Eval</th><th>Depth</th><th>Time</th><th>Nodes</th><th>N/s</th></tr></thead>
        <tbody>{d?.engines.map((e) => <tr key={e.role} className={e.busy ? 'busy' : ''}><td>{NAMES[e.role]}</td><td>{e.limitElo ?? 'full'}</td><td>{score(e)}</td><td>{e.depth}</td><td>{(e.ms / 1000).toFixed(2)} s</td><td>{big(e.nodes)}</td><td>{big(e.nps)}</td></tr>)}</tbody></table>
      {!d?.engines.length && <p>No engine process running</p>}
      {live ? <MatchPanel match={live} /> : <p>No match running</p>}
    </aside>
  )
}

function MatchPanel({ match }: { match: Match }) {
  const v = useSyncExternalStore(match.subscribe, match.getView)
  return (
    <>
      <dl><dt>Position</dt><dd>{v.status}, half-move {v.moves.length}</dd><dt>Evaluation (White)</dt><dd>{formatEval(v.evaluation)}</dd></dl>
      {(['w', 'b'] as const).map((c) => {
        const side = c === 'w' ? match.config.white : match.config.black
        const e = v.effective[c]
        if (side.kind !== 'bot' || !e) return null
        const effects = v.abilities[c].effects
        return (
          <div key={c} className="debug-bot" data-testid={`debug-${c}`}>
            <b>{side.bot.name}</b> {v.thinking === c && <i>thinking {(v.thinkingMs / 1000).toFixed(1)} s</i>}
            <dl>
              <dt>Engine Elo</dt><dd>{e.unrestricted ? 'unrestricted' : `${e.elo} ${e.elo < 1320 ? '(simulated)' : '(UCI_Elo)'}`}</dd>
              <dt>Blunders</dt><dd>{e.unrestricted || !e.blundersEnabled ? 'off' : `${e.blunderProbability}%`}</dd>
              <dt>Aggressiveness</dt><dd>{e.aggressiveness}</dd><dt>Thinking time</dt><dd>{e.thinkTimeMs} ms</dd>
            </dl>
            <ul>{effects.slice(-8).map((x) => <li key={x.uid}>{side.bot.abilities.find((a) => a.id === x.ruleId)?.name}: {x.action.type}{x.action.value !== undefined ? ` ${x.action.value}` : ''} ({describeExpiry(x, v.elapsedMs)})</li>)}</ul>
            <small>{effects.length} active effect{effects.length === 1 ? '' : 's'}</small>
          </div>
        )
      })}
    </>
  )
}
