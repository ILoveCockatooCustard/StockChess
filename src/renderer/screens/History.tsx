import { useState } from 'react'
import { toPgn } from '../game/review'
import { api, errorText, useStore } from '../store'
import { Avatar } from '../ui/art'
import { Button, Choice, plural, Stage } from '../ui/controls'

type Filter = 'all' | 'play' | 'battle' | 'import'
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }

export function HistoryList() {
  const { matches, go, remove, ask, toast, saveMatch, settings } = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(50)
  const shown = matches.filter((m) => filter === 'all' || m.mode === filter)
  // Bot battles were removed in 0.4.0. Older ones stay, and keep their own filter.
  const battles = matches.some((m) => m.mode === 'battle')
  if (!matches.length) return <p className="notice">No games yet. Finished matches are saved here automatically.</p>
  return (
    <div className="history">
      <Choice label="Filter" value={filter} onChange={setFilter} options={[['all', 'All'], ['play', 'Your matches'], ...(battles ? [['battle', 'Bot battles'] as const] : []), ['import', 'Imported']]} />
      <small>{settings.keepMatches ? `Keeps your latest ${settings.keepMatches} matches` : 'Keeps all your matches'}. Press Keep to protect one. Imported games{battles ? ' and bot battles from older versions' : ''} are always kept. Change the limit in Settings, Storage.</small>
      <div className="history-rows">
        {shown.slice(0, limit).map((m) => (
          <article key={m.id} className="history-row" data-testid="history-row">
            <button className="history-open" onClick={() => go({ name: 'analysis', matchId: m.id })}>
              <Avatar src={m.white.avatar} /><span>{m.white.name}</span><strong>{m.result}</strong><Avatar src={m.black.avatar} /><span>{m.black.name}</span>
              <small>{m.reason} · {plural(Math.ceil(m.moves.length / 2), 'move')}{m.analysis ? ' · analysed' : ''}<br />{when(m.date)}</small>
            </button>
            <Button kind="small" title="Kept matches are never removed by the history limit" onClick={() => void saveMatch({ ...m, keep: !m.keep })}>{m.keep ? 'Kept ★' : 'Keep'}</Button>
            <Button kind="small" onClick={() => void api.library.exportPgn(`${m.white.name} vs ${m.black.name}`, toPgn(m)).then((ok) => ok && toast('PGN exported.'), (e) => toast(errorText(e), 'error'))}>PGN</Button>
            <Button kind="small" onClick={() => ask({ title: 'Delete this match?', text: 'It will be moved to the trash folder in your StockChess data.', yes: 'Delete', danger: true, run: () => void remove('matches', m.id) })}>Delete</Button>
          </article>
        ))}
        {!shown.length && <p className="notice">Nothing here yet.</p>}
        {shown.length > limit && <Button onClick={() => setLimit(limit + 50)}>Show more</Button>}
      </div>
    </div>
  )
}

export const HistoryScreen = () => <Stage title="Match history"><HistoryList /></Stage>
