import { describe, it, expect } from 'vitest'
import { rouletteConfig, edgeText, type RulePreset } from '../../roulette.config'
import { PAYOUTS } from '../../app/engine/bets'
import { edgePct } from '../../app/engine/ev'

describe('roulette.config', () => {
  it('exposes the storage keys (versioned)', () => {
    expect(rouletteConfig.storage.sessionKey).toBe('roulette-session-v1')
    expect(rouletteConfig.storage.statsKey).toBe('roulette-training-v1')
  })
  it('exposes rule presets with their house edges', () => {
    const eu = rouletteConfig.presets.find(p => p.id === 'european')
    expect(eu).toBeTruthy()
    expect(eu!.variant).toBe('single')
    expect(eu!.evenMoney).toBe('none')
  })
  it('every preset\'s displayed edge is the engine\'s exact even-money edge', () => {
    for (const p of rouletteConfig.presets) {
      const exact = edgePct({ type: 'red', numbers: [], stakeCents: 100 }, { variant: p.variant, evenMoney: p.evenMoney })
      expect(p.edgePct).toBe(Number(exact.toFixed(2)))
    }
  })
  it('the Second Wheel preset shows its cheapest and dearest bet', () => {
    const p: RulePreset = rouletteConfig.presets.find(p => p.id === 'second-wheel')!
    const rules = { variant: p.variant, evenMoney: p.evenMoney, secondWheel: p.secondWheel }
    const all = [[7], [7, 8], [7, 8, 9], [7, 8, 10, 11], [7, 8, 9, 10, 11, 12]].map((numbers, i) =>
      edgePct({ type: (['straight', 'split', 'street', 'corner', 'sixline'] as const)[i]!, numbers, stakeCents: 100 }, rules))
    expect(Number(Math.min(...all).toFixed(2))).toBe(p.edgePct)
    expect(Number(Math.max(...all).toFixed(2))).toBe(p.edgeMaxPct)
    expect(edgeText(p)).toBe('2.70–4.50%')
    expect(edgeText(rouletteConfig.presets[0])).toBe('2.70%')
  })
  it('every stake tier can be played with the configured chips', () => {
    for (const s of rouletteConfig.stakes) {
      expect(rouletteConfig.chips.some(c => c >= s.minBetCents && c <= s.maxBetCents)).toBe(true)
    }
  })
  it('payout ratios match the engine pay table exactly', () => {
    for (const [type, x] of Object.entries(rouletteConfig.payouts)) {
      expect(x).toBe(PAYOUTS[type as keyof typeof PAYOUTS])
    }
  })
  it('stake tiers are ordered and in integer cents', () => {
    expect(rouletteConfig.stakes.length).toBeGreaterThanOrEqual(3)
    for (const s of rouletteConfig.stakes) {
      expect(Number.isInteger(s.minBetCents)).toBe(true)
      expect(s.maxBetCents).toBeGreaterThan(s.minBetCents)
    }
  })
})
