export type Rng = () => number

// mulberry32 — fast, well-distributed seeded PRNG with 32 bits of state. Used with
// fixed seeds in tests and simulations (family "seeded randomness" rule, spec §6);
// live play uses sfc32 below.
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A 128-bit seed: four 32-bit words. */
export type Seed128 = readonly [number, number, number, number]

// sfc32 — Chris Doty-Humphrey's "small fast counting" generator, 128 bits of
// state. Used for live play: a 32-bit seed can be recovered by trying all four
// billion against a few observed spins; 128 bits cannot.
export function sfc32(seed: Seed128): Rng {
  let a = seed[0] | 0
  let b = seed[1] | 0
  let c = seed[2] | 0
  let d = seed[3] | 0
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  // Mix the seed words through the state before the first value is used.
  for (let i = 0; i < 16; i++) next()
  return next
}

/** A stream from either kind of seed: a number (tests, simulations) or 128 bits (live play). */
export function rngFrom(seed: number | Seed128): Rng {
  return typeof seed === 'number' ? mulberry32(seed) : sfc32(seed)
}

export const frac = (x: number): number => x - Math.floor(x)
