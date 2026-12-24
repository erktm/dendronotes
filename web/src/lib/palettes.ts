// The colors of the design: tokens in styles/tokens.css, for the app and for
// what grows behind it (lib/living). In the order the settings show them;
// names and descriptions live in strings.ts.

export const PALETTES = ['ink', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet'] as const
export type Palette = (typeof PALETTES)[number]

/** The palette when none is chosen; tokens.css also puts it on :root. */
export const DEFAULT_PALETTE: Palette = 'ink'

/** Browser and app window color (meta theme-color) of each palette. */
const THEME_COLORS: Record<Palette, { light: string; dark: string }> = {
  ink: { light: '#ffffff', dark: '#1b1c1c' },
  pink: { light: '#fefdfd', dark: '#201a1c' },
  orange: { light: '#fefdfc', dark: '#201b18' },
  yellow: { light: '#fefdfc', dark: '#1d1c17' },
  green: { light: '#fcfefd', dark: '#181d19' },
  teal: { light: '#fcfefe', dark: '#151e1e' },
  blue: { light: '#fdfdfe', dark: '#171c23' },
  violet: { light: '#fdfdfe', dark: '#1d1a22' },
}

export function themeColor(palette: Palette, theme: 'light' | 'dark' | 'oled'): string {
  return theme === 'oled' ? '#000000' : THEME_COLORS[palette][theme]
}
