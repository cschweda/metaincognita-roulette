import type { Pocket } from './wheel'
import { type Rng, type Seed128, rngFrom } from './prng'
import { type Bet, type Rules, settleBet } from './bets'
import { carriesBonus, drawWedge, multiplierOf } from './secondWheel'
import { simulateTrajectory, type SpinTrajectory, type WheelCondition } from './physics'

export interface PerBetResult {
  bet: Bet
  won: boolean
  returnCents: number
}

export interface RoundResult {
  pocket: Pocket
  perBet: PerBetResult[]
  totalStakeCents: number
  totalReturnCents: number
  netCents: number
  /**
   * The wedge the second wheel stops on. Null when it does not turn: at any
   * other table, and when no bet that carries it has won.
   */
  wedge: number | null
  /**
   * The motion that produced the pocket, for the table to replay. Absent when a
   * round is settled from a saved pocket alone (after a reload mid-spin).
   */
  spin?: SpinTrajectory
}

/**
 * Settle a set of bets against a known pocket. Pure — the same pocket and bets
 * always give the same result, which is what lets a spin that was decided but
 * not yet shown be settled again after a reload.
 */
export function settleRound(bets: Bet[], pocket: Pocket, rules: Rules, drawnWedge: number | null = null): RoundResult {
  const multiplier = multiplierOf(drawnWedge)
  const perBet: PerBetResult[] = bets.map((bet) => {
    const s = settleBet(bet, pocket, rules, multiplier)
    return { bet, won: s.won, returnCents: s.returnCents }
  })
  const totalStakeCents = bets.reduce((a, b) => a + b.stakeCents, 0)
  const totalReturnCents = perBet.reduce((a, p) => a + p.returnCents, 0)
  const turns = perBet.some(p => p.won && carriesBonus(p.bet.type, rules))
  return {
    pocket, perBet, totalStakeCents, totalReturnCents,
    netCents: totalReturnCents - totalStakeCents,
    wedge: turns ? drawnWedge : null
  }
}

// One continuous seeded stream per game session (live: 128 bits from crypto; tests: a fixed number).
// Re-seeding per spin (the prototype bug) must never recur.
export class RouletteGame {
  private rng: Rng
  constructor(private rules: Rules, seed: number | Seed128, private cond: WheelCondition = {}) {
    this.rng = rngFrom(seed)
  }

  playRound(bets: Bet[]): RoundResult {
    const spin = simulateTrajectory(this.rng, this.rules.variant, this.cond)
    // Drawn with the ball, before either wheel is shown moving.
    const wedge = this.rules.secondWheel ? drawWedge(this.rng) : null
    return { ...settleRound(bets, spin.pocket, this.rules, wedge), spin }
  }
}
