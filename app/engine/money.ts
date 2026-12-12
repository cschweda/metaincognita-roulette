// All wagers, payouts and bankrolls are integer cents — no floats (spec §6).

// Roulette payouts are all whole "X to 1", so winnings are exact integers.
export function winningsCents(stakeCents: number, payX: number): number {
  return stakeCents * payX
}
