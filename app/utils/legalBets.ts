import { betKey, COLUMNS, DOZENS, type BetType } from '../engine/bets'
import type { Pocket, Variant } from '../engine/wheel'
import { lineBetHotspots } from './matLineBets'

const OUTSIDE: BetType[] = ['red', 'black', 'odd', 'even', 'low', 'high']

/** Every position a chip can sit on, per layout — built from the same geometry the mat draws. */
function positions(variant: Variant): ReadonlySet<string> {
  const keys = new Set<string>()
  const add = (type: BetType, numbers: readonly Pocket[]): void => void keys.add(betKey(type, numbers))
  add('straight', [0])
  for (let n = 1; n <= 36; n++) add('straight', [n])
  for (const h of lineBetHotspots(variant)) add(h.type, h.numbers)
  for (const c of COLUMNS) add('column', c)
  for (const d of DOZENS) add('dozen', d)
  for (const t of OUTSIDE) add(t, [])
  if (variant === 'double') {
    add('straight', ['00'])
    add('firstFive', [0, '00', 1, 2, 3])
  }
  return keys
}

const LEGAL: Record<Variant, ReadonlySet<string>> = { single: positions('single'), double: positions('double') }

/**
 * True only for a bet that exists on this layout. A "split" of 1 and 3, or a
 * "first five" of 1–5, has the right number of numbers but is not a place on
 * the table — and would be paid as if it were.
 */
export function isLegalBet(type: BetType, numbers: readonly Pocket[], variant: Variant): boolean {
  return LEGAL[variant].has(betKey(type, numbers))
}
