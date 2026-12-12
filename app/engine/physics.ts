import { type Variant, type Pocket, WHEEL_ORDER, pocketCount } from './wheel'
import { type Rng, frac } from './prng'

// ─────────────────────────────────────────────────────────────────────────────
// Forward model of one spin. Nothing here is solved backward from a result: the
// croupier's launch is drawn, the ball and rotor are run forward in time, and
// the pocket is wherever the ball ends up. The table animation replays this
// same trajectory (see `trajectoryAt`), so what the player watches is what
// decided the round.
//
// Angles are in turns (1 = a full revolution), measured in the lab frame. The
// ball runs in the negative direction and the rotor in the positive one, as on
// a real wheel where they are spun against each other.
//
//  1. Track.   The ball circles the rim, its angular speed decaying
//              exponentially (rolling resistance + drag): ω(t) = ω₀·e^(−t/τ).
//  2. Drop.    When ω falls to ω_c the rim can no longer hold it and it starts
//              down the bowl, still travelling, towards the ring of deflectors.
//  3. Diamond. If its path crosses a deflector it is knocked off course — a
//              short, erratic kick. Otherwise it spirals on down.
//  4. Landing. It meets the spinning rotor; the pocket under it at that moment
//              is where it first lands.
//  5. Bounce.  It rattles over the frets, each pocket either holding it or
//              throwing it on to the next, until one holds.
//
// The two things a model cannot honestly resolve — the kick off a deflector and
// the bounce over the frets — are chaotic in a real wheel too, and are drawn.
// ─────────────────────────────────────────────────────────────────────────────

/** Number of deflectors ("diamonds") around the bowl, evenly spaced. */
export const DIAMONDS = 8
/** Lab angle (turns) of deflector `d`. */
export const diamondAngle = (d: number): number => (d + 0.5) / DIAMONDS

// Ball on the track.
const TAU = 5.5 // s — decay time of the ball's angular speed
const OMEGA_C = 0.55 // rev/s — below this the ball leaves the rim
const OMEGA0_MIN = 1.9 // rev/s — gentlest launch (still > 7 revolutions on the rim)
const OMEGA0_MAX = 2.5 // rev/s — firmest launch
// Rotor.
const ROTOR_MIN = 0.28 // rev/s
const ROTOR_MAX = 0.4 // rev/s
// Descent from the rim to the deflector ring.
const T1_MIN = 0.35 // s
const T1_MAX = 0.5 // s
const OMEGA_RING = 0.8 * OMEGA_C // rev/s — ball speed on reaching the ring
// Deflector ring to the rotor.
const DIAMOND_HALF_WIDTH = 0.03 // turns — a path within this of a deflector strikes it
const T2_MIN = 0.6 // s — undisturbed spiral
const T2_MAX = 0.9 // s
const OMEGA_LAND = 0.45 * OMEGA_C // rev/s — ball speed on meeting the rotor, undisturbed
const KICK_T_MIN = 0.3 // s — after a deflector strike
const KICK_T_MAX = 0.8 // s
const KICK_ARC_MIN = -0.04 // turns — a strike can throw the ball slightly backward…
const KICK_ARC_MAX = 0.1 // …or let it carry on a little
// Bounce over the frets.
const HOLD = 0.35 // chance a sound pocket holds the ball each time it lands in one
const MAX_HOPS = 8 // the ball has no energy left after this many
const HOP_T = 0.22 // s per hop
const SETTLE_T = 0.45 // s to come to rest in the final pocket

/**
 * A wheel's mechanical condition. `{}` is a true wheel.
 *
 * The defect modelled is the classic one that made real wheels beatable: a run
 * of worn, deadened frets. A sound pocket throws a lively ball on to the next
 * about two times in three; a dead one swallows it. Balls landing in the worn
 * arc stay there, and balls bouncing along the rotor are caught as they enter
 * it — so the arc, and above all its leading pocket, comes up too often, and
 * the pockets just past it too rarely.
 */
export interface WheelCondition {
  /** Fret wear in the arc, 0..1: 0 = sound, 1 = a pocket that holds every ball. */
  biasStrength?: number
  /** First pocket index (rotor frame) of the worn arc. */
  biasCenter?: number
  /** Number of pockets in the worn arc. */
  biasWidth?: number
}

export interface Spin { index: number, pocket: Pocket }

/** Everything about one spin: the outcome and the motion that produced it. */
export interface SpinTrajectory extends Spin {
  pockets: number
  // Launch.
  ballStart: number // turns — where the ball is released
  omega0: number // rev/s — launch speed
  rotorStart: number // turns — rotor angle at release
  rotorSpeed: number // rev/s
  // Track.
  tDrop: number // s — the ball leaves the rim
  trackArc: number // turns travelled on the rim
  // Descent.
  t1: number // s, rim → deflector ring
  arc1: number // turns travelled over t1
  /** Deflector struck, or -1 if the ball passed between them. */
  diamond: number
  t2: number // s, ring → rotor
  arc2: number // turns travelled over t2 (may be negative after a strike)
  // Landing and bounce.
  tLand: number // s — the ball meets the rotor
  landPos: number // pocket units in the rotor frame, fractional: where it lands
  landIndex: number // pocket it first lands in
  hops: number // pockets it bounces on before one holds it
  /** Total time from release to rest, seconds. */
  duration: number
}

/** Chance that pocket `index` holds a ball that lands in it. */
function holdChance(index: number, pockets: number, cond: WheelCondition): number {
  const wear = cond.biasStrength ?? 0
  if (wear <= 0) return HOLD
  const start = cond.biasCenter ?? 7
  const width = cond.biasWidth ?? 5
  const offset = (((index - start) % pockets) + pockets) % pockets
  return offset < width ? HOLD + (1 - HOLD) * Math.min(1, wear) : HOLD
}

/** Signed distance (turns, −0.5..0.5) from angle `a` to the nearest deflector, and which one. */
function nearestDiamond(a: number): { d: number, dist: number } {
  const x = frac(a) * DIAMONDS - 0.5
  const d = ((Math.round(x) % DIAMONDS) + DIAMONDS) % DIAMONDS
  return { d, dist: (x - Math.round(x)) / DIAMONDS }
}

export function simulateTrajectory(rng: Rng, variant: Variant, cond: WheelCondition = {}): SpinTrajectory {
  const pockets = pocketCount(variant)

  // The croupier's launch — the only free choices in the spin.
  const ballStart = rng()
  const omega0 = OMEGA0_MIN + rng() * (OMEGA0_MAX - OMEGA0_MIN)
  const rotorStart = rng()
  const rotorSpeed = ROTOR_MIN + rng() * (ROTOR_MAX - ROTOR_MIN)

  // 1–2. Track: ω(t) = ω₀·e^(−t/τ) reaches ω_c at tDrop, having covered trackArc.
  const tDrop = TAU * Math.log(omega0 / OMEGA_C)
  const trackArc = TAU * (omega0 - OMEGA_C)

  // Rim → deflector ring, slowing steadily.
  const t1 = T1_MIN + rng() * (T1_MAX - T1_MIN)
  const arc1 = ((OMEGA_C + OMEGA_RING) / 2) * t1

  // 3. Does the path cross a deflector?
  const ringAngle = ballStart - trackArc - arc1
  const near = nearestDiamond(ringAngle)
  const struck = Math.abs(near.dist) < DIAMOND_HALF_WIDTH
  let t2: number
  let arc2: number
  if (struck) {
    t2 = KICK_T_MIN + rng() * (KICK_T_MAX - KICK_T_MIN)
    arc2 = KICK_ARC_MIN + rng() * (KICK_ARC_MAX - KICK_ARC_MIN)
  } else {
    t2 = T2_MIN + rng() * (T2_MAX - T2_MIN)
    arc2 = ((OMEGA_RING + OMEGA_LAND) / 2) * t2
  }

  // 4. Landing: the pocket under the ball when it reaches the rotor.
  const tLand = tDrop + t1 + t2
  const landAngle = ringAngle - arc2
  const landPos = frac(landAngle - (rotorStart + rotorSpeed * tLand)) * pockets
  const landIndex = Math.floor(landPos) % pockets

  // 5. Bounce. Relative to the rotor the ball is moving backward, so each hop
  // takes it to the next lower pocket.
  let index = landIndex
  let hops = 0
  while (hops < MAX_HOPS && rng() >= holdChance(index, pockets, cond)) {
    index = (index - 1 + pockets) % pockets
    hops++
  }

  return {
    index,
    pocket: WHEEL_ORDER[variant][index] as Pocket,
    pockets,
    ballStart,
    omega0,
    rotorStart,
    rotorSpeed,
    tDrop,
    trackArc,
    t1,
    arc1,
    diamond: struck ? near.d : -1,
    t2,
    arc2,
    tLand,
    landPos,
    landIndex,
    hops,
    duration: tLand + hops * HOP_T + SETTLE_T
  }
}

/** The outcome of one spin. Same model, same draws, as `simulateTrajectory`. */
export function simulateSpin(rng: Rng, variant: Variant, cond: WheelCondition = {}): Spin {
  const { index, pocket } = simulateTrajectory(rng, variant, cond)
  return { index, pocket }
}

// ── Replay ───────────────────────────────────────────────────────────────────

/** Where everything is at one instant of a spin. */
export interface SpinFrame {
  /** Ball angle, turns, lab frame. */
  ball: number
  /** Rotor angle, turns: pocket `i` spans `rotor + i/N … rotor + (i+1)/N`. */
  rotor: number
  /**
   * How far down the bowl the ball is: 0 on the rim, 1 at the deflector ring,
   * 2 at the mouth of the pockets, 3 at rest in a pocket. Continuous.
   */
  depth: number
  /** Height of the ball above the surface, 0..1 (deflector kicks and fret hops). */
  lift: number
}

const smooth = (x: number): number => x * x * (3 - 2 * x)
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
/** Distance covered after time `t` of a move lasting `T` whose speed runs linearly from `a` to `b`. */
const ramp = (a: number, b: number, t: number, T: number): number => a * t + ((b - a) * t * t) / (2 * T)

/**
 * The state of a spin at time `t` seconds after release. Pure: the renderer
 * calls this every frame, and at `t >= duration` it is the resting position,
 * with the ball in the centre of `trajectory.index`.
 */
export function trajectoryAt(s: SpinTrajectory, t: number): SpinFrame {
  const rotor = s.rotorStart + s.rotorSpeed * Math.min(Math.max(t, 0), s.duration)

  if (t <= 0) return { ball: s.ballStart, rotor, depth: 0, lift: 0 }

  if (t < s.tDrop) {
    return { ball: s.ballStart - s.omega0 * TAU * (1 - Math.exp(-t / TAU)), rotor, depth: 0, lift: 0 }
  }

  const afterTrack = s.ballStart - s.trackArc
  if (t < s.tDrop + s.t1) {
    const u = t - s.tDrop
    return { ball: afterTrack - ramp(OMEGA_C, OMEGA_RING, u, s.t1), rotor, depth: smooth(u / s.t1), lift: 0 }
  }

  const atRing = afterTrack - s.arc1
  if (t < s.tLand) {
    const u = t - s.tDrop - s.t1
    const x = u / s.t2
    if (s.diamond >= 0) {
      // Knocked off the deflector: a quick, decaying carry and a hop in the air.
      const carry = 1 - (1 - x) * (1 - x)
      return { ball: atRing - s.arc2 * carry, rotor, depth: 1 + smooth(x), lift: Math.sin(Math.PI * x) }
    }
    return { ball: atRing - ramp(OMEGA_RING, OMEGA_LAND, u, s.t2), rotor, depth: 1 + smooth(x), lift: 0 }
  }

  // On the rotor: the ball is carried round with it, so work in pocket units.
  const u = t - s.tLand
  const hop = Math.floor(u / HOP_T)
  const centre = (i: number): number => s.landIndex - i + 0.5
  let pos: number
  let depth = 2
  let lift = 0
  if (hop < s.hops) {
    const x = (u - hop * HOP_T) / HOP_T
    const from = hop === 0 ? s.landPos : centre(hop)
    pos = from + (centre(hop + 1) - from) * x
    lift = 0.55 * Math.sin(Math.PI * x)
  } else {
    const x = clamp01((u - s.hops * HOP_T) / SETTLE_T)
    const from = s.hops === 0 ? s.landPos : centre(s.hops)
    pos = from + (centre(s.hops) - from) * smooth(x)
    depth = 2 + smooth(x)
  }
  // Whole turns that keep the ball's angle continuous across the landing.
  const landAngle = atRing - s.arc2
  const turns = Math.round(landAngle - (s.rotorStart + s.rotorSpeed * s.tLand) - s.landPos / s.pockets)
  return { ball: rotor + pos / s.pockets + turns, rotor, depth, lift }
}
