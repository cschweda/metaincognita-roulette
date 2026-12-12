import { describe, it, expect } from 'vitest'
import { PAYOUTS, COLUMNS, DOZENS, betKey, parseBetKey, coverage, settleBet, type Bet, type BetType, type Rules } from './bets'

const AMERICAN: Rules = { variant: 'double', evenMoney: 'none' }
const EUROPEAN: Rules = { variant: 'single', evenMoney: 'none' }

describe('pay table (Arizona / Melbourne / Colorado — identical)', () => {
  it('pins every payout', () => {
    expect(PAYOUTS).toMatchObject({
      straight: 35, split: 17, street: 11, corner: 8, firstFive: 6, sixline: 5,
      column: 2, dozen: 2, red: 1, black: 1, odd: 1, even: 1, low: 1, high: 1
    })
  })
})

describe('betKey — the identity of a layout position', () => {
  it('ignores the order the numbers arrive in', () => {
    expect(betKey('corner', [11, 7, 10, 8])).toBe('corner:7,8,10,11')
    expect(betKey('firstFive', [3, '00', 1, 0, 2])).toBe('firstFive:0,00,1,2,3')
    expect(betKey('red', [])).toBe('red:')
  })
  it('round-trips through parseBetKey and rejects junk', () => {
    const positions: { type: BetType, numbers: Bet['numbers'] }[] = [
      { type: 'split', numbers: [0, '00'] },
      { type: 'red', numbers: [] },
      { type: 'corner', numbers: [7, 8, 10, 11] },
      { type: 'firstFive', numbers: [0, '00', 1, 2, 3] },
      { type: 'column', numbers: COLUMNS[2]! }
    ]
    for (const p of positions) expect(parseBetKey(betKey(p.type, p.numbers))).toEqual(p)
    // Inherited object keys are not bet types.
    expect(parseBetKey('constructor:17')).toBeNull()
    expect(parseBetKey('toString:')).toBeNull()
    expect(parseBetKey('lucky:7')).toBeNull()
    expect(parseBetKey('straight:99')).toBeNull()
    expect(parseBetKey(null)).toBeNull()
  })
})

describe('coverage', () => {
  it('covers the right pockets for outside bets', () => {
    expect(coverage({ type: 'red', numbers: [], stakeCents: 100 }).size).toBe(18)
    expect([...coverage({ type: 'low', numbers: [], stakeCents: 100 })].sort((a, b) => +a - +b)[0]).toBe(1)
    expect(coverage({ type: 'high', numbers: [], stakeCents: 100 }).has(36)).toBe(true)
    expect(coverage({ type: 'column', numbers: COLUMNS[0]!, stakeCents: 100 }).has(34)).toBe(true)
    expect(coverage({ type: 'dozen', numbers: DOZENS[2]!, stakeCents: 100 }).has(25)).toBe(true)
  })

  it('memoizes coverage sets — equivalent bets share one Set (hot-loop perf)', () => {
    // Million-spin sims call settleBet → coverage per spin; reallocating an
    // 18-element Set every time dominates the cost. Same type+numbers must
    // return the same (immutable) instance regardless of stake.
    expect(coverage({ type: 'red', numbers: [], stakeCents: 100 }))
      .toBe(coverage({ type: 'red', numbers: [], stakeCents: 9900 }))
    expect(coverage({ type: 'split', numbers: [7, 8], stakeCents: 100 }))
      .toBe(coverage({ type: 'split', numbers: [7, 8], stakeCents: 500 }))
    expect(coverage({ type: 'firstFive', numbers: [0, '00', 1, 2, 3], stakeCents: 100 }))
      .toBe(coverage({ type: 'firstFive', numbers: [0, '00', 1, 2, 3], stakeCents: 200 }))
    // Different numbers must NOT share.
    expect(coverage({ type: 'split', numbers: [7, 8], stakeCents: 100 }))
      .not.toBe(coverage({ type: 'split', numbers: [8, 9], stakeCents: 100 }))
  })
})

describe('settlement', () => {
  it('pays a winning straight up: stake back + 35x', () => {
    const bet: Bet = { type: 'straight', numbers: [17], stakeCents: 100 }
    expect(settleBet(bet, 17, EUROPEAN)).toEqual({ won: true, returnCents: 3600 })
  })
  it('collects a losing straight up', () => {
    const bet: Bet = { type: 'straight', numbers: [17], stakeCents: 100 }
    expect(settleBet(bet, 18, EUROPEAN)).toEqual({ won: false, returnCents: 0 })
  })
  it('pays the American First Five (0,00,1,2,3) at 6:1', () => {
    const bet: Bet = { type: 'firstFive', numbers: [0, '00', 1, 2, 3], stakeCents: 100 }
    expect(settleBet(bet, 2, AMERICAN)).toEqual({ won: true, returnCents: 700 })
  })
  it('loses even-money bets on zero with no rule', () => {
    const bet: Bet = { type: 'red', numbers: [], stakeCents: 100 }
    expect(settleBet(bet, 0, EUROPEAN)).toEqual({ won: false, returnCents: 0 })
  })
  it('returns half on zero under La Partage', () => {
    const bet: Bet = { type: 'red', numbers: [], stakeCents: 100 }
    expect(settleBet(bet, 0, { variant: 'single', evenMoney: 'la_partage' }))
      .toEqual({ won: false, returnCents: 50 })
  })
  it('returns half on 00 under Surrender', () => {
    const bet: Bet = { type: 'even', numbers: [], stakeCents: 100 }
    expect(settleBet(bet, '00', { variant: 'double', evenMoney: 'surrender' }))
      .toEqual({ won: false, returnCents: 50 })
  })
})
