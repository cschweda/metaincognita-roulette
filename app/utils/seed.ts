import type { Seed128 } from '../engine/prng'

function randomWords(n: number): number[] {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return [...crypto.getRandomValues(new Uint32Array(n))]
  }
  return Array.from({ length: n }, () => Math.floor(Math.random() * 0x100000000) >>> 0)
}

/** A fresh 32-bit seed — for simulations and drills, where the stream is not a secret. */
export function cryptoSeed(): number {
  return randomWords(1)[0]!
}

/** A fresh 128-bit seed for a live table: too large to recover from observed spins. */
export function cryptoSeed128(): Seed128 {
  const [a, b, c, d] = randomWords(4)
  return [a!, b!, c!, d!]
}
