import type { Seed128 } from '../engine/prng'

const hasCrypto = (): boolean => typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'

/** A fresh 32-bit seed — for simulations and drills, where the stream is not a secret. */
export function cryptoSeed(): number {
  if (hasCrypto()) return crypto.getRandomValues(new Uint32Array(1))[0]!
  return Math.floor(Math.random() * 0x100000000) >>> 0
}

/**
 * A fresh 128-bit seed for a live table: too large to recover from observed
 * spins. There is deliberately no Math.random fallback — a guessable seed
 * would quietly undo the point of it.
 */
export function cryptoSeed128(): Seed128 {
  if (!hasCrypto()) throw new Error('A secure random source (crypto.getRandomValues) is required to seat a table.')
  const [a, b, c, d] = crypto.getRandomValues(new Uint32Array(4))
  return [a!, b!, c!, d!]
}
