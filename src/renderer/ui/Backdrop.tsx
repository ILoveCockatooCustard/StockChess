// Animated scene behind every screen: light shafts, a fading board floor, drifting
// pieces with depth, and dust. Honours the FPS limit and animation quality.
import { useEffect, useRef } from 'react'
import type { PieceSymbol } from 'chess.js'
import { useStore } from '../store'
import { PIECE_PATHS } from './pieces'

interface Floater { x: number; y: number; z: number; type: PieceSymbol; rot: number; spin: number; phase: number }
interface Dust { x: number; y: number; r: number; v: number; phase: number }

const PATHS = Object.fromEntries(Object.entries(PIECE_PATHS).map(([k, ds]) => [k, ds.map((d) => new Path2D(d))])) as Record<PieceSymbol, Path2D[]>
/**
 * Piece silhouettes with a rim light, rendered once and reused every frame:
 * fill the shape in emerald, then cover all but its lit edge with a dark copy.
 */
function sprite(type: PieceSymbol, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.scale(size / 100, size / 100)
  const rim = g.createLinearGradient(20, 0, 90, 90)
  rim.addColorStop(0, '#1c6b50'); rim.addColorStop(0.55, '#3fd9a0'); rim.addColorStop(1, '#0f5a41')
  g.fillStyle = rim
  for (const p of PATHS[type]) g.fill(p)
  g.globalCompositeOperation = 'source-atop'
  const edge = size > 400 ? 1.1 : 2
  const body = g.createLinearGradient(10, 10, 90, 90)
  body.addColorStop(0, '#0a0f0d'); body.addColorStop(0.6, '#14211c'); body.addColorStop(1, '#1b3a2f')
  g.fillStyle = body; g.shadowColor = '#14211c'; g.shadowBlur = size * 0.012
  g.translate(-edge, edge * 0.35)
  for (const p of PATHS[type]) g.fill(p)
  return c
}

/** Soft light shafts, blurred once up front because blurring per frame is expensive. */
function shafts(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 480; c.height = 270
  const g = c.getContext('2d')!
  g.filter = 'blur(13px)'
  for (let i = 0; i < 4; i++) {
    const x = 235 + i * 75; const lean = 110 + i * 26
    const s = g.createLinearGradient(x, 0, x - lean, 270)
    s.addColorStop(0, 'rgba(120,255,205,.2)'); s.addColorStop(0.85, 'rgba(120,255,205,0)')
    g.fillStyle = s; g.beginPath(); g.moveTo(x, -20); g.lineTo(x + 26, -20); g.lineTo(x - lean + 60, 290); g.lineTo(x - lean - 24, 290); g.fill()
  }
  return c
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export function Backdrop({ intense }: { intense: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const quality = useStore((s) => s.settings.animationQuality)
  const fps = useStore((s) => s.settings.fpsLimit)
  const strength = useRef(intense ? 1 : 0)
  const target = useRef(intense ? 1 : 0)
  useEffect(() => { target.current = intense ? 1 : 0 }, [intense])

  useEffect(() => {
    const canvas = ref.current!
    const g = canvas.getContext('2d')!
    const types: PieceSymbol[] = ['k', 'q', 'n', 'b', 'r', 'p']
    const floaters: Floater[] = Array.from({ length: quality === 'high' ? 13 : 6 }, (_, i) => ({
      x: rand(0.36, 1.05), y: Math.random(), z: rand(0.25, 1), type: types[i % 6], rot: rand(-0.5, 0.5), spin: rand(-0.12, 0.12), phase: rand(0, 6.28)
    })).sort((a, b) => a.z - b.z)
    const dust: Dust[] = Array.from({ length: quality === 'high' ? 90 : quality === 'low' ? 30 : 0 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.5, 2), v: rand(0.006, 0.03), phase: rand(0, 6.28) }))
    const small = Object.fromEntries(types.map((t) => [t, sprite(t, 256)])) as Record<PieceSymbol, HTMLCanvasElement>
    const hero = sprite('n', 1200)
    const light2 = shafts()
    let w = 0; let h = 0
    let mx = 0; let my = 0; let sx = 0; let sy = 0
    const resize = () => {
      const dpr = quality === 'high' ? Math.min(devicePixelRatio, 1.5) : 1
      w = canvas.width = Math.round(innerWidth * dpr); h = canvas.height = Math.round(innerHeight * dpr)
      if (quality === 'off') draw(0, 0)
    }
    const mouse = (e: MouseEvent) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5 }

    const drawPiece = (img: HTMLCanvasElement, x: number, y: number, size: number, rot: number, alpha: number) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = alpha
      g.drawImage(img, -size / 2, -size / 2, size, size)
      g.restore()
    }

    const draw = (t: number, dt: number) => {
      strength.current += (target.current - strength.current) * Math.min(1, dt * 3)
      if (quality === 'off') strength.current = target.current
      const k = strength.current
      sx += (mx - sx) * Math.min(1, dt * 2); sy += (my - sy) * Math.min(1, dt * 2)
      g.globalAlpha = 1
      const bg = g.createLinearGradient(0, 0, 0, h)
      bg.addColorStop(0, '#0d1211'); bg.addColorStop(0.6, '#0b0f0e'); bg.addColorStop(1, '#060908')
      g.fillStyle = bg; g.fillRect(0, 0, w, h)

      // Key light
      const lx = w * (0.72 - sx * 0.05); const ly = h * 0.3
      const light = g.createRadialGradient(lx, ly, 0, lx, ly, h * 0.95)
      const pulse = 0.2 + Math.sin(t * 0.5) * 0.03
      light.addColorStop(0, `rgba(31,168,118,${pulse * (0.35 + 0.65 * k)})`); light.addColorStop(1, 'rgba(31,168,118,0)')
      g.fillStyle = light; g.fillRect(0, 0, w, h)

      // Board floor in perspective
      const horizon = h * 0.64
      const cx = w * (0.66 - sx * 0.06)
      g.save(); g.beginPath(); g.rect(0, horizon, w, h); g.clip()
      for (let r = 0; r < 9; r++) {
        const y0 = horizon + (h - horizon) * (1 / (9 - r) - 1 / 10) * 1.15; const y1 = horizon + (h - horizon) * (1 / (8.02 - Math.min(r, 8)) - 1 / 10) * 1.15
        for (let c = -9; c < 9; c++) {
          if ((r + c) & 1) continue
          const s0 = (y0 - horizon) * 0.9 + h * 0.03; const s1 = (y1 - horizon) * 0.9 + h * 0.03
          g.globalAlpha = Math.min(0.5, 0.06 + r * 0.05) * (0.3 + 0.7 * k)
          g.fillStyle = '#14332a'
          g.beginPath(); g.moveTo(cx + c * s0, y0); g.lineTo(cx + (c + 1) * s0, y0); g.lineTo(cx + (c + 1) * s1, y1); g.lineTo(cx + c * s1, y1); g.fill()
        }
      }
      g.restore()

      if (quality === 'high') {
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = (0.75 + Math.sin(t * 0.35) * 0.2) * (0.15 + 0.85 * k)
        g.drawImage(light2, Math.sin(t * 0.1) * w * 0.02, 0, w, h)
        g.restore()
      }

      // Hero knight with its reflection on the floor
      if (k > 0.02) {
        const size = h * 0.88; const hx = w * (0.74 + sx * 0.02); const hy = h * (0.47 + Math.sin(t * 0.4) * 0.006 + sy * 0.01)
        drawPiece(hero, hx, hy, size, Math.sin(t * 0.25) * 0.01, k)
        g.save(); g.translate(hx, hy + size * 0.76); g.scale(1, -1); g.globalAlpha = 0.14 * k
        g.drawImage(hero, -size / 2, -size / 2, size, size); g.restore()
      }

      for (const f of floaters) {
        f.y -= dt * 0.012 * (0.4 + f.z); f.rot += f.spin * dt
        if (f.y < -0.2) { f.y = 1.2; f.x = rand(0.36, 1.05) }
        const bob = Math.sin(t * 0.6 + f.phase) * 0.01
        drawPiece(small[f.type], w * (f.x + sx * 0.08 * f.z), h * (f.y + bob + sy * 0.06 * f.z), h * (0.06 + f.z * 0.13), f.rot, (0.15 + f.z * 0.6) * (0.2 + 0.8 * k))
      }

      g.save(); g.globalCompositeOperation = 'lighter'
      for (const d of dust) {
        d.y -= d.v * dt; d.x += Math.sin(t * 0.4 + d.phase) * 0.0002
        if (d.y < -0.02) { d.y = 1.02; d.x = Math.random() }
        g.globalAlpha = (0.25 + 0.25 * Math.sin(t * 1.4 + d.phase)) * (0.4 + 0.6 * k)
        g.fillStyle = '#8dffd3'; g.beginPath(); g.arc(d.x * w, d.y * h, d.r * (h / 900), 0, 6.283); g.fill()
      }
      g.restore()

      g.globalAlpha = 1
      const v = g.createLinearGradient(0, 0, w, 0)
      v.addColorStop(0, 'rgba(5,8,7,.85)'); v.addColorStop(0.42, 'rgba(5,8,7,.15)'); v.addColorStop(1, 'rgba(5,8,7,.35)')
      g.fillStyle = v; g.fillRect(0, 0, w, h)
    }

    let raf = 0; let last = 0
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop)
      if (document.hidden || (fps && ms - last < 1000 / fps - 1.5)) return
      const dt = Math.min(0.1, (ms - last) / 1000); last = ms
      draw(ms / 1000, dt)
    }
    resize()
    addEventListener('resize', resize); addEventListener('mousemove', mouse)
    if (quality !== 'off') raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('mousemove', mouse) }
    // With animations off the still frame must be redrawn when the scene changes.
  }, [quality, fps, quality === 'off' && intense]) // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className="backdrop" aria-hidden="true" />
}
