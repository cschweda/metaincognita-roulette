import { describe, it, expect } from 'vitest'
import { mulberry32, sfc32, rngFrom, frac } from './prng'

describe('mulberry32 seeded PRNG', () => {
  it('is deterministic: same seed reproduces the same sequence', () => {
    const a = mulberry32(12345), b = mulberry32(12345)
    const seqA = [a(), a(), a(), a()]
    const seqB = [b(), b(), b(), b()]
    expect(seqA).toEqual(seqB)
  })
  it('produces values in [0, 1)', () => {
    const r = mulberry32(7)
    for (let i = 0; i < 1000; i++) {
      const x = r()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
  it('different seeds produce different sequences', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)())
  })
  it('frac returns the fractional part for negatives too', () => {
    expect(frac(3.25)).toBeCloseTo(0.25)
    expect(frac(-0.25)).toBeCloseTo(0.75)
  })
})

describe('sfc32 — the 128-bit stream used for live play', () => {
  it('is deterministic and stays in [0, 1)', () => {
    const a = sfc32([1, 2, 3, 4]), b = sfc32([1, 2, 3, 4])
    for (let i = 0; i < 1000; i++) {
      const x = a()
      expect(x).toBe(b())
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
  it('every seed word matters', () => {
    const base = sfc32([1, 2, 3, 4])()
    expect(sfc32([9, 2, 3, 4])()).not.toBe(base)
    expect(sfc32([1, 9, 3, 4])()).not.toBe(base)
    expect(sfc32([1, 2, 9, 4])()).not.toBe(base)
    expect(sfc32([1, 2, 3, 9])()).not.toBe(base)
  })
  it('is flat: a million draws fill 100 bins evenly', () => {
    const r = sfc32([0xdead, 0xbeef, 0xcafe, 0xf00d])
    const bins = new Array<number>(100).fill(0)
    for (let i = 0; i < 1_000_000; i++) bins[Math.floor(r() * 100)]!++
    const chi = bins.reduce((s, o) => s + ((o - 10_000) ** 2) / 10_000, 0)
    expect(chi).toBeLessThan(149) // 99.9% critical value, df = 99
  })
  it('rngFrom picks the generator from the kind of seed', () => {
    expect(rngFrom(42)()).toBe(mulberry32(42)())
    expect(rngFrom([1, 2, 3, 4])()).toBe(sfc32([1, 2, 3, 4])())
  })
})
