import { colorOf, type Color, type Pocket } from '../engine/wheel'

/** Background for a pocket chip — the one palette every result badge shares. */
export const POCKET_BG: Record<Color, string> = {
  red: 'var(--chip-red)',
  black: '#262626',
  green: 'var(--chip-green)'
}

export function pocketBg(p: Pocket): string {
  return POCKET_BG[colorOf(p)]
}
