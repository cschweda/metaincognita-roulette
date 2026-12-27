import { type Pocket, type Variant, REDS } from './wheel'
import { winningsCents } from './money'
import { BONUS_PAYOUTS, carriesBonus } from './secondWheel'

export type BetType
  = | 'straight' | 'split' | 'street' | 'corner' | 'firstFive' | 'sixline'
    | 'column' | 'dozen' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high'

// X in "X to 1" — identical across Arizona, Melbourne and Colorado pay tables.
export const PAYOUTS: Record<BetType, number> = {
  straight: 35, split: 17, street: 11, corner: 8, firstFive: 6, sixline: 5,
  column: 2, dozen: 2, red: 1, black: 1, odd: 1, even: 1, low: 1, high: 1
}

export type EvenMoneyRule = 'none' | 'la_partage' | 'surrender' // En Prison: later plan (stateful)
export interface Rules {
  variant: Variant
  evenMoney: EvenMoneyRule
  /** Single numbers and splits pay less, then the second wheel multiplies the win. */
  secondWheel?: boolean
}

/** The "X" in the X to 1 a bet pays at this table, before any second wheel. */
export function payoutFor(type: BetType, rules: Rules): number {
  return carriesBonus(type, rules) ? BONUS_PAYOUTS[type]! : PAYOUTS[type]
}

// Inside bets and column/dozen carry their explicit pockets in `numbers`.
// Outside even-money/range bets derive coverage from the type.
export interface Bet { type: BetType, numbers: Pocket[], stakeCents: number }

export interface Settlement { won: boolean, returnCents: number } // returnCents = stake + winnings, else 0 (or half-back)

const EVEN_MONEY: ReadonlySet<BetType> = new Set<BetType>(['red', 'black', 'odd', 'even', 'low', 'high'])

function range(a: number, b: number): number[] {
  const r: number[] = []
  for (let i = a; i <= b; i++) r.push(i)
  return r
}

export const COLUMNS: number[][] = [
  [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34],
  [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35],
  [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36]
]
export const DOZENS: number[][] = [range(1, 12), range(13, 24), range(25, 36)]

function computeCoverage(bet: Bet): ReadonlySet<Pocket> {
  switch (bet.type) {
    case 'red': return new Set<Pocket>([...REDS])
    case 'black': return new Set<Pocket>(range(1, 36).filter(n => !REDS.has(n)))
    case 'odd': return new Set<Pocket>(range(1, 36).filter(n => n % 2 === 1))
    case 'even': return new Set<Pocket>(range(1, 36).filter(n => n % 2 === 0))
    case 'low': return new Set<Pocket>(range(1, 18))
    case 'high': return new Set<Pocket>(range(19, 36))
    default: return new Set<Pocket>(bet.numbers)
  }
}

// Memoized per type+numbers: settleBet runs once per simulated spin, and the
// million-spin proofs/sims would otherwise reallocate an 18-element Set each
// time. Returned sets are shared — treat them as immutable.
const coverageCache = new Map<string, ReadonlySet<Pocket>>()

/**
 * Canonical identity of a bet position: the type plus its numbers in a stable
 * order. Two bets with the same key are the same spot on the layout. It is also
 * the `data-zone` format of the mat (`red:`, `corner:7,8,10,11`).
 */
export function betKey(type: BetType, numbers: readonly Pocket[]): string {
  // 00 sits between 0 and 1, as it does on the layout.
  const rank = (p: Pocket): number => (p === '00' ? 0.5 : p)
  const sorted = [...numbers].sort((a, b) => rank(a) - rank(b))
  return type + ':' + sorted.join(',')
}

/** How many numbers a bet of each type names (outside bets derive theirs from the type). */
const NUMBER_COUNT: Record<BetType, number> = {
  straight: 1, split: 2, street: 3, corner: 4, firstFive: 5, sixline: 6, column: 12, dozen: 12,
  red: 0, black: 0, odd: 0, even: 0, low: 0, high: 0
}

/**
 * True when the numbers fit the bet type: the right count, no repeats. A first,
 * cheap line of defence for keys read off the page; whether the bet is a real
 * position on the layout is checked by isLegalBet (utils/legalBets) wherever a
 * bet is placed or loaded.
 */
export function isWellFormedBet(type: BetType, numbers: readonly Pocket[]): boolean {
  return numbers.length === NUMBER_COUNT[type] && new Set(numbers).size === numbers.length
}

/** Inverse of betKey. Returns null for anything that is not a well-formed bet of a known type. */
export function parseBetKey(key: string | null | undefined): { type: BetType, numbers: Pocket[] } | null {
  if (!key) return null
  const idx = key.indexOf(':')
  if (idx === -1) return null
  const type = key.slice(0, idx)
  if (!Object.hasOwn(PAYOUTS, type)) return null // own keys only — not 'constructor' and friends
  const rest = key.slice(idx + 1)
  const numbers: Pocket[] = rest === '' ? [] : rest.split(',').map(s => (s === '00' ? '00' : Number(s)))
  if (numbers.some(n => n !== '00' && (!Number.isInteger(n) || n < 0 || n > 36))) return null
  if (!isWellFormedBet(type as BetType, numbers)) return null
  return { type: type as BetType, numbers }
}

export function coverage(bet: Bet): ReadonlySet<Pocket> {
  const key = betKey(bet.type, bet.numbers)
  let set = coverageCache.get(key)
  if (!set) {
    set = computeCoverage(bet)
    coverageCache.set(key, set)
  }
  return set
}

export function covers(bet: Bet, result: Pocket): boolean {
  return coverage(bet).has(result)
}

/** `multiplier` is the second wheel's, and counts only for bets that carry it. */
export function settleBet(bet: Bet, result: Pocket, rules: Rules, multiplier = 1): Settlement {
  if (covers(bet, result)) {
    const pays = payoutFor(bet.type, rules) * (carriesBonus(bet.type, rules) ? multiplier : 1)
    return { won: true, returnCents: bet.stakeCents + winningsCents(bet.stakeCents, pays) }
  }
  const isZero = result === 0 || result === '00'
  const halfBack = rules.evenMoney === 'la_partage' || rules.evenMoney === 'surrender'
  if (isZero && halfBack && EVEN_MONEY.has(bet.type)) {
    return { won: false, returnCents: Math.floor(bet.stakeCents / 2) }
  }
  return { won: false, returnCents: 0 }
}
