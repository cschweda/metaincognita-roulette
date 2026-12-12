import { describe, it, expect } from 'vitest'
import { rouletteConfig } from '../../roulette.config'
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
