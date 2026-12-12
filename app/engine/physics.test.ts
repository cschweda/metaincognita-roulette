import { describe, it, expect } from 'vitest'
import { mulberry32, frac } from './prng'
import { simulateSpin, simulateTrajectory, trajectoryAt, DIAMONDS } from './physics'
import { chiSquare, runFrequencies } from './sim'
import { WHEEL_ORDER, pocketCount } from './wheel'

const SPINS = 2000

describe('forward-physics landing (deterministic, seeded — spec §4)', () => {
  it('is deterministic for a given seed', () => {
    const a = simulateTrajectory(mulberry32(99), 'single')
    const b = simulateTrajectory(mulberry32(99), 'single')
    expect(a).toEqual(b)
  })

  it('returns an in-range index and the matching pocket', () => {
    const r = mulberry32(3)
    for (let i = 0; i < 500; i++) {
      const spin = simulateSpin(r, 'double')
      expect(spin.index).toBeGreaterThanOrEqual(0)
      expect(spin.index).toBeLessThan(pocketCount('double'))
      expect(spin.pocket).toBe(WHEEL_ORDER.double[spin.index])
    }
  })

  it('simulateSpin is the same model as simulateTrajectory (same draws, same pocket)', () => {
    const a = mulberry32(11)
    const b = mulberry32(11)
    for (let i = 0; i < 200; i++) {
      expect(simulateSpin(a, 'single').index).toBe(simulateTrajectory(b, 'single').index)
    }
  })

  it('the ball makes well over the regulatory 4 revolutions before it drops', () => {
    const r = mulberry32(21)
    for (let i = 0; i < SPINS; i++) {
      const s = simulateTrajectory(r, 'single')
      expect(s.trackArc).toBeGreaterThan(7)
      expect(s.duration).toBeGreaterThan(7)
      expect(s.duration).toBeLessThan(13)
    }
  })

  it('the pocket follows from the motion: where it lands, then how far it bounces', () => {
    const r = mulberry32(31)
    for (let i = 0; i < SPINS; i++) {
      const s = simulateTrajectory(r, 'double')
      const N = s.pockets
      // Landing pocket = the one under the ball when it reaches the rotor.
      const landAngle = s.ballStart - s.trackArc - s.arc1 - s.arc2
      const rotorAtLanding = s.rotorStart + s.rotorSpeed * s.tLand
      expect(s.landIndex).toBe(Math.floor(frac(landAngle - rotorAtLanding) * N) % N)
      // Final pocket = that one, less a pocket per bounce.
      expect(s.index).toBe((((s.landIndex - s.hops) % N) + N) % N)
    }
  })

  it('strikes a deflector on a believable share of spins, and all of them get hit', () => {
    const r = mulberry32(41)
    const hits = new Array<number>(DIAMONDS).fill(0)
    let struck = 0
    for (let i = 0; i < 20_000; i++) {
      const s = simulateTrajectory(r, 'single')
      if (s.diamond >= 0) {
        struck++
        hits[s.diamond]!++
      }
    }
    expect(struck / 20_000).toBeGreaterThan(0.35)
    expect(struck / 20_000).toBeLessThan(0.6)
    expect(Math.min(...hits)).toBeGreaterThan(0)
  })
})

describe('replay — the animation is the engine\'s own trajectory', () => {
  it('comes to rest in the centre of the pocket the engine landed on', () => {
    const r = mulberry32(51)
    for (let i = 0; i < SPINS; i++) {
      const s = simulateTrajectory(r, i % 2 ? 'double' : 'single')
      for (const t of [s.duration, s.duration + 5]) {
        const f = trajectoryAt(s, t)
        const pos = frac(f.ball - f.rotor) * s.pockets
        expect(Math.floor(pos)).toBe(s.index)
        expect(pos - Math.floor(pos)).toBeCloseTo(0.5, 6)
        expect(f.depth).toBeCloseTo(3, 6)
        expect(f.lift).toBeCloseTo(0, 6)
      }
    }
  })

  it('starts on the rim at the release point', () => {
    const s = simulateTrajectory(mulberry32(61), 'single')
    expect(trajectoryAt(s, 0)).toEqual({ ball: s.ballStart, rotor: s.rotorStart, depth: 0, lift: 0 })
  })

  it('never teleports: the ball and rotor move continuously from release to rest', () => {
    const r = mulberry32(71)
    const dt = 1 / 240
    // Largest step seen in any frame of any spin (one assertion per quantity,
    // not one per frame — this walks ~100,000 frames).
    let ball = 0
    let rotor = 0
    let depth = 0
    for (let i = 0; i < 40; i++) {
      const s = simulateTrajectory(r, i % 2 ? 'double' : 'single')
      let prev = trajectoryAt(s, 0)
      for (let t = dt; t <= s.duration + dt; t += dt) {
        const f = trajectoryAt(s, t)
        ball = Math.max(ball, Math.abs(f.ball - prev.ball))
        rotor = Math.max(rotor, Math.abs(f.rotor - prev.rotor))
        depth = Math.max(depth, Math.abs(f.depth - prev.depth))
        prev = f
      }
    }
    // Fastest legitimate motion is the launch speed (2.5 rev/s) — allow a little over.
    expect(ball).toBeLessThan(3 * dt)
    expect(rotor).toBeLessThan(0.5 * dt)
    expect(depth).toBeLessThan(0.05)
  })

  it('the ball only ever goes down the bowl', () => {
    const s = simulateTrajectory(mulberry32(81), 'double')
    let depth = 0
    for (let t = 0; t <= s.duration; t += 0.01) {
      const d = trajectoryAt(s, t).depth
      expect(d).toBeGreaterThanOrEqual(depth - 1e-9)
      depth = d
    }
  })
})

describe('worn frets — the physical defect behind a biased wheel', () => {
  const N = pocketCount('single')
  const WORN = { biasStrength: 1, biasCenter: 7, biasWidth: 5 } // pockets 7..11
  const counts = runFrequencies('single', 200_000, 5, WORN)
  const share = (i: number): number => counts[i]! / 200_000

  it('the worn arc comes up too often, its leading pocket most of all', () => {
    const arc = [7, 8, 9, 10, 11].reduce((a, i) => a + share(i), 0)
    expect(arc).toBeGreaterThan((5 / N) * 1.25)
    // Bouncing balls travel towards lower indices, so they enter the arc at 11.
    expect(share(11)).toBeGreaterThan((1 / N) * 2)
    expect(counts.indexOf(Math.max(...counts))).toBe(11)
  })

  it('casts a shadow: the pockets just past the arc are starved', () => {
    expect(share(6)).toBeLessThan((1 / N) * 0.6)
  })

  it('a dead pocket holds every ball that lands in it', () => {
    const r = mulberry32(9)
    for (let i = 0; i < 5000; i++) {
      const s = simulateTrajectory(r, 'single', WORN)
      if (s.landIndex >= 7 && s.landIndex < 12) expect(s.hops).toBe(0)
    }
  })

  it('is plainly non-uniform at full wear, and wear grows the bias', () => {
    expect(chiSquare(counts)).toBeGreaterThan(1000)
    const slight = chiSquare(runFrequencies('single', 200_000, 5, { ...WORN, biasStrength: 0.2 }))
    const heavy = chiSquare(runFrequencies('single', 200_000, 5, { ...WORN, biasStrength: 0.6 }))
    expect(heavy).toBeGreaterThan(slight)
    expect(chiSquare(counts)).toBeGreaterThan(heavy)
  })

  it('zero wear is a true wheel wherever the arc is said to be', () => {
    const a = runFrequencies('single', 20_000, 8, {})
    const b = runFrequencies('single', 20_000, 8, { biasStrength: 0, biasCenter: 20, biasWidth: 9 })
    expect(b).toEqual(a)
  })
})
