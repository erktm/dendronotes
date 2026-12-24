import { describe, expect, it } from 'vitest'
import tokensCSS from '../styles/tokens.css?raw'
import { DEFAULT_PALETTE, PALETTES, themeColor, type Palette } from './palettes'

// Reads the palette blocks of tokens.css: for each palette its light block,
// its dark block for the system setting, its dark block for the choice and
// its block for OLED screens.
const css = tokensCSS.replace(/\/\*[\s\S]*?\*\//g, '')

type Block = { palette: Palette; mode: 'light' | 'dark-system' | 'dark-chosen' | 'oled'; selector: string; tokens: Map<string, string> }

function blocks(): Block[] {
  const out: Block[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1]!.replace(/@media[^{]*$/, '').trim()
    const body = m[2]!
    if (!/--bg:/.test(body)) continue // sizes, fonts, peers
    const palette = /\[data-palette='([a-z]+)'\]/.exec(selector)?.[1] as Palette | undefined
    if (!palette) throw new Error(`palette block without [data-palette]: ${selector}`)
    const mode = selector.includes("data-theme='dark'")
      ? 'dark-chosen'
      : selector.includes(":not([data-theme='light'])")
        ? 'dark-system'
        : selector.includes('[data-oled]')
          ? 'oled'
          : 'light'
    const tokens = new Map([...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((t) => [t[1]!, t[2]!.trim()]))
    out.push({ palette, mode, selector, tokens })
  }
  return out
}

function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error(`cannot read ${hex}`)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

describe('color palettes', () => {
  const all = blocks()

  it('defines every palette in four blocks with the same tokens', () => {
    const tokens = [...all[0]!.tokens.keys()].sort()
    expect(tokens).toContain('accent-2')
    for (const p of PALETTES) {
      const own = all.filter((b) => b.palette === p)
      expect(own.map((b) => b.mode).sort(), p).toEqual(['dark-chosen', 'dark-system', 'light', 'oled'])
      for (const b of own) expect([...b.tokens.keys()].sort(), `${p} ${b.mode}`).toEqual(tokens)
      const [system, chosen] = ['dark-system', 'dark-chosen'].map((m) => own.find((b) => b.mode === m)!)
      expect([...system!.tokens], `${p} dark blocks agree`).toEqual([...chosen!.tokens])
    }
    expect(all.length).toBe(PALETTES.length * 4)
  })

  it('puts the default palette on :root', () => {
    const onRoot = all.filter((b) => /^:root(,|:not\(\[data-theme='light'\]\),|\[data-theme='dark'\],|\[data-oled\],)/.test(b.selector))
    expect(onRoot.map((b) => b.palette)).toEqual(Array(4).fill(DEFAULT_PALETTE))
  })

  it('leaves an OLED screen dark: black grounds, and no bright row that stays', () => {
    for (const b of all.filter((b) => b.mode === 'oled')) {
      expect([b.tokens.get('bg'), b.tokens.get('bg-side')], b.palette).toEqual(['#000000', '#000000'])
      expect(luminance(b.tokens.get('pick')!), b.palette).toBeLessThan(0.06)
      // It still stands out from the ground and from a row under the mouse.
      expect(contrast(b.tokens.get('pick')!, '#000000'), b.palette).toBeGreaterThan(1.5)
      expect(contrast(b.tokens.get('pick')!, b.tokens.get('bg-hover')!), b.palette).toBeGreaterThan(1.15)
    }
  })

  it('colors the frame around the app like the app', () => {
    for (const b of all.filter((b) => b.mode !== 'dark-system')) {
      expect(themeColor(b.palette, b.mode === 'dark-chosen' ? 'dark' : (b.mode as 'light' | 'oled')), `${b.palette} ${b.mode}`).toBe(b.tokens.get('bg'))
    }
  })

  it('keeps text readable (WCAG AA)', () => {
    for (const b of all) {
      const check = (fg: string, bg: string) =>
        expect(contrast(b.tokens.get(fg)!, b.tokens.get(bg)!), `${b.palette} ${b.mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      for (const fg of ['text', 'text-muted', 'text-faint', 'accent', 'accent-strong', 'accent-2', 'ok', 'warn', 'err']) {
        for (const bg of ['bg', 'bg-raised']) check(fg, bg)
      }
      check('on-accent', 'accent')
      check('on-pick', 'pick')
      check('text', 'accent-soft')
      // Rows under the mouse.
      check('text', 'bg-hover')
    }
  })

  it('keeps text readable on whatever grows behind it', () => {
    // It is drawn with these four, on top of each other or in between.
    const drawn = ['bg', 'live-a', 'live-b', 'live-c']
    const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    for (const b of all.filter((b) => b.mode !== 'dark-system')) {
      for (const x of drawn) {
        for (const y of drawn) {
          for (const t of [0, 0.25, 0.5, 0.75]) {
            const [p, q] = [parts(b.tokens.get(x)!), parts(b.tokens.get(y)!)]
            const color = `#${p.map((v, i) => Math.round(v + (q[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`
            for (const fg of ['text', 'text-muted', 'text-faint', 'accent', 'accent-2', 'ok', 'warn', 'err']) {
              expect(contrast(b.tokens.get(fg)!, color), `${b.palette} ${b.mode}: ${fg} on ${x} and ${y} (${t})`).toBeGreaterThanOrEqual(4.5)
            }
          }
        }
      }
    }
  })
})
