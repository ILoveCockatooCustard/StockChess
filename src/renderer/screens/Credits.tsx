import { api, errorText, useStore } from '../store'
import { LogoMark } from '../ui/art'
import { Button, Stage } from '../ui/controls'

const LIBRARIES = [
  ['Electron', 'MIT', 'OpenJS Foundation and contributors'], ['Chromium', 'BSD and others', 'The Chromium Authors'], ['React', 'MIT', 'Meta Platforms and contributors'],
  ['chess.js', 'BSD-2-Clause', 'Jeff Hlywa and contributors'], ['Zustand', 'MIT', 'Paul Henschel and contributors'], ['Zod', 'MIT', 'Colin McDonnell and contributors'],
  ['electron-updater', 'MIT', 'electron-builder contributors']
] as const

export function CreditsScreen() {
  const { info, toast } = useStore()
  const link = (t: 'stockfish' | 'stockfish-source' | 'licence') => void api.app.openLink(t).catch((e) => toast(errorText(e), 'error'))
  const engine = info?.engines[0]
  return (
    <Stage title="Credits" className="credits-stage">
      <div className="credits" data-testid="credits">
        <LogoMark className="loading-mark" />
        <h2>StockChess</h2><p>Made by the StockChess contributors</p>
        <p className="muted">Design, code, piece artwork, avatars, sound and music were created for this game. All sound is synthesised while you play.</p>

        <h3>Chess engine</h3>
        <p><b>{engine?.name ?? 'Stockfish'} {engine?.version}</b> by the Stockfish developers. The project was founded by Tord Romstad, Marco Costalba, Joona Kiiski and Gary Linscott.</p>
        <p className="muted">The complete list of authors is in the AUTHORS file inside the engines folder. StockChess is not affiliated with the Stockfish project.</p>
        <div className="row"><Button kind="small" onClick={() => link('stockfish')}>Stockfish website</Button><Button kind="small" onClick={() => link('stockfish-source')}>Source code</Button></div>

        <h3>Built with</h3>
        <dl>{LIBRARIES.map(([name, licence, who]) => <div key={name}><dt>{name} <small>{licence}</small></dt><dd>{who}</dd></div>)}</dl>

        <h3>Methods</h3>
        <p>The conversion from evaluations to winning chances and accuracy follows the formulas published by Lichess.</p>

        <h3>Licence</h3>
        <p>StockChess is free software under the GNU General Public License, version 3 or later. It comes with no warranty. The full licence and all third-party notices are installed with the game.</p>
        <div className="row"><Button kind="small" onClick={() => link('licence')}>Read the licence</Button></div>
        <p className="muted">All characters are fictional. Thank you for playing.</p>
      </div>
    </Stage>
  )
}
