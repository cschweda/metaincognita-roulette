import type { Pocket } from './wheel'
import { type Rng, mulberry32 } from './prng'
import { type Bet, type Rules, settleBet } from './bets'
import { simulateSpin, type WheelCondition } from './physics'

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
}

/**
 * Settle a set of bets against a known pocket. Pure — the same pocket and bets
 * always give the same result, which is what lets a spin that was decided but
 * not yet shown be settled again after a reload.
 */
export function settleRound(bets: Bet[], pocket: Pocket, rules: Rules): RoundResult {
  const perBet: PerBetResult[] = bets.map((bet) => {
    const s = settleBet(bet, pocket, rules)
    return { bet, won: s.won, returnCents: s.returnCents }
  })
  const totalStakeCents = bets.reduce((a, b) => a + b.stakeCents, 0)
  const totalReturnCents = perBet.reduce((a, p) => a + p.returnCents, 0)
  return { pocket, perBet, totalStakeCents, totalReturnCents, netCents: totalReturnCents - totalStakeCents }
}

// One continuous seeded stream per game session (live: crypto-seeded; tests: fixed).
// Re-seeding per spin (the prototype bug) must never recur.
export class RouletteGame {
  private rng: Rng
  constructor(private rules: Rules, seed: number, private cond: WheelCondition = {}) {
    this.rng = mulberry32(seed)
  }

  playRound(bets: Bet[]): RoundResult {
    const { pocket } = simulateSpin(this.rng, this.rules.variant, this.cond)
    return settleRound(bets, pocket, this.rules)
  }
}
