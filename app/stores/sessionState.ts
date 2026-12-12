import { rouletteConfig } from '../../roulette.config'
import type { Variant, Pocket } from '../engine/wheel'
import { PAYOUTS, type EvenMoneyRule, type Bet } from '../engine/bets'
import type { WheelCondition } from '../engine/physics'

export const SESSION_VERSION = 1 as const

export type SpinSpeed = 'realistic' | 'quick'

export interface SpinRecord { pocket: Pocket, netCents: number }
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
  spinHistory: SpinRecord[]
  sessionStats: SessionStats
  bankrollHistory: number[]
  wheelCondition: WheelCondition
  sessionLog: SpinLogEntry[]
  spinSpeed: SpinSpeed
}

/** Every persisted field except `version` — the single list snapshot and restore share. */
export const SESSION_FIELDS = [
  'presetId', 'stakeId', 'variant', 'evenMoney', 'playerName', 'buyInCents', 'bankrollCents',
  'selectedChipCents', 'bets', 'pendingPocket', 'spinHistory', 'sessionStats', 'bankrollHistory',
  'wheelCondition', 'sessionLog', 'spinSpeed'
] as const satisfies readonly Exclude<keyof RouletteSession, 'version'>[]

/**
 * The session blob. The spin log is left out by default: it is the bulk of a
 * long session and only changes when a spin or re-buy is committed, so it is
 * stored under its own key (see serializeLog) instead of being rewritten on
 * every chip.
 */
export function serializeSession(s: RouletteSession, includeLog = false): string {
  if (includeLog) return JSON.stringify(s)
  const { sessionLog: _log, ...rest } = s
  return JSON.stringify(rest)
}

export function serializeLog(log: SpinLogEntry[]): string {
  return JSON.stringify(log)
}

function isLogEntry(v: unknown): v is SpinLogEntry {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return (e.pocket === null || isPocketValue(e.pocket))
    && isNum(e.stakeCents) && isNum(e.returnCents) && isNum(e.netCents) && isNum(e.bankrollCents)
}

function parseLog(raw: string | null | undefined): SpinLogEntry[] | null {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? data.filter(isLogEntry) : null
  } catch {
    return null
  }
}

const BET_TYPES: ReadonlySet<string> = new Set(Object.keys(PAYOUTS))

function isPocketValue(v: unknown): v is Pocket {
  return v === '00' || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 36)
}

const isCents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function isValidBet(v: unknown): v is Bet {
  if (typeof v !== 'object' || v === null) return false
  const b = v as Record<string, unknown>
  return typeof b.type === 'string' && BET_TYPES.has(b.type)
    && Array.isArray(b.numbers) && b.numbers.every(isPocketValue)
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
  if (!d.bets.every(isValidBet)) return null
  // An unknown variant or rule would crash every page that reads the wheel.
  if (d.variant !== 'single' && d.variant !== 'double') return null
  if (d.evenMoney !== 'none' && d.evenMoney !== 'la_partage' && d.evenMoney !== 'surrender') return null
  if (!isCents(d.selectedChipCents)) return null
  if (typeof d.sessionStats !== 'object' || d.sessionStats === null) return null
  const rawStats = d.sessionStats as Record<string, unknown>
  if (!isCents(rawStats.spins) || !isCents(rawStats.wageredCents) || !isNum(rawStats.netCents)) return null
  if (!d.spinHistory.every(s => typeof s === 'object' && s !== null
    && isPocketValue((s as SpinRecord).pocket) && isNum((s as SpinRecord).netCents))) return null

  const session = data as RouletteSession
  if (!Array.isArray(session.bankrollHistory) || !session.bankrollHistory.every(isNum)) session.bankrollHistory = []
  if (typeof session.wheelCondition !== 'object' || session.wheelCondition === null) session.wheelCondition = {}
  session.sessionLog = parseLog(rawLog) ?? (Array.isArray(session.sessionLog) ? session.sessionLog.filter(isLogEntry) : [])
  if (session.spinSpeed !== 'quick') session.spinSpeed = 'realistic'
  if (!isPocketValue(session.pendingPocket)) session.pendingPocket = null

  // Back-compat: the buy-in used to be read off the start of bankrollHistory,
  // which is only right until that window truncates.
  if (!isCents(session.buyInCents) || session.buyInCents <= 0) {
    session.buyInCents = session.bankrollHistory[0] || session.bankrollCents
      || rouletteConfig.stakes[0]!.defaultBankrollCents
  }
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
