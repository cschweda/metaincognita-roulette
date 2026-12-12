import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useRouletteStore } from '../../app/stores/roulette'
import { settleRound } from '../../app/engine/round'
import { rouletteConfig } from '../../roulette.config'

// A minimal in-memory localStorage — the store only needs these three calls.
const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v) },
  removeItem: (k: string) => { mem.delete(k) }
}

const KEY = rouletteConfig.storage.sessionKey
/** The rows of the stored spin log (kept as `{ seq, rows }`). */
const storedRows = () => JSON.parse(mem.get(rouletteConfig.storage.logKey)!).rows

/** Simulate a page reload: a brand-new store restored from storage. */
function reload() {
  setActivePinia(createPinia())
  const s = useRouletteStore()
  s.loadFromLocalStorage()
  return s
}

function seat(over: Partial<Parameters<ReturnType<typeof useRouletteStore>['initializeGame']>[0]> = {}, seed = 1) {
  const s = useRouletteStore()
  s.initializeGame({ presetId: 'american', playerName: 'T', bankrollCents: 20_000, selectedChipCents: 100, ...over }, seed)
  return s
}

beforeEach(() => {
  mem.clear()
  setActivePinia(createPinia())
})

describe('a decided spin cannot be voided', () => {
  it('reloading mid-spin settles the round with the pocket that was decided', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 10_000)
    const decided = s.computeSpin() // the wheel would now animate for ~10s

    const r = reload() // …and the player hits F5 instead of watching it land
    expect(r.sessionStats.spins).toBe(1)
    expect(r.spinHistory[0]!.pocket).toBe(decided.pocket)
    expect(r.bets).toEqual([])
    expect(r.bankrollCents).toBe(10_000 + decided.totalReturnCents)
    expect(r.pendingPocket).toBeNull()
    expect(r.phase).toBe('betting')
  })

  it('settles the interrupted round exactly once, however many reloads follow', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 10_000)
    s.computeSpin()
    reload()
    const again = reload()
    expect(again.sessionStats.spins).toBe(1)
  })

  it('bets cannot be cleared, added or re-spun once the pocket is decided', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 10_000)
    s.computeSpin()
    s.clearBets()
    expect(s.bankrollCents).toBe(10_000) // no refund
    expect(s.bets.length).toBe(1)
    expect(s.placeBet({ type: 'black', numbers: [] }, 100)).toBe(false)
    expect(() => s.computeSpin()).toThrow()
  })

  it('a normally committed spin leaves nothing pending', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    expect(JSON.parse(mem.get(KEY)!).pendingPocket).toBeNull()
    expect(reload().sessionStats.spins).toBe(1)
  })
})

describe('buy-in and going broke', () => {
  it('remembers the buy-in after the bankroll history window rolls over', () => {
    const s = seat()
    for (let i = 0; i < 70; i++) {
      s.placeBet({ type: 'red', numbers: [] }, 100)
      s.commitSpin(s.computeSpin())
    }
    expect(s.bankrollHistory.length).toBe(60)
    expect(s.buyInCents).toBe(20_000)
    expect(reload().buyInCents).toBe(20_000)
  })

  it('counts a stranded half-back remainder as broke, and a rebuy fixes it', () => {
    // La Partage: a $1 even-money bet returns 50¢ on zero — less than any chip.
    const s = seat({ presetId: 'european-partage', bankrollCents: 100 })
    s.placeBet({ type: 'red', numbers: [] }, 100)
    expect(s.isBroke).toBe(false) // a bet is still riding
    s.commitSpin(settleRound(s.bets, 0, s.rules))
    expect(s.bankrollCents).toBe(50)
    expect(s.selectedChipCents).toBe(0)
    expect(s.isBroke).toBe(true)
    s.rebuy()
    expect(s.bankrollCents).toBe(150)
    expect(s.isBroke).toBe(false)
    expect(s.selectedChipCents).toBe(100)
  })

  it('migrates a session saved before the buy-in and stake tier were stored', () => {
    seat({ bankrollCents: 100_000 })
    const legacy = JSON.parse(mem.get(KEY)!)
    delete legacy.buyInCents
    delete legacy.stakeId
    delete legacy.pendingPocket
    mem.set(KEY, JSON.stringify(legacy))
    const r = reload()
    expect(r.buyInCents).toBe(100_000)
    expect(r.stakeId).toBe('mid')
    expect(r.pendingPocket).toBeNull()
  })

  it('keeps best and worst spin as durable counters', () => {
    const s = seat()
    s.placeBet({ type: 'straight', numbers: [7] }, 500)
    s.commitSpin(settleRound(s.bets, 7, s.rules))
    s.placeBet({ type: 'straight', numbers: [7] }, 1_000)
    s.commitSpin(settleRound(s.bets, 8, s.rules))
    expect(s.sessionStats.bestNetCents).toBe(17_500)
    expect(s.sessionStats.worstNetCents).toBe(-1_000)
    const r = reload() // durable means they are in the saved session too
    expect(r.sessionStats.bestNetCents).toBe(17_500)
    expect(r.sessionStats.worstNetCents).toBe(-1_000)
  })
})

describe('table limits', () => {
  it('refuses a chip below the table minimum', () => {
    const s = seat({ stakeId: 'high', bankrollCents: 1_000_000 })
    expect(s.tableChips).toEqual([2_500, 10_000, 50_000])
    expect(s.selectedChipCents).toBe(2_500) // clamped up from the $1 chip
    expect(s.placeBet({ type: 'red', numbers: [] }, 100)).toBe(false)
    expect(s.checkBet({ type: 'red', numbers: [] }, 100)).toMatch(/minimum/i)
    expect(s.placeBet({ type: 'red', numbers: [] }, 2_500)).toBe(true)
  })

  it('caps the total on one position at the table maximum', () => {
    const s = seat({ stakeId: 'low', bankrollCents: 100_000 })
    expect(s.placeBet({ type: 'red', numbers: [] }, 50_000)).toBe(true) // exactly the $500 max
    expect(s.placeBet({ type: 'red', numbers: [] }, 100)).toBe(false)
    expect(s.checkBet({ type: 'red', numbers: [] }, 100)).toMatch(/maximum/i)
    expect(s.placeBet({ type: 'black', numbers: [] }, 100)).toBe(true) // another position is fine
    expect(s.bankrollCents).toBe(49_900)
  })

  it('treats the same numbers in any order as one position', () => {
    const s = seat()
    s.placeBet({ type: 'corner', numbers: [7, 8, 10, 11] }, 100)
    s.placeBet({ type: 'corner', numbers: [11, 10, 8, 7] }, 100)
    expect(s.bets.length).toBe(1)
    expect(s.bets[0]!.stakeCents).toBe(200)
  })

  it('repeat is all-or-nothing against the table maximum', () => {
    const s = seat({ bankrollCents: 200_000 })
    s.placeBet({ type: 'red', numbers: [] }, 50_000)
    s.placeBet({ type: 'black', numbers: [] }, 100)
    s.commitSpin(settleRound(s.bets, 0, s.rules))
    const bankroll = s.bankrollCents
    s.placeBet({ type: 'red', numbers: [] }, 100) // red can no longer take the repeated $500
    expect(s.repeatLastBet()).toBe(false)
    expect(s.bets).toEqual([{ type: 'red', numbers: [], stakeCents: 100 }])
    expect(s.bankrollCents).toBe(bankroll - 100)
  })

  it('refuses double-zero bets on a single-zero layout', () => {
    const s = seat({ presetId: 'european' })
    expect(s.placeBet({ type: 'straight', numbers: ['00'] }, 100)).toBe(false)
    expect(s.placeBet({ type: 'firstFive', numbers: [0, '00', 1, 2, 3] }, 100)).toBe(false)
  })
})

describe('biased-wheel spins are marked in the log', () => {
  it('flags only the spins played while the bias was applied', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    s.setWheelCondition({ biasStrength: 0.5, biasCenter: 7, biasWidth: 5 })
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    expect(s.sessionLog.map(e => e.biased ?? false)).toEqual([false, true])
  })
})

describe('the spin log is stored apart from the session', () => {
  const LOG_KEY = rouletteConfig.storage.logKey

  it('placing chips rewrites the small session blob, not the log', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    const logBefore = mem.get(LOG_KEY)
    expect(JSON.parse(logBefore!).rows.length).toBe(1)
    expect('sessionLog' in JSON.parse(mem.get(KEY)!)).toBe(false)

    mem.set(LOG_KEY, 'sentinel') // any write to the log key would replace this
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.placeBet({ type: 'black', numbers: [] }, 100)
    s.clearBets()
    expect(mem.get(LOG_KEY)).toBe('sentinel')
    expect(JSON.parse(mem.get(KEY)!).bets).toEqual([])
  })

  it('the log survives a reload and keeps growing', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    s.rebuy(5_000)
    const r = reload()
    expect(r.sessionLog.map(e => e.event)).toEqual(['spin', 'rebuy'])
    r.placeBet({ type: 'red', numbers: [] }, 100)
    r.commitSpin(r.computeSpin())
    expect(storedRows().length).toBe(3)
  })

  it('migrates a session saved with the log inside the blob', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    const legacy = { ...JSON.parse(mem.get(KEY)!), sessionLog: storedRows() }
    mem.set(KEY, JSON.stringify(legacy))
    mem.delete(LOG_KEY)

    const r = reload()
    expect(r.sessionLog.length).toBe(1)
    r.setSpinSpeed('quick') // any save moves the log to its own key
    expect(storedRows().length).toBe(1)
    expect('sessionLog' in JSON.parse(mem.get(KEY)!)).toBe(false)
  })

  it('a new or discarded session leaves no old log behind', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    seat()
    expect(storedRows()).toEqual([])
    useRouletteStore().clearSession()
    expect(mem.has(LOG_KEY)).toBe(false)
    expect(mem.has(KEY)).toBe(false)
  })
})

describe('a damaged log cannot block startup or be lost silently', () => {
  const LOG_KEY = rouletteConfig.storage.logKey

  it('drops malformed rows instead of crashing, and repairs the stored log on the next save', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    const good = storedRows()
    mem.set(LOG_KEY, JSON.stringify([null, 'junk', { pocket: 99 }, ...good]))
    const r = reload()
    expect(r.sessionLog).toEqual(good)
    r.setSpinSpeed('quick')
    expect(storedRows()).toEqual(good)
  })

  it('an unreadable log key is replaced, not left behind', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    mem.set(LOG_KEY, '{not json')
    const r = reload()
    expect(r.sessionStats.spins).toBe(1) // the session itself survives a bad log
    expect(r.sessionLog).toEqual([])
    r.setSpinSpeed('quick')
    expect(storedRows()).toEqual([])
  })

  /** Run `fn` with storage writes failing for whichever keys `fails` says. */
  function withFailingWrites(fails: (key: string) => boolean, fn: () => void): string[] {
    const order: string[] = []
    const real = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage
    const setItem = real.setItem
    real.setItem = (k, v) => {
      order.push(k)
      if (fails(k)) throw new Error('quota')
      setItem(k, v)
    }
    try {
      fn()
    } finally {
      real.setItem = setItem
    }
    return order
  }

  it('a failed log write neither duplicates the spin nor loses its row', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    const order = withFailingWrites(k => k === LOG_KEY, () => s.commitSpin(s.computeSpin()))
    // The session is written first, already carrying the new row; then the log, which fails.
    expect(order.slice(-2)).toEqual([KEY, LOG_KEY])
    expect(s.storageWarning).toBe(true)
    expect(s.sessionSaved).toBe(true) // the session can still be resumed
    expect(JSON.parse(mem.get(KEY)!).logTail.length).toBe(1)

    const r = reload()
    expect(r.sessionStats.spins).toBe(1) // not settled a second time
    expect(r.sessionLog.length).toBe(1) // and its row is back
    r.setSpinSpeed('quick') // storage works again: the log is written and the blob slims down
    expect(storedRows().length).toBe(1)
    expect('logTail' in JSON.parse(mem.get(KEY)!)).toBe(false)
    expect(reload().sessionLog.length).toBe(1) // recovered once, not appended again
  })

  it('a save interrupted after the log was written does not double the row', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    s.placeBet({ type: 'red', numbers: [] }, 100)
    // Second spin: session (with the row) and log both land; the tidy-up write of the session does not.
    let logWritten = false
    const order = withFailingWrites((k) => {
      if (k === LOG_KEY) logWritten = true
      return k === KEY && logWritten
    }, () => s.commitSpin(s.computeSpin()))
    expect(order.slice(-3)).toEqual([KEY, LOG_KEY, KEY])
    expect(JSON.parse(mem.get(KEY)!).logTail.length).toBe(1) // still carrying a row the log already has
    expect(storedRows().length).toBe(2)
    const before = JSON.parse(JSON.stringify(s.sessionLog))
    const r = reload()
    expect(r.sessionLog).toEqual(before) // the same two rows, in order — none doubled, none replaced
    expect(r.sessionStats.spins).toBe(2)
  })

  it('when even the session will not fit with its rows, the session is saved without them', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    // Any write that carries log rows is too big; the bare session still fits.
    withFailingWrites(k => k === LOG_KEY, () => {
      const real = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage
      const inner = real.setItem
      real.setItem = (k, v) => {
        if (k === KEY && v.includes('"logTail"')) throw new Error('quota')
        inner(k, v)
      }
      try {
        s.commitSpin(s.computeSpin())
      } finally {
        real.setItem = inner
      }
    })
    expect(s.sessionSaved).toBe(true)
    expect(s.storageWarning).toBe(true)
    expect(reload().sessionStats.spins).toBe(1) // the bankroll and stats survive
  })

  it('rows keep riding in the session while the log stays unwritable', () => {
    const s = seat()
    const real = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage
    const setItem = real.setItem
    real.setItem = (k, v) => {
      if (k === LOG_KEY) throw new Error('quota')
      setItem(k, v)
    }
    try {
      for (let i = 0; i < 3; i++) {
        s.placeBet({ type: 'red', numbers: [] }, 100)
        s.commitSpin(s.computeSpin())
      }
      s.placeBet({ type: 'red', numbers: [] }, 100) // an ordinary save in between
    } finally {
      real.setItem = setItem
    }
    expect(JSON.parse(mem.get(KEY)!).logTail.length).toBe(3)
    expect(reload().sessionLog.length).toBe(3)
  })

  it('an unchanged log is not rewritten after a reload', () => {
    const s = seat()
    s.placeBet({ type: 'red', numbers: [] }, 100)
    s.commitSpin(s.computeSpin())
    const r = reload()
    expect(r.logDirty).toBe(false)
    mem.set(LOG_KEY, 'sentinel')
    r.setSpinSpeed('quick')
    expect(mem.get(LOG_KEY)).toBe('sentinel')
  })

  it('offers no resume when the session itself could not be stored', () => {
    const s = seat()
    const real = (globalThis as unknown as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage
    const setItem = real.setItem
    real.setItem = () => {
      throw new Error('quota')
    }
    try {
      s.placeBet({ type: 'red', numbers: [] }, 100)
    } finally {
      real.setItem = setItem
    }
    expect(s.sessionSaved).toBe(false)
    expect(s.storageWarning).toBe(true)
  })
})
