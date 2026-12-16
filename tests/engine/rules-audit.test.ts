// Audits against the real Stockfish: legal moves, and the fallback for older processors.
// Skipped when the engine has not been fetched.
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Chess } from 'chess.js'
import { afterAll, describe, expect, it } from 'vitest'
import { effective, initialAbilityState } from '@shared/rules'
import { chooseMove } from '@shared/strength'
import { EngineManager } from '../../src/main/engine-manager'
import { makeBot, seeded } from '../helpers'

const dir = path.resolve(__dirname, '../../engines')
const bin = path.join(dir, 'stockfish-17.1', 'bin', 'win32-x64')
const AVX2 = 'stockfish-windows-x86-64-avx2.exe'
const SSE41 = 'stockfish-windows-x86-64-sse41-popcnt.exe'
const ready = existsSync(path.join(bin, AVX2)) && existsSync(path.join(bin, SSE41))

/** Raw UCI session: `go perft` is not part of the game's own engine interface. */
class Raw {
  private out = ''
  private check = () => {}
  private proc: ChildProcessWithoutNullStreams
  constructor(file: string) { this.proc = spawn(file, { windowsHide: true }); this.proc.stdout.on('data', (d: Buffer) => { this.out += d.toString(); this.check() }) }
  ask(cmds: string[], until: RegExp): Promise<string> {
    this.out = ''
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no answer to ${cmds.at(-1)}: ${this.out}`)), 20_000)
      this.check = () => { if (until.test(this.out)) { clearTimeout(timer); this.check = () => {}; resolve(this.out) } }
      this.proc.stdin.write(cmds.join('\n') + '\n')
    })
  }
  async moves(fen: string): Promise<string[]> {
    const out = await this.ask([`position fen ${fen}`, 'go perft 1'], /Nodes searched: \d+\s/)
    return [...out.matchAll(/^([a-h][1-8][a-h][1-8][qrbn]?): 1/gm)].map((m) => m[1]).sort()
  }
  close() { this.proc.kill() }
}

const managers: EngineManager[] = []
afterAll(() => managers.forEach((m) => m.disposeAll()))

describe.skipIf(!ready)('rules of chess, compared with Stockfish', () => {
  // 150 games take several minutes; set AUDIT_GAMES=150 for the full audit before a release.
  const games = Number(process.env.AUDIT_GAMES ?? 25)
  it('agrees on every legal move in tricky positions and random games', async () => {
    const sf = new Raw(path.join(bin, AVX2))
    const compare = async (c: Chess) => {
      const ours = c.moves({ verbose: true }).map((m) => m.lan).sort()
      const theirs = await sf.moves(c.fen())
      if (ours.join() !== theirs.join()) throw new Error(`${c.fen()}\nours:   ${ours.join(' ')}\ntheirs: ${theirs.join(' ')}`)
    }
    const tricky = [
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
      'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', '8/8/8/K2pP2r/8/8/8/7k w - d6 0 1', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', '4k3/8/8/8/1b6/8/3N2r1/4K2r w - - 0 1'
    ]
    let positions = 0
    for (const fen of tricky) { const c = new Chess(fen); await compare(c); for (const m of c.moves()) { const n = new Chess(fen); n.move(m); await compare(n); positions++ } }
    const r = seeded(99)
    for (let g = 0; g < games; g++) {
      const c = new Chess()
      while (!c.isGameOver() && c.history().length < 160) {
        await compare(c); positions++
        const moves = c.moves({ verbose: true })
        // Prefer rare moves, so that games contain castling, en passant and promotion.
        const rare = moves.filter((m) => m.isEnPassant() || m.isPromotion() || m.isKingsideCastle() || m.isQueensideCastle())
        const pool = rare.length && r() < 0.6 ? rare : moves
        c.move(pool[Math.floor(r() * pool.length)])
      }
      await compare(c)
      // Stockfish must agree on how the game ended.
      if (c.isCheckmate() || c.isStalemate()) expect(await sf.moves(c.fen())).toEqual([])
    }
    sf.close()
    console.log(`compared ${positions} positions`)
    expect(positions).toBeGreaterThan(games * 60)
  }, 600_000)
})

describe.skipIf(!ready)('older processors', () => {
  it('the second build is compiled without AVX2 or BMI2, and plays', async () => {
    const sf = new Raw(path.join(bin, SSE41))
    const info = await sf.ask(['compiler'], /Compilation settings\s*:[^\n]*\n/)
    expect(info).toMatch(/SSE41/)
    expect(info).not.toMatch(/AVX|BMI2/)
    expect(await sf.moves(new Chess().fen())).toHaveLength(20)
    sf.close()
  })

  /** An engines folder whose fast build dies like an unsupported instruction would. */
  const crippled = (make: (file: string) => void) => {
    const root = mkdtempSync(path.join(tmpdir(), 'stockchess-cpu-'))
    const target = path.join(root, 'stockfish-17.1', 'bin', 'win32-x64')
    mkdirSync(target, { recursive: true })
    cpSync(path.join(dir, 'stockfish-17.1', 'engine.json'), path.join(root, 'stockfish-17.1', 'engine.json'))
    copyFileSync(path.join(bin, SSE41), path.join(target, SSE41))
    make(path.join(target, AVX2))
    const log: string[] = []
    const m = new EngineManager(root, (x) => log.push(x))
    managers.push(m)
    return { m, log }
  }
  const play = async (m: EngineManager) => {
    const bot = makeBot({ startingElo: 1500 }); const c = new Chess()
    for (let i = 0; i < 6; i++) {
      const r = await chooseMove({ engine: m, role: i % 2 ? 'black' : 'white', bot, eff: effective(bot, initialAbilityState()), startFen: new Chess().fen(), moves: c.history({ verbose: true }).map((x) => x.lan), history: c.history(), chess: c, movetime: 50 })
      c.move({ from: r!.uci.slice(0, 2), to: r!.uci.slice(2, 4), promotion: r!.uci[4] })
    }
    expect(c.history()).toHaveLength(6)
  }

  it('falls back when the fast build hits an illegal instruction', async () => {
    // A real program that executes the undefined instruction UD2 and is killed by Windows.
    const code = `using System;using System.Runtime.InteropServices;class P{[DllImport("kernel32")]static extern IntPtr VirtualAlloc(IntPtr a,UIntPtr s,uint t,uint p);[DllImport("kernel32")]static extern uint SetErrorMode(uint m);delegate void F();static void Main(){SetErrorMode(3);IntPtr m=VirtualAlloc(IntPtr.Zero,(UIntPtr)4096u,0x3000,0x40);Marshal.Copy(new byte[]{0x0F,0x0B},0,m,2);((F)Marshal.GetDelegateForFunctionPointer(m,typeof(F)))();}}`
    const { m, log } = crippled((file) => {
      const src = `${file}.cs`
      writeFileSync(src, code)
      execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', `/out:${file}`, src])
    })
    expect(await m.warmUp()).toBe(SSE41)
    expect(log.join('\n')).toMatch(/avx2\.exe unusable/)
    await play(m)
  })
  it('falls back when the fast build is damaged or missing', async () => {
    const broken = crippled((file) => writeFileSync(file, 'not a program'))
    expect(await broken.m.warmUp()).toBe(SSE41)
    const missing = crippled(() => {})
    expect(await missing.m.warmUp()).toBe(SSE41)
    await play(missing.m)
  })
})
