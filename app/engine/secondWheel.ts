// The Second Wheel: our own bonus rule for a single-zero table, built the way the
// documented bonus roulettes are (see docs/second-wheel.md). Single numbers and
// splits pay less than usual; when one of them wins, a second wheel of 24 equal
// wedges multiplies what it pays. Nothing else on the layout changes.
import type { BetType, Rules } from './bets'
import type { Rng } from './prng'

/** Clockwise, all the same width, so each wedge is exactly 1 in 24. */
export const WEDGES: readonly number[] = [8, 1, 1, 1, 2, 1, 1, 1, 5, 1, 1, 1, 2, 1, 1, 1, 3, 1, 1, 1, 2, 1, 1, 1]

/** The bets that turn the second wheel, and the "X" in the X to 1 they pay before it does. */
export const BONUS_PAYOUTS: Partial<Record<BetType, number>> = { straight: 21, split: 10 }

export function carriesBonus(type: BetType, rules: Rules): boolean {
  return rules.secondWheel === true && BONUS_PAYOUTS[type] !== undefined
}

/** A wedge, each equally likely. Uses the same stream as the ball. */
export function drawWedge(rng: Rng): number {
  return Math.floor(rng() * WEDGES.length)
}

export function isWedge(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < WEDGES.length
}

/** What a wedge multiplies by. No wedge (the wheel did not turn) multiplies by one. */
export function multiplierOf(wedge: number | null | undefined): number {
  return isWedge(wedge) ? WEDGES[wedge]! : 1
}

/** Each multiplier with the number of wedges that carry it, smallest first. */
export const WEDGE_COUNTS: { multiplier: number, wedges: number }[] = [...new Set(WEDGES)]
  .sort((a, b) => a - b)
  .map(multiplier => ({ multiplier, wedges: WEDGES.filter(w => w === multiplier).length }))
