import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import { rouletteConfig, type RulePreset, type StakeTier } from '../../roulette.config'
import type { Variant, Pocket } from '../engine/wheel'
import { betKey, type BetType, type EvenMoneyRule, type Bet, type Rules } from '../engine/bets'
import { RouletteGame, settleRound, type RoundResult } from '../engine/round'
import type { WheelCondition } from '../engine/physics'
import { multiplierOf } from '../engine/secondWheel'
import { cryptoSeed128 } from '../utils/seed'
import { isLegalBet } from '../utils/legalBets'
import { formatCents } from '../utils/format'
import {
  SESSION_VERSION, SESSION_FIELDS, HISTORY_LIMIT, BANKROLL_HISTORY_LIMIT, LOG_LIMIT, serializeSession, serializeLog, parseSession,
  type RouletteSession, type SpinRecord, type SessionStats, type SpinLogEntry, type SpinSpeed
} from './sessionState'

export type Phase = 'setup' | 'betting' | 'spinning'

export interface BetDescriptor { type: BetType, numbers: Pocket[] }

const CHIPS = rouletteConfig.chips as readonly number[]

const emptyStats = (): SessionStats => ({
  spins: 0, wageredCents: 0, netCents: 0, wins: 0, losses: 0, bestNetCents: 0, worstNetCents: 0
})

let flashSeq = 0

type FlashTone = 'error' | 'info' | 'win' | 'loss' | 'neutral'

interface InitArgs {
  presetId: string
  /** Stake tier — sets the table minimum and maximum. Defaults to the lowest tier. */
  stakeId?: string
  playerName: string
  bankrollCents: number
  selectedChipCents: number
}

export const useRouletteStore = defineStore('roulette', {
  state: () => ({
    phase: 'setup' as Phase,
    presetId: rouletteConfig.defaultPresetId as string,
    stakeId: rouletteConfig.stakes[0]!.id as string,
    variant: 'single' as Variant,
    evenMoney: 'none' as EvenMoneyRule,
    playerName: '',
    buyInCents: 0,
    bankrollCents: 0,
    selectedChipCents: rouletteConfig.chips[0] as number,
    bets: [] as Bet[],
    pendingPocket: null as Pocket | null,
    pendingWedge: null as number | null,
    spinHistory: [] as SpinRecord[],
    sessionStats: emptyStats(),
    bankrollHistory: [] as number[],
    sessionLog: [] as SpinLogEntry[],
    lastRoundBets: [] as Bet[],
    storageWarning: false,
    /** The spin log has changed since it was last written to storage. */
    logDirty: true,
    /** Log rows not yet in the stored log: they are saved with the session until they are. */
    unsavedLogRows: 0,
    /** Rows ever added to the log — the counter that makes recovery exact. */
    logSeq: 0,
    /** Whether the session itself is in storage — what "resume" depends on. */
    sessionSaved: false,
    flash: null as { id: number, text: string, tone: FlashTone } | null,
    game: null as RouletteGame | null,
    revealPocket: null as Pocket | null,
    lastRoundResult: null as RoundResult | null,
    wheelCondition: {} as WheelCondition,
    spinSpeed: 'realistic' as SpinSpeed
  }),
  getters: {
    preset: s => rouletteConfig.presets.find(p => p.id === s.presetId) ?? rouletteConfig.presets[0]!,
    stake: (s): StakeTier => rouletteConfig.stakes.find(t => t.id === s.stakeId) ?? rouletteConfig.stakes[0]!,
    totalStakedCents: s => s.bets.reduce((acc, b) => acc + b.stakeCents, 0),
    /** The second wheel belongs to its preset, on the single-zero wheel it is priced for. */
    secondWheel(): boolean {
      return (this.preset as RulePreset).secondWheel === true && this.variant === 'single' && this.evenMoney === 'none'
    },
    rules(): Rules {
      return { variant: this.variant, evenMoney: this.evenMoney, ...(this.secondWheel ? { secondWheel: true } : {}) }
    },
    wheelBiased: s => (s.wheelCondition.biasStrength ?? 0) > 0,
    /** Chips this table accepts: nothing below the table minimum. */
    tableChips(): number[] {
      return CHIPS.filter(c => c >= this.stake.minBetCents)
    },
    /** Out of action: nothing on the layout and not enough left for the smallest chip. */
    isBroke(): boolean {
      const smallest = this.tableChips[0]
      return this.phase !== 'setup' && this.bets.length === 0
        && (smallest === undefined || this.bankrollCents < smallest)
    }
  },
  actions: {
    newGame(seed?: number) {
      this.game = markRaw(new RouletteGame(this.rules, seed ?? cryptoSeed128(), this.wheelCondition))
    },
    initializeGame(args: InitArgs, seed?: number) {
      const preset = rouletteConfig.presets.find(p => p.id === args.presetId) ?? rouletteConfig.presets[0]!
      this.$reset()
      this.presetId = preset.id
      this.stakeId = (rouletteConfig.stakes.find(t => t.id === args.stakeId) ?? rouletteConfig.stakes[0]!).id
      this.variant = preset.variant
      this.evenMoney = preset.evenMoney
      this.playerName = args.playerName
      this.buyInCents = args.bankrollCents
      this.bankrollCents = args.bankrollCents
      this.selectedChipCents = args.selectedChipCents
      this.bankrollHistory = [args.bankrollCents]
      this.newGame(seed)
      this.phase = 'betting'
      this.clampSelectedChip()
      this.saveToLocalStorage()
    },
    snapshot(): RouletteSession {
      const fields = Object.fromEntries(SESSION_FIELDS.map(k => [k, this[k]])) as Omit<RouletteSession, 'version'>
      return { version: SESSION_VERSION, ...fields }
    },
    saveToLocalStorage() {
      if (typeof localStorage === 'undefined') return
      const { sessionKey, logKey } = rouletteConfig.storage
      const session = { ...this.snapshot(), logSeq: this.logSeq }
      const pending = this.unsavedLogRows > 0 ? this.sessionLog.slice(-this.unsavedLogRows) : []
      let sessionOk = false
      try {
        // The session goes first, carrying any log rows the log does not have
        // yet: a settled spin is never in storage without its row, and a row
        // is never there without its session (which would settle it twice).
        localStorage.setItem(sessionKey, serializeSession(session, false, pending))
        sessionOk = true
        // The log is the bulk of a long session and changes only on a spin or
        // re-buy, so it is written only then — not on every chip.
        if (this.logDirty) {
          localStorage.setItem(logKey, serializeLog(this.sessionLog, this.logSeq))
          this.logDirty = false
          this.unsavedLogRows = 0
          // The rows are in the log now; slim the session back down.
          if (pending.length > 0) localStorage.setItem(sessionKey, serializeSession(session))
        }
        this.storageWarning = false
      } catch {
        this.storageWarning = true
        if (!sessionOk && pending.length > 0) {
          // Not even the session fitted with its rows. Save it without them
          // rather than not at all: losing a history row beats losing the bankroll.
          try {
            localStorage.setItem(sessionKey, serializeSession(session))
            sessionOk = true
          } catch {
            // Storage is full; the warning is already showing.
          }
        }
      }
      this.sessionSaved = sessionOk
    },
    loadFromLocalStorage(): boolean {
      if (typeof localStorage === 'undefined') return false
      const raw = localStorage.getItem(rouletteConfig.storage.sessionKey)
      if (!raw) return false
      const storedLog = localStorage.getItem(rouletteConfig.storage.logKey)
      const session = parseSession(raw, storedLog)
      if (!session) {
        localStorage.removeItem(rouletteConfig.storage.sessionKey)
        localStorage.removeItem(rouletteConfig.storage.logKey)
        return false
      }
      // Write the log back on the next save only if what is stored differs from
      // what was read (an old in-blob log, a damaged one, recovered rows). Until
      // that write succeeds the whole log stays with the session.
      this.logSeq = session.logSeq ?? session.sessionLog.length
      this.logDirty = serializeLog(session.sessionLog, this.logSeq) !== storedLog
      this.unsavedLogRows = this.logDirty ? session.sessionLog.length : 0
      this.sessionSaved = true
      this.$patch(Object.fromEntries(SESSION_FIELDS.map(k => [k, session[k]])))
      this.pendingWedge = session.pendingWedge ?? null // absent from older saves
      this.newGame()
      this.phase = 'betting'
      // The page was closed or reloaded while the wheel was still turning. The
      // pocket was already decided, so the round stands: settle it now.
      if (this.pendingPocket !== null) {
        this.commitSpin(settleRound(this.bets, this.pendingPocket, this.rules, this.pendingWedge))
      }
      this.clampSelectedChip()
      return true
    },
    setWheelCondition(cond: WheelCondition) {
      this.wheelCondition = cond
      if (this.game) this.newGame()
      this.saveToLocalStorage()
    },
    clearSession() {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(rouletteConfig.storage.sessionKey)
        localStorage.removeItem(rouletteConfig.storage.logKey)
      }
      this.$reset()
    },
    /**
     * Decide the round. The pocket is saved before the wheel starts to move, so
     * from here on the result is fixed whatever happens to the page; the
     * animation that follows is only a replay of it.
     */
    computeSpin(): RoundResult {
      if (!this.game) throw new Error('no game in progress')
      if (this.phase !== 'betting') throw new Error('a spin is already in progress')
      this.phase = 'spinning'
      this.revealPocket = null
      const result = this.game.playRound(this.bets)
      this.pendingPocket = result.pocket
      this.pendingWedge = result.wedge
      this.saveToLocalStorage()
      return result
    },
    commitSpin(result: RoundResult) {
      this.pendingPocket = null
      this.pendingWedge = null
      const turned = result.wedge === null ? {} : { multiplier: multiplierOf(result.wedge) }
      this.bankrollCents += result.totalReturnCents
      this.pushBankrollHistory()
      this.spinHistory.unshift({ pocket: result.pocket, netCents: result.netCents, ...turned })
      this.spinHistory = this.spinHistory.slice(0, HISTORY_LIMIT)
      const stats = this.sessionStats
      stats.spins += 1
      stats.wageredCents += result.totalStakeCents
      stats.netCents += result.netCents
      if (result.netCents > 0) stats.wins += 1
      else if (result.netCents < 0) stats.losses += 1
      stats.bestNetCents = Math.max(stats.bestNetCents, result.netCents)
      stats.worstNetCents = Math.min(stats.worstNetCents, result.netCents)
      this.pushLog({
        event: 'spin',
        pocket: result.pocket,
        stakeCents: result.totalStakeCents,
        returnCents: result.totalReturnCents,
        netCents: result.netCents,
        bankrollCents: this.bankrollCents,
        ...(this.wheelBiased ? { biased: true } : {}),
        ...turned
      })
      this.revealPocket = result.pocket
      this.lastRoundResult = result
      this.lastRoundBets = this.bets
      this.bets = []
      this.phase = 'betting'
      this.clampSelectedChip()
      this.saveToLocalStorage()
    },
    pushBankrollHistory() {
      this.bankrollHistory.push(this.bankrollCents)
      this.bankrollHistory = this.bankrollHistory.slice(-BANKROLL_HISTORY_LIMIT)
    },
    pushLog(entry: SpinLogEntry) {
      this.sessionLog.push(entry)
      this.logDirty = true
      this.unsavedLogRows = Math.min(this.unsavedLogRows + 1, LOG_LIMIT)
      this.logSeq += 1
      this.sessionLog = this.sessionLog.slice(-LOG_LIMIT)
    },
    /** Why a bet can't be placed right now, as a message for the player — or null if it can. */
    checkBet(descriptor: BetDescriptor, stakeCents: number): string | null {
      if (this.phase !== 'betting') return 'No more bets — the wheel is spinning.'
      if (!Number.isInteger(stakeCents) || stakeCents <= 0) return 'Out of chips for this round.'
      if (!isLegalBet(descriptor.type, descriptor.numbers, this.variant)) return 'That bet is not on this layout.'
      if (stakeCents > this.bankrollCents) return 'Not enough in your bankroll for that chip.'
      const { minBetCents, maxBetCents } = this.stake
      if (stakeCents < minBetCents) return `Table minimum is ${formatCents(minBetCents)}.`
      const key = betKey(descriptor.type, descriptor.numbers)
      const existing = this.bets.find(b => betKey(b.type, b.numbers) === key)?.stakeCents ?? 0
      if (existing + stakeCents > maxBetCents) return `Table maximum is ${formatCents(maxBetCents)} per bet.`
      return null
    },
    placeBet(descriptor: BetDescriptor, stakeCents: number): boolean {
      if (this.checkBet(descriptor, stakeCents) !== null) return false
      this.lastRoundResult = null
      const key = betKey(descriptor.type, descriptor.numbers)
      const existing = this.bets.find(b => betKey(b.type, b.numbers) === key)
      if (existing) existing.stakeCents += stakeCents
      else this.bets.push({ type: descriptor.type, numbers: [...descriptor.numbers], stakeCents })
      this.bankrollCents -= stakeCents
      this.clampSelectedChip()
      this.saveToLocalStorage()
      return true
    },
    clearBets() {
      // Once the pocket is decided the bets are no longer the player's to take back.
      if (this.phase !== 'betting') return
      for (const b of this.bets) this.bankrollCents += b.stakeCents
      this.bets = []
      this.clampSelectedChip()
      this.saveToLocalStorage()
    },
    /** All or nothing: re-place last round's bets, or place none of them. */
    repeatLastBet(): boolean {
      if (this.lastRoundBets.length === 0 || this.phase !== 'betting') return false
      const total = this.lastRoundBets.reduce((acc, b) => acc + b.stakeCents, 0)
      if (total > this.bankrollCents) return false
      const before = { bets: this.bets.map(b => ({ ...b, numbers: [...b.numbers] })), bankroll: this.bankrollCents }
      for (const b of this.lastRoundBets) {
        if (!this.placeBet({ type: b.type, numbers: b.numbers }, b.stakeCents)) {
          this.bets = before.bets
          this.bankrollCents = before.bankroll
          this.clampSelectedChip()
          this.saveToLocalStorage()
          return false
        }
      }
      return true
    },
    setSelectedChip(cents: number) {
      if (cents > this.bankrollCents || !this.tableChips.includes(cents)) return
      this.selectedChipCents = cents
    },
    /** Keep the selected chip playable: one this table accepts and the bankroll
     *  covers. Falls back to the largest such chip, or 0 if there is none. */
    clampSelectedChip() {
      const playable = this.tableChips.filter(c => c <= this.bankrollCents)
      if (playable.includes(this.selectedChipCents)) return
      const smaller = playable.filter(c => c <= this.selectedChipCents)
      this.selectedChipCents = smaller.length ? Math.max(...smaller) : (playable[0] ?? 0)
    },
    /** Show a transient toast message; it auto-dismisses after 3s (latest wins). */
    showFlash(text: string, tone: FlashTone = 'error', durationMs = 3000) {
      const id = ++flashSeq
      this.flash = { id, text, tone }
      setTimeout(() => {
        if (this.flash?.id === id) this.flash = null
      }, durationMs)
    },
    dismissFlash() {
      this.flash = null
    },
    setSpinSpeed(s: SpinSpeed) {
      this.spinSpeed = s
      this.saveToLocalStorage()
    },
    /** Re-buy: add chips to the bankroll. The loss still stands in the session net. */
    rebuy(amountCents?: number) {
      const cents = amountCents ?? this.buyInCents
      if (cents <= 0) return
      this.bankrollCents += cents
      this.pushBankrollHistory()
      // Log the buy-in so the exported CSV's bankroll column reconciles
      // row-to-row instead of jumping unexplained between spins.
      this.pushLog({ event: 'rebuy', pocket: null, stakeCents: 0, returnCents: cents, netCents: 0, bankrollCents: this.bankrollCents })
      this.clampSelectedChip()
      this.saveToLocalStorage()
    }
  }
})
