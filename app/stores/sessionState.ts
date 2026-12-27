import { rouletteConfig } from '../../roulette.config'
import type { Variant, Pocket } from '../engine/wheel'
import { PAYOUTS, type EvenMoneyRule, type Bet, type BetType } from '../engine/bets'
import { isLegalBet } from '../utils/legalBets'
import type { WheelCondition } from '../engine/physics'
import { WEDGES, isWedge } from '../engine/secondWheel'

export const SESSION_VERSION = 1 as const

/** How much of each history is kept — in memory and when reading it back. */
export const HISTORY_LIMIT = 50
export const BANKROLL_HISTORY_LIMIT = 60
export const LOG_LIMIT = 500
const NAME_LIMIT = 32

export type SpinSpeed = 'realistic' | 'quick'

export interface SpinRecord {
  pocket: Pocket
  netCents: number
  /** What the second wheel stopped on, when it turned. */
  multiplier?: number
}
export interface SessionStats {
  spins: number
  wageredCents: number
  netCents: number
  // Durable counters: spinHistory truncates at 50 entries and the log at 500,
  // so anything derived from them drifts on long sessions.
  wins: number
  losses: number
  /** Best single-spin net so far (0 until a spin wins). */
  bestNetCents: number
  /** Worst single-spin net so far (0 until a spin loses). */
  worstNetCents: number
}

export interface SpinLogEntry {
  /** null for non-spin events (rebuy). */
  pocket: Pocket | null
  stakeCents: number
  returnCents: number
  netCents: number
  bankrollCents: number
  /** Absent on legacy entries — treat as 'spin'. */
  event?: 'spin' | 'rebuy'
  /** True when the Lab's biased wheel was applied at the table for this spin. */
  biased?: boolean
  /** What the second wheel stopped on, when it turned. */
  multiplier?: number
}

export interface RouletteSession {
  version: typeof SESSION_VERSION
  presetId: string
  stakeId: string
  variant: Variant
  evenMoney: EvenMoneyRule
  playerName: string
  /** The original buy-in — what a re-buy adds, and the scale of the chip stack. */
  buyInCents: number
  bankrollCents: number
  selectedChipCents: number
  bets: Bet[]
  /**
   * A spin whose pocket the engine has decided but whose result has not been
   * committed yet (the wheel is still animating). Saved the moment it is
   * decided, so reloading mid-spin settles it instead of voiding it.
   */
  pendingPocket: Pocket | null
  /** The second wheel's wedge for that spin, if it is going to turn. Absent from older saves. */
  pendingWedge?: number | null
  spinHistory: SpinRecord[]
  sessionStats: SessionStats
  bankrollHistory: number[]
  wheelCondition: WheelCondition
  sessionLog: SpinLogEntry[]
  spinSpeed: SpinSpeed
  /**
   * How many rows have ever been added to the log. The stored log carries the
   * same counter, which is how a reload tells whether rows saved with the
   * session (see serializeSession) are already in the log or still owed to it.
   */
  logSeq?: number
}

/** Every persisted field except `version` — the single list snapshot and restore share. */
export const SESSION_FIELDS = [
  'presetId', 'stakeId', 'variant', 'evenMoney', 'playerName', 'buyInCents', 'bankrollCents',
  'selectedChipCents', 'bets', 'pendingPocket', 'pendingWedge', 'spinHistory', 'sessionStats', 'bankrollHistory',
  'wheelCondition', 'sessionLog', 'spinSpeed'
] as const satisfies readonly Exclude<keyof RouletteSession, 'version'>[]

/**
 * The session blob. The spin log is left out by default: it is the bulk of a
 * long session and only changes when a spin or re-buy is committed, so it is
 * stored under its own key (see serializeLog) instead of being rewritten on
 * every chip.
 */
export function serializeSession(s: RouletteSession, includeLog = false, pending: SpinLogEntry[] = []): string {
  if (includeLog) return JSON.stringify(s)
  const { sessionLog: _log, ...rest } = s
  // `logTail`: the newest log rows, saved with the session until the log
  // itself has been written — so no moment exists when a settled spin is in
  // storage without its row.
  return JSON.stringify(pending.length > 0 ? { ...rest, logTail: pending } : rest)
}

/** The log with its row counter: `seq` is the number of the last row in `rows`. */
export function serializeLog(log: SpinLogEntry[], seq: number = log.length): string {
  return JSON.stringify({ seq, rows: log })
}

/**
 * A log row exactly as the app writes it. Anything else is dropped: the log is
 * read back from storage and exported to CSV, so a row is rebuilt from known
 * fields rather than trusted as found.
 */
function cleanLogEntry(v: unknown): SpinLogEntry | null {
  if (typeof v !== 'object' || v === null) return null
  const e = v as Record<string, unknown>
  const event = e.event === undefined ? 'spin' : e.event
  if (event !== 'spin' && event !== 'rebuy') return null
  // A spin has a pocket; a re-buy does not.
  if (event === 'spin' ? !isPocketValue(e.pocket) : e.pocket !== null) return null
  if (!isCents(e.stakeCents) || !isCents(e.returnCents) || !isCents(e.bankrollCents)) return null
  if (!isSignedCents(e.netCents)) return null
  // Same field order as the app writes, so an untouched log reads back identical.
  return {
    ...(e.event !== undefined ? { event } : {}),
    pocket: e.pocket as Pocket | null,
    stakeCents: e.stakeCents,
    returnCents: e.returnCents,
    netCents: e.netCents,
    bankrollCents: e.bankrollCents,
    ...(e.biased === true ? { biased: true } : {}),
    ...(isMultiplier(e.multiplier) ? { multiplier: e.multiplier } : {})
  }
}

function cleanLog(rows: unknown[]): SpinLogEntry[] {
  // Cut to size first: an oversized log is not worth walking.
  return rows.slice(-LOG_LIMIT).map(cleanLogEntry).filter((r): r is SpinLogEntry => r !== null)
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

/** Reads the stored log: `{ seq, rows }`, or a bare array from before the counter existed. */
function parseLog(raw: string | null | undefined): { rows: SpinLogEntry[], seq: number } | null {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    if (Array.isArray(data)) {
      const rows = cleanLog(data)
      return { rows, seq: rows.length }
    }
    if (typeof data !== 'object' || data === null) return null
    const d = data as Record<string, unknown>
    if (!Array.isArray(d.rows)) return null
    const rows = cleanLog(d.rows)
    return { rows, seq: isCount(d.seq) ? Math.max(d.seq, rows.length) : rows.length }
  } catch {
    return null
  }
}

/** Only the three known settings, each forced into its range. */
function cleanWheelCondition(v: unknown): WheelCondition {
  if (typeof v !== 'object' || v === null) return {}
  const c = v as Record<string, unknown>
  const out: WheelCondition = {}
  if (isNum(c.biasStrength)) out.biasStrength = Math.min(1, Math.max(0, c.biasStrength))
  if (isNum(c.biasCenter)) out.biasCenter = Math.min(37, Math.max(0, Math.floor(c.biasCenter)))
  if (isNum(c.biasWidth)) out.biasWidth = Math.min(38, Math.max(0, Math.floor(c.biasWidth)))
  return out
}

const isMultiplier = (v: unknown): v is number => typeof v === 'number' && WEDGES.includes(v)

const BET_TYPES: ReadonlySet<string> = new Set(Object.keys(PAYOUTS))

function isPocketValue(v: unknown): v is Pocket {
  return v === '00' || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 36)
}

// Whole cents up to $100 billion. The ceiling leaves room for a 35:1 payout and
// a long session's totals to stay exact (2^53 is about 9e15).
const MAX_CENTS = 1e13
const isCents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_CENTS
const isSignedCents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= MAX_CENTS
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function isValidBet(v: unknown, variant: Variant): v is Bet {
  if (typeof v !== 'object' || v === null) return false
  const b = v as Record<string, unknown>
  return typeof b.type === 'string' && BET_TYPES.has(b.type)
    && Array.isArray(b.numbers) && b.numbers.every(isPocketValue)
    && isLegalBet(b.type as BetType, b.numbers as Pocket[], variant)
    && isCents(b.stakeCents) && b.stakeCents > 0
}

/** Sessions saved before the stake tier was stored: pick the tier the buy-in fits. */
function inferStakeId(buyInCents: number): string {
  const fits = rouletteConfig.stakes.filter(s => buyInCents >= s.defaultBankrollCents * 0.5)
  return (fits[fits.length - 1] ?? rouletteConfig.stakes[0]!).id
}

/**
 * Parse + validate + sanitize. Returns null on corrupt/foreign/wrong-version data.
 * `rawLog` is the separately stored spin log; sessions saved before the split
 * carry the log inside the blob, and that is used when there is no separate one.
 */
export function parseSession(raw: string, rawLog?: string | null): RouletteSession | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const d = data as Record<string, unknown>
  if (d.version !== SESSION_VERSION) return null
  if (typeof d.presetId !== 'string' || typeof d.playerName !== 'string') return null
  if (!isCents(d.bankrollCents)) return null
  if (!Array.isArray(d.bets) || !Array.isArray(d.spinHistory)) return null
  // An unknown variant or rule would crash every page that reads the wheel.
  const variant = d.variant
  if (variant !== 'single' && variant !== 'double') return null
  if (!d.bets.every(b => isValidBet(b, variant))) return null
  if (d.evenMoney !== 'none' && d.evenMoney !== 'la_partage' && d.evenMoney !== 'surrender') return null
  if (!isCents(d.selectedChipCents)) return null
  if (typeof d.sessionStats !== 'object' || d.sessionStats === null) return null
  const rawStats = d.sessionStats as Record<string, unknown>
  if (!isCents(rawStats.spins) || !isCents(rawStats.wageredCents) || !isSignedCents(rawStats.netCents)) return null
  if (!d.spinHistory.every(s => typeof s === 'object' && s !== null
    && isPocketValue((s as SpinRecord).pocket) && isSignedCents((s as SpinRecord).netCents))) return null

  const session = data as RouletteSession
  if (!Array.isArray(session.bankrollHistory) || !session.bankrollHistory.every(isCents)) session.bankrollHistory = []
  session.wheelCondition = cleanWheelCondition(session.wheelCondition)
  // The log comes from its own key; sessions saved before the split carry it
  // inside the blob.
  const stored = parseLog(rawLog)
  const base = stored?.rows ?? (Array.isArray(session.sessionLog) ? cleanLog(session.sessionLog) : [])
  const baseSeq = stored?.seq ?? base.length
  // Rows saved with the session are numbered up to the session's counter. Any
  // of them the log already holds are dropped from the log side, so each row
  // appears once whether or not the log write got through.
  const tail = Array.isArray(d.logTail) ? cleanLog(d.logTail) : []
  const seq = isCount(d.logSeq) ? Math.max(d.logSeq, tail.length) : baseSeq + tail.length
  const overlap = Math.min(base.length, Math.max(0, baseSeq - (seq - tail.length)))
  session.sessionLog = [...base.slice(0, base.length - overlap), ...tail].slice(-LOG_LIMIT)
  session.logSeq = Math.max(seq, baseSeq)
  delete (session as { logTail?: unknown }).logTail
  // Nothing read back may be larger than the app would have written.
  session.playerName = session.playerName.slice(0, NAME_LIMIT)
  session.spinHistory = session.spinHistory.slice(0, HISTORY_LIMIT)
  if (session.spinSpeed !== 'quick') session.spinSpeed = 'realistic'
  if (!isPocketValue(session.pendingPocket)) session.pendingPocket = null
  if (!isWedge(session.pendingWedge)) delete session.pendingWedge
  for (const s of session.spinHistory) {
    if (!isMultiplier(s.multiplier)) delete s.multiplier
  }

  // Back-compat: the buy-in used to be read off the start of bankrollHistory,
  // which is only right until that window truncates.
  if (!isCents(session.buyInCents) || session.buyInCents <= 0) {
    session.buyInCents = session.bankrollHistory[0] || session.bankrollCents
      || rouletteConfig.stakes[0]!.defaultBankrollCents
  }
  // Only now: the fallback above reads the first point of the untrimmed history.
  session.bankrollHistory = session.bankrollHistory.slice(-BANKROLL_HISTORY_LIMIT)
  if (!rouletteConfig.stakes.some(s => s.id === session.stakeId)) {
    session.stakeId = inferStakeId(session.buyInCents)
  }

  // Back-compat: counters added after the first release derive from the spin
  // log (rebuy rows are not spins).
  const stats = session.sessionStats as Partial<SessionStats>
  const spins = session.sessionLog.filter(e => (e.event ?? 'spin') === 'spin' && isNum(e.netCents))
  if (!isNum(stats.wins) || !isNum(stats.losses)) {
    stats.wins = spins.filter(e => e.netCents > 0).length
    stats.losses = spins.filter(e => e.netCents < 0).length
  }
  if (!isNum(stats.bestNetCents) || !isNum(stats.worstNetCents)) {
    stats.bestNetCents = Math.max(0, ...spins.map(e => e.netCents))
    stats.worstNetCents = Math.min(0, ...spins.map(e => e.netCents))
  }
  return session
}
