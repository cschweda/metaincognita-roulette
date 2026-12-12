import { describe, it, expect } from 'vitest'
import { winningsCents } from './money'

describe('money (integer cents)', () => {
  it('computes X:1 winnings as stake * X', () => {
    expect(winningsCents(500, 35)).toBe(17500) // $5 straight up pays $175
    expect(winningsCents(100, 1)).toBe(100) // even money
  })
})
