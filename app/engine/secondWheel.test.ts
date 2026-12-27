import { describe, it, expect } from 'vitest'
import { PAYOUTS, settleBet, payoutFor, COLUMNS, DOZENS, type Bet, type BetType, type Rules } from './bets'
import { edgePct } from './ev'
import { mulberry32 } from './prng'
import { RouletteGame, settleRound } from './round'
import { WEDGES, WEDGE_COUNTS, carriesBonus, drawWedge, multiplierOf } from './secondWheel'
import { measureEdge } from './sim'

const RULES: Rules = { variant: 'single', evenMoney: 'none', secondWheel: true }
const PLAIN: Rules = { variant: 'single', evenMoney: 'none' }
const bet = (type: BetType, numbers: number[] = []): Bet => ({ type, numbers, stakeCents: 100 })
const OTHERS: Bet[] = [bet('street', [7, 8, 9]), bet('corner', [7, 8, 10, 11]), bet('sixline', [7, 8, 9, 10, 11, 12]),
  bet('column', COLUMNS[0]!), bet('dozen', DOZENS[0]!), bet('red'), bet('black'), bet('odd'), bet('even'), bet('low'), bet('high')]

describe('the Second Wheel', () => {
  it('has 24 wedges that add up to 40', () => {
    expect(WEDGES).toHaveLength(24)
    expect(WEDGES.reduce((a, b) => a + b, 0)).toBe(40)
    expect(WEDGE_COUNTS).toEqual([{ multiplier: 1, wedges: 18 }, { multiplier: 2, wedges: 3 },
      { multiplier: 3, wedges: 1 }, { multiplier: 5, wedges: 1 }, { multiplier: 8, wedges: 1 }])
  })

  it('has these exact edges', () => {
    // 21 x 40/24 = 35 to 1; 10 x 40/24 = 16 2/3 to 1
    expect(edgePct(bet('straight', [7]), RULES)).toBeCloseTo(100 / 37, 10)
    expect(edgePct(bet('split', [7, 8]), RULES)).toBeCloseTo((1 - 2 * (1 + 400 / 24) / 37) * 100, 10)
    for (const b of OTHERS) expect(edgePct(b, RULES), b.type).toBeCloseTo(edgePct(b, PLAIN), 12)
  })

  it('multiplies single numbers and splits only', () => {
    expect(settleBet(bet('straight', [7]), 7, RULES, 8).returnCents).toBe(100 + 21 * 8 * 100)
    expect(settleBet(bet('split', [7, 8]), 7, RULES, 5).returnCents).toBe(100 + 10 * 5 * 100)
    expect(settleBet(bet('straight', [7]), 8, RULES, 8)).toEqual({ won: false, returnCents: 0 })
    for (const b of OTHERS) {
      expect(carriesBonus(b.type, RULES)).toBe(false)
      expect(payoutFor(b.type, RULES)).toBe(PAYOUTS[b.type])
    }
    expect(settleBet(bet('red'), 7, RULES, 8).returnCents).toBe(200)
  })

  it('leaves every other table alone, whatever multiplier is passed', () => {
    expect(settleBet(bet('straight', [7]), 7, PLAIN, 8).returnCents).toBe(3600)
    const game = new RouletteGame(PLAIN, 5)
    for (let i = 0; i < 200; i++) expect(game.playRound([bet('straight', [7])]).wedge).toBeNull()
  })

  it('turns only when a bet that carries it wins', () => {
    expect(settleRound([bet('straight', [7]), bet('red')], 7, RULES, 0)).toMatchObject({ wedge: 0, netCents: 16800 + 100 })
    expect(settleRound([bet('straight', [7]), bet('red')], 9, RULES, 0)).toMatchObject({ wedge: null, netCents: 0 })
  })

  it('draws every wedge equally often', () => {
    const rng = mulberry32(11)
    const counts = new Array<number>(24).fill(0)
    for (let i = 0; i < 240_000; i++) counts[drawWedge(rng)]!++
    const chi = counts.reduce((s, c) => s + (c - 10_000) ** 2 / 10_000, 0)
    expect(chi).toBeLessThan(49.7) // df 23, p = 0.001
  })

  it.each([['straight', [7]], ['split', [7, 8]], ['red', []]] as [BetType, number[]][])('simulation agrees with the exact edge: %s', (type, numbers) => {
    const spins = 1_000_000
    const b = bet(type, numbers)
    // Four standard errors, from the bet's own exact variance
    const back: number[] = []
    for (let p = 0; p <= 36; p++) for (const m of WEDGES) back.push(settleBet(b, p, RULES, m).returnCents / 100)
    const mean = back.reduce((a, x) => a + x, 0) / back.length
    const sd = Math.sqrt(back.reduce((a, x) => a + (x - mean) ** 2, 0) / back.length)
    expect(Math.abs(measureEdge('single', () => b, RULES, spins, 77) - edgePct(b, RULES) / 100)).toBeLessThan(4 * sd / Math.sqrt(spins))
  }, 30_000)

  it('treats a missing or damaged wedge as no multiplier', () => {
    for (const w of [null, undefined, -1, 24, 1.5]) expect(multiplierOf(w)).toBe(1)
  })
})
