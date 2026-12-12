import { describe, it, expect } from 'vitest'
import { makeDrillQuestion, DRILL_KINDS, IDENTICAL, type DrillQuestion, type DrillKind } from '../../app/utils/drills'
import { PAYOUTS, coverage } from '../../app/engine/bets'
import { edgePct } from '../../app/engine/ev'
import { pocketCount } from '../../app/engine/wheel'
import { lineBetHotspots } from '../../app/utils/matLineBets'
import { betLabel } from '../../app/utils/betLabel'

const SEEDS = Array.from({ length: 1200 }, (_, i) => i + 1)
const ALL = SEEDS.map(makeDrillQuestion)
const ofKind = (kind: DrillKind): DrillQuestion[] => ALL.filter(q => q.kind === kind)
const answer = (q: DrillQuestion): string => q.choices[q.correctIndex]!

describe('makeDrillQuestion — determinism', () => {
  it('same seed produces a deeply-equal question (no hidden global state)', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      expect(makeDrillQuestion(seed)).toEqual(makeDrillQuestion(seed))
    }
  })
})

describe('makeDrillQuestion — structure', () => {
  it('every question has a valid shape and distinct choices', () => {
    for (const q of ALL) {
      expect(DRILL_KINDS).toContain(q.kind)
      expect(q.prompt.length).toBeGreaterThan(0)
      expect(q.explanation.length).toBeGreaterThan(0)
      expect(q.choices.length).toBeGreaterThanOrEqual(3)
      expect(q.choices.length).toBeLessThanOrEqual(4)
      expect(q.correctIndex).toBeGreaterThanOrEqual(0)
      expect(q.correctIndex).toBeLessThan(q.choices.length)
      expect(new Set(q.choices).size).toBe(q.choices.length)
      expect(q.subjects.length).toBeGreaterThan(0)
    }
  })

  it('rotates through all six kinds as the seed counts up', () => {
    const kinds = [600, 601, 602, 603, 604, 605].map(s => makeDrillQuestion(s).kind)
    expect(new Set(kinds).size).toBe(6)
    expect(makeDrillQuestion(606).kind).toBe(kinds[0])
  })

  it('has real variety — hundreds of distinct questions, not a dozen', () => {
    expect(new Set(ALL.map(q => q.prompt + '|' + answer(q))).size).toBeGreaterThan(400)
    for (const kind of DRILL_KINDS) {
      expect(new Set(ofKind(kind).map(q => q.prompt + '|' + q.choices.join())).size, kind).toBeGreaterThan(25)
    }
  })

  it('only asks about bets that exist on the layout in question', () => {
    for (const q of ALL) {
      for (const { bet, rules } of q.subjects) {
        if (bet.type === 'firstFive' || bet.numbers.includes('00')) expect(rules.variant).toBe('double')
        if (['split', 'street', 'corner', 'sixline'].includes(bet.type)) {
          const onMat = lineBetHotspots(rules.variant).some(h => h.type === bet.type && h.numbers.join() === bet.numbers.join())
          expect(onMat, `${betLabel(bet)} on ${rules.variant}`).toBe(true)
        }
      }
    }
  })
})

// Each kind's answer is recomputed here from the engine, independently of the generator.
describe('makeDrillQuestion — answers agree with the engine', () => {
  it('payout: the true pay table entry', () => {
    for (const q of ofKind('payout')) {
      expect(answer(q)).toBe(`${PAYOUTS[q.subjects[0]!.bet.type]}:1`)
      for (const c of q.choices) expect(c).toMatch(/^\d+:1$/)
    }
  })

  it('winnings: stake × payout, stake not included', () => {
    for (const q of ofKind('winnings')) {
      const { bet } = q.subjects[0]!
      expect(answer(q)).toBe(`$${(bet.stakeCents / 100) * PAYOUTS[bet.type]}`)
    }
  })

  it('coverage: the number of pockets the bet covers', () => {
    for (const q of ofKind('coverage')) {
      expect(answer(q)).toBe(String(coverage(q.subjects[0]!.bet).size))
    }
  })

  it('chance: covered pockets out of the pockets on that wheel', () => {
    for (const q of ofKind('chance')) {
      const { bet, rules } = q.subjects[0]!
      expect(answer(q)).toBe(`${coverage(bet).size} in ${pocketCount(rules.variant)}`)
    }
  })

  it('cost: the exact edge per $100 wagered at that table', () => {
    for (const q of ofKind('cost')) {
      const { bet, rules } = q.subjects[0]!
      expect(answer(q)).toBe(`$${edgePct(bet, rules).toFixed(2)}`)
    }
  })

  it('edge: the cheaper option, or "identical" when the edges match', () => {
    const outcomes = new Set<string>()
    for (const q of ofKind('edge')) {
      expect(q.choices.length).toBe(3)
      expect(q.choices[2]).toBe(IDENTICAL)
      const [a, b] = q.subjects.map(s => edgePct(s.bet, s.rules)) as [number, number]
      if (Math.abs(a - b) <= 0.01) {
        expect(answer(q)).toBe(IDENTICAL)
        outcomes.add('identical')
      } else {
        expect(q.correctIndex).toBe(a < b ? 0 : 1)
        outcomes.add('different')
      }
    }
    // Both lessons appear: "same edge everywhere" and "this one really is cheaper".
    expect(outcomes).toEqual(new Set(['identical', 'different']))
  })

  it('edge: the half-back rules help even-money bets and nothing else', () => {
    const withRule = ofKind('edge').filter(q => q.subjects.some(s => s.rules.evenMoney !== 'none'))
    const evenMoney = withRule.filter(q => q.subjects[0]!.bet.numbers.length === 0)
    const others = withRule.filter(q => q.subjects[0]!.bet.numbers.length > 0)
    expect(evenMoney.length).toBeGreaterThan(0)
    expect(others.length).toBeGreaterThan(0)
    for (const q of evenMoney) expect(answer(q)).not.toBe(IDENTICAL)
    for (const q of others) expect(answer(q)).toBe(IDENTICAL)
  })
})
