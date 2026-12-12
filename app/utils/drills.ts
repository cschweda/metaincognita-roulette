import { PAYOUTS, COLUMNS, DOZENS, coverage, type Bet, type BetType, type Rules } from '../engine/bets'
import { pocketCount, type Variant } from '../engine/wheel'
import { edgePct } from '../engine/ev'
import { mulberry32, type Rng } from '../engine/prng'
import { betLabel } from './betLabel'
import { lineBetHotspots } from './matLineBets'

export const DRILL_KINDS = ['payout', 'edge', 'winnings', 'chance', 'coverage', 'cost'] as const
export type DrillKind = typeof DRILL_KINDS[number]

/** A bet at a table — what a question is about, so its answer can be checked against the engine. */
export interface DrillSubject { bet: Bet, rules: Rules }

export interface DrillQuestion {
  kind: DrillKind
  prompt: string
  choices: string[] // 3–4 options
  correctIndex: number // index into choices
  explanation: string // shown after answering — teach the why
  /** The bet(s) and table(s) asked about. Edge questions list their options in choice order. */
  subjects: DrillSubject[]
}

export const IDENTICAL = 'They\'re identical'

const STAKE_CENTS = 500
const EVEN_MONEY: BetType[] = ['red', 'black', 'odd', 'even', 'low', 'high']
const LINE_BETS: BetType[] = ['split', 'street', 'corner', 'sixline']
const PLAIN: Record<Variant, Rules> = {
  single: { variant: 'single', evenMoney: 'none' },
  double: { variant: 'double', evenMoney: 'none' }
}

const WHEEL_NAME: Record<Variant, string> = {
  single: 'a European (single-zero)',
  double: 'an American (double-zero)'
}

/** "a European (single-zero) wheel", "an American wheel with Surrender", … */
function tableName(rules: Rules): string {
  if (rules.evenMoney === 'la_partage') return 'a European wheel with La Partage'
  if (rules.evenMoney === 'surrender') return 'an American wheel with Surrender'
  return `${WHEEL_NAME[rules.variant]} wheel`
}

// ── seeded helpers ───────────────────────────────────────────────────────────

/** Deterministic integer in [0, n). */
function pick(rng: Rng, n: number): number {
  return Math.floor(rng() * n)
}

function oneOf<T>(rng: Rng, items: readonly T[]): T {
  return items[pick(rng, items.length)]!
}

/** Fisher–Yates shuffle driven by the seeded rng (does not mutate the input). */
function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(rng, i + 1)
    ;[out[i]!, out[j]!] = [out[j]!, out[i]!]
  }
  return out
}

const pct = (n: number): string => `${n.toFixed(2)}%`
const dollars = (n: number): string => `$${Number.isInteger(n) ? n : n.toFixed(2)}`

// ── bets ─────────────────────────────────────────────────────────────────────

/** A real, placeable bet of the given type on this layout — the numbers vary with the seed. */
function betOfType(rng: Rng, type: BetType, variant: Variant): Bet {
  const make = (numbers: Bet['numbers']): Bet => ({ type, numbers, stakeCents: STAKE_CENTS })
  if (EVEN_MONEY.includes(type)) return make([])
  if (type === 'straight') return make([1 + pick(rng, 36)])
  if (type === 'column') return make(oneOf(rng, COLUMNS))
  if (type === 'dozen') return make(oneOf(rng, DOZENS))
  if (type === 'firstFive') return make([0, '00', 1, 2, 3])
  // Splits, streets, corners and six-lines come straight off the mat's own
  // hotspots, so every one asked about can actually be placed (zero bets included).
  return make(oneOf(rng, lineBetHotspots(variant).filter(h => h.type === type)).numbers)
}

/** Any bet on the layout. The First Five only exists on a double-zero table. */
function anyBet(rng: Rng, variant: Variant, opts: { firstFive?: boolean } = {}): Bet {
  const types: BetType[] = ['straight', ...LINE_BETS, 'column', 'dozen', oneOf(rng, EVEN_MONEY)]
  if (variant === 'double' && opts.firstFive !== false) types.push('firstFive')
  return betOfType(rng, oneOf(rng, types), variant)
}

const anyVariant = (rng: Rng): Variant => (rng() < 0.5 ? 'single' : 'double')

const DISTINCT_PAYOUTS = [...new Set(Object.values(PAYOUTS))]

// ── assembling a question ────────────────────────────────────────────────────

function build(
  rng: Rng,
  q: Omit<DrillQuestion, 'choices' | 'correctIndex'>,
  correct: string,
  distractors: readonly string[]
): DrillQuestion {
  const wrong = [...new Set(distractors)].filter(d => d !== correct)
  const choices = shuffle(rng, [correct, ...shuffle(rng, wrong).slice(0, 3)])
  return { ...q, choices, correctIndex: choices.indexOf(correct) }
}

// The First Five is the one bet not priced off 36 pockets: five numbers would
// fairly pay 6.2:1 on that basis, and it pays 6:1.
const FIRST_FIVE: Bet = { type: 'firstFive', numbers: [0, '00', 1, 2, 3], stakeCents: STAKE_CENTS }
const FIRST_FIVE_NOTE = 'The First Five is the exception on the layout: five numbers priced like every other bet '
  + 'would pay 6.2:1 (and 6.6:1 would be truly fair on 38 pockets), but it pays only 6:1 — so on top of the two zeros it carries a worse edge, '
  + `${pct(edgePct(FIRST_FIVE, PLAIN.double))} against ${pct(edgePct({ ...FIRST_FIVE, type: 'red', numbers: [] }, PLAIN.double))}.`

/** Why the payout is a bad price — with the First Five called out as the worse one. */
function priceNote(bet: Bet): string {
  return bet.type === 'firstFive'
    ? FIRST_FIVE_NOTE
    : 'Payouts are the same on every wheel; it is the extra green pockets that make them a bad price.'
}

// ── the six drills ───────────────────────────────────────────────────────────

function payoutQuestion(rng: Rng): DrillQuestion {
  const variant = anyVariant(rng)
  const bet = anyBet(rng, variant)
  const label = betLabel(bet)
  const pays = PAYOUTS[bet.type]
  const covered = coverage(bet).size
  return build(rng, {
    kind: 'payout',
    prompt: `On ${WHEEL_NAME[variant]} wheel, what does this bet pay: ${label}?`,
    explanation: `${label} covers ${covered} of the ${pocketCount(variant)} numbers and pays ${pays}:1 — a $5 chip wins `
      + `$${5 * pays}. ` + priceNote(bet),
    subjects: [{ bet, rules: PLAIN[variant] }]
  }, `${pays}:1`, DISTINCT_PAYOUTS.map(p => `${p}:1`))
}

function winningsQuestion(rng: Rng): DrillQuestion {
  const variant = anyVariant(rng)
  const stake = oneOf(rng, [1, 5, 10, 25, 100])
  const bet = { ...anyBet(rng, variant), stakeCents: stake * 100 }
  const label = betLabel(bet)
  const pays = PAYOUTS[bet.type]
  return build(rng, {
    kind: 'winnings',
    prompt: `You put $${stake} on ${label} and it hits. How much do you win, not counting your $${stake} back?`,
    explanation: `${label} pays ${pays}:1, so $${stake} wins $${stake * pays} — and your $${stake} stake comes back `
      + `with it, $${stake * (pays + 1)} in all.`,
    subjects: [{ bet, rules: PLAIN[variant] }]
  }, dollars(stake * pays), [
    dollars(stake * (pays + 1)), // the "stake included" trap
    ...DISTINCT_PAYOUTS.map(p => dollars(stake * p))
  ])
}

function coverageQuestion(rng: Rng): DrillQuestion {
  const variant = anyVariant(rng)
  const bet = anyBet(rng, variant)
  const label = betLabel(bet)
  const covered = coverage(bet).size
  return build(rng, {
    kind: 'coverage',
    prompt: `How many numbers does this bet cover: ${label}?`,
    explanation: `${label} covers ${covered} number${covered === 1 ? '' : 's'} and pays ${PAYOUTS[bet.type]}:1. `
      + (bet.type === 'firstFive'
        ? FIRST_FIVE_NOTE
        : `The more numbers a bet covers, the less it pays — by exactly enough that every ordinary bet costs the same.`),
    subjects: [{ bet, rules: PLAIN[variant] }]
  }, String(covered), ['1', '2', '3', '4', '5', '6', '12', '18'])
}

function chanceQuestion(rng: Rng): DrillQuestion {
  const variant = anyVariant(rng)
  const bet = anyBet(rng, variant)
  const label = betLabel(bet)
  const covered = coverage(bet).size
  const total = pocketCount(variant)
  const zeros = total - 36
  return build(rng, {
    kind: 'chance',
    prompt: `On ${WHEEL_NAME[variant]} wheel, what is the chance that ${label} wins?`,
    explanation: `${label} covers ${covered} of ${total} pockets: ${covered} in ${total}. `
      + (bet.type === 'firstFive'
        ? FIRST_FIVE_NOTE
        : `It pays ${PAYOUTS[bet.type]}:1 — the fair price if there were only 36 pockets. `
          + `The ${zeros === 1 ? 'zero is' : 'two zeros are'} the house's cut.`),
    subjects: [{ bet, rules: PLAIN[variant] }]
  }, `${covered} in ${total}`, [
    `${covered} in 36`,
    `${covered} in ${total === 37 ? 38 : 37}`,
    `${covered + 1} in ${total}`
  ])
}

function edgeQuestion(rng: Rng): DrillQuestion {
  const form = pick(rng, 5)
  let a: DrillSubject
  let b: DrillSubject
  let texts: [string, string]
  let explanation: string
  const e = (s: DrillSubject): number => edgePct(s.bet, s.rules)

  if (form === 0) {
    // Two different bets at the same plain table → identical.
    const variant = anyVariant(rng)
    const first = anyBet(rng, variant, { firstFive: false })
    let second = anyBet(rng, variant, { firstFive: false })
    while (second.type === first.type) second = anyBet(rng, variant, { firstFive: false })
    a = { bet: first, rules: PLAIN[variant] }
    b = { bet: second, rules: PLAIN[variant] }
    texts = [betLabel(first), betLabel(second)]
    explanation = `Both cost ${pct(e(a))} on ${WHEEL_NAME[variant]} wheel. Every ordinary bet on a wheel has the same `
      + `expected loss; what changes is the swing — few numbers, big rare wins; many numbers, small frequent ones.`
  } else if (form === 1) {
    // The First Five against anything else on a double-zero table → the other bet.
    const other = anyBet(rng, 'double', { firstFive: false })
    a = { bet: betOfType(rng, 'firstFive', 'double'), rules: PLAIN.double }
    b = { bet: other, rules: PLAIN.double }
    texts = [betLabel(a.bet), betLabel(other)]
    explanation = `The First Five (0-00-1-2-3) is the one bet with a worse price: ${pct(e(a))}, against ${pct(e(b))} for `
      + `everything else on an American wheel. It covers five numbers but pays 6:1 as if it covered a little more.`
  } else if (form === 2) {
    // The same bet on a single-zero and a double-zero wheel → single-zero.
    // …one that exists on both layouts (the zero-adjacent bets differ between them).
    let bet = anyBet(rng, 'single')
    while (bet.numbers.includes(0)) bet = anyBet(rng, 'single')
    a = { bet, rules: PLAIN.single }
    b = { bet, rules: PLAIN.double }
    texts = [`${betLabel(bet)} on ${tableName(a.rules)}`, `${betLabel(bet)} on ${tableName(b.rules)}`]
    explanation = `Single-zero is ${pct(e(a))}; double-zero is ${pct(e(b))}. Same bet, same payout — the second green `
      + `pocket nearly doubles what it costs. Always take the single-zero wheel.`
  } else if (form === 3) {
    // An even-money bet with and without the half-back rule → the rule.
    const variant = anyVariant(rng)
    const bet = betOfType(rng, oneOf(rng, EVEN_MONEY), variant)
    const rule: Rules = variant === 'single'
      ? { variant, evenMoney: 'la_partage' }
      : { variant, evenMoney: 'surrender' }
    a = { bet, rules: PLAIN[variant] }
    b = { bet, rules: rule }
    texts = [`${betLabel(bet)} on ${tableName(a.rules)}`, `${betLabel(bet)} on ${tableName(b.rules)}`]
    explanation = `${variant === 'single' ? 'La Partage' : 'Surrender'} gives back half an even-money stake when a zero `
      + `hits, cutting the edge from ${pct(e(a))} to ${pct(e(b))}. The payout is unchanged — the rule softens the green.`
  } else {
    // A bet that is NOT even-money, with and without the half-back rule → identical.
    const variant = anyVariant(rng)
    const bet = betOfType(rng, oneOf(rng, ['straight', ...LINE_BETS, 'column', 'dozen'] as BetType[]), variant)
    const rule: Rules = variant === 'single'
      ? { variant, evenMoney: 'la_partage' }
      : { variant, evenMoney: 'surrender' }
    a = { bet, rules: PLAIN[variant] }
    b = { bet, rules: rule }
    texts = [`${betLabel(bet)} on ${tableName(a.rules)}`, `${betLabel(bet)} on ${tableName(b.rules)}`]
    explanation = `Both are ${pct(e(a))}. ${variant === 'single' ? 'La Partage' : 'Surrender'} only applies to the `
      + `even-money bets (red/black, odd/even, 1–18/19–36); it does nothing for ${betLabel(bet)}.`
  }

  const identical = Math.abs(e(a) - e(b)) <= 0.01
  const correct = identical ? IDENTICAL : (e(a) < e(b) ? texts[0] : texts[1])
  // The two bets keep the order they are listed in `subjects`; "identical" is always offered.
  const flip = rng() < 0.5
  const ordered = flip ? [texts[1], texts[0]] : [texts[0], texts[1]]
  const choices = [...ordered, IDENTICAL]
  return {
    kind: 'edge',
    prompt: 'Which is the better bet — the lower house edge?',
    choices,
    correctIndex: choices.indexOf(correct),
    explanation,
    subjects: flip ? [b, a] : [a, b]
  }
}

/** Every distinct "cost per $100" a player can meet, straight from the engine. */
const COSTS: string[] = [...new Set([
  edgePct(betOfType(mulberry32(0), 'red', 'single'), PLAIN.single),
  edgePct(betOfType(mulberry32(0), 'red', 'single'), { variant: 'single', evenMoney: 'la_partage' }),
  edgePct(betOfType(mulberry32(0), 'red', 'double'), PLAIN.double),
  edgePct(betOfType(mulberry32(0), 'red', 'double'), { variant: 'double', evenMoney: 'surrender' }),
  edgePct(betOfType(mulberry32(0), 'firstFive', 'double'), PLAIN.double)
].map(dollars))]

function costQuestion(rng: Rng): DrillQuestion {
  const variant = anyVariant(rng)
  const halfBack = rng() < 0.4
  const rules: Rules = halfBack
    ? { variant, evenMoney: variant === 'single' ? 'la_partage' : 'surrender' }
    : PLAIN[variant]
  // Half the time ask about an even-money bet, where the table's rule matters.
  const bet = rng() < 0.5 ? betOfType(rng, oneOf(rng, EVEN_MONEY), variant) : anyBet(rng, variant)
  const label = betLabel(bet)
  const edge = edgePct(bet, rules)
  return build(rng, {
    kind: 'cost',
    prompt: `Over an evening you put $100 in total through ${label} on ${tableName(rules)}. `
      + `On average, what does that cost you?`,
    explanation: `The edge on ${label} at this table is ${pct(edge)}, so every $100 wagered costs ${dollars(edge)} on `
      + `average. It is a charge on money wagered, not on the money you sat down with — which is why a long session `
      + `on a small bankroll still grinds it away.`,
    subjects: [{ bet, rules }]
  }, dollars(edge), COSTS)
}

const MAKERS: Record<DrillKind, (rng: Rng) => DrillQuestion> = {
  payout: payoutQuestion,
  edge: edgeQuestion,
  winnings: winningsQuestion,
  chance: chanceQuestion,
  coverage: coverageQuestion,
  cost: costQuestion
}

/**
 * Deterministically generate a teaching drill from a seed. Same seed → same
 * question (every source of randomness flows through mulberry32). The kind
 * cycles with the seed, so a session that counts up rotates through all six.
 */
export function makeDrillQuestion(seed: number): DrillQuestion {
  const kind = DRILL_KINDS[(seed >>> 0) % DRILL_KINDS.length]!
  return MAKERS[kind](mulberry32(seed))
}
