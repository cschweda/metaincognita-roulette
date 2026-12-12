/** A fresh 32-bit seed for a live (non-test) random stream. */
export function cryptoSeed(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0]!
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0
}
