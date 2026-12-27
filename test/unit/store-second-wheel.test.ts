import { beforeEach, describe, it, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useRouletteStore } from '../../app/stores/roulette'
import { parseSession } from '../../app/stores/sessionState'
import { sessionToCsv } from '../../app/utils/sessionCsv'
import { betMeaning } from '../../app/utils/betLabel'
import { rouletteConfig } from '../../roulette.config'

const KEY = rouletteConfig.storage.sessionKey
const data = new Map<string, string>()

beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) }
  })
  setActivePinia(createPinia())
})

function sit(presetId = 'second-wheel', seed = 3) {
  const store = useRouletteStore()
  store.initializeGame({ presetId, playerName: 'Ada', bankrollCents: 1_000_000, selectedChipCents: 100 }, seed)
  return store
}
/** Every number covered, so the second wheel turns whatever the ball does. */
function coverAll(store: ReturnType<typeof sit>) {
  for (let n = 0; n <= 36; n++) expect(store.placeBet({ type: 'straight', numbers: [n] }, 100)).toBe(true)
}

describe('a Second Wheel session', () => {
  it('is the only preset with the rule, and the default is unchanged', () => {
    expect(rouletteConfig.defaultPresetId).toBe('american')
    for (const p of rouletteConfig.presets) expect(sit(p.id).secondWheel).toBe(p.id === 'second-wheel')
  })

  it('a reload after the bets close pays exactly the wedge that was drawn', () => {
    const store = sit()
    coverAll(store)
    const result = store.computeSpin()
    expect(result.wedge).not.toBeNull()
    expect(JSON.parse(data.get(KEY)!)).toMatchObject({ pendingPocket: result.pocket, pendingWedge: result.wedge })

    setActivePinia(createPinia())
    const back = useRouletteStore()
    expect(back.loadFromLocalStorage()).toBe(true)
    expect(back.bankrollCents).toBe(1_000_000 + result.netCents)
    expect(back.lastRoundResult!.wedge).toBe(result.wedge)
    expect(back.pendingWedge).toBeNull()
    expect(back.sessionStats.spins).toBe(1)
  })

  it('writes the multiplier to the history, the log and the CSV, and reads it back', () => {
    const store = sit()
    coverAll(store)
    store.commitSpin(store.computeSpin())
    const m = store.sessionLog[0]!.multiplier
    expect(m).toBeGreaterThanOrEqual(1)
    expect(sessionToCsv(store.sessionLog)).toContain(`,true,x${m}`)
    setActivePinia(createPinia())
    const back = useRouletteStore()
    back.loadFromLocalStorage()
    expect(back.spinHistory[0]!.multiplier).toBe(m)
    expect(back.sessionLog[0]!.multiplier).toBe(m)
  })

  it('says nothing about the second wheel when no bet turned it', () => {
    const store = sit()
    store.placeBet({ type: 'red', numbers: [] }, 100)
    const result = store.computeSpin()
    expect(result.wedge).toBeNull()
    store.commitSpin(result)
    expect(store.spinHistory[0]).not.toHaveProperty('multiplier')
    expect(sessionToCsv(store.sessionLog)).toMatch(/,true,\n$/)
  })

  it('drops damaged values from a saved session', () => {
    const store = sit()
    coverAll(store)
    store.commitSpin(store.computeSpin())
    const saved = JSON.parse(data.get(KEY)!)
    saved.pendingWedge = 99
    saved.spinHistory[0].multiplier = 5000
    const session = parseSession(JSON.stringify(saved))!
    expect(session.pendingWedge).toBeUndefined()
    expect(session.spinHistory[0]!.multiplier).toBeUndefined()
  })

  it('a session with the preset on another wheel does not get the rule', () => {
    const store = sit()
    store.variant = 'double'
    expect(store.rules.secondWheel).toBeUndefined()
  })

  it('explains the bet with its pay at this table', () => {
    const store = sit()
    expect(betMeaning({ type: 'straight', numbers: [7], stakeCents: 500 }, 'single', store.rules))
      .toBe('Straight 7 — pays 21:1 times the second wheel, wins $105 to $840 if it hits (1 of 37)')
    expect(betMeaning({ type: 'red', numbers: [], stakeCents: 500 }, 'single', store.rules)).toContain('pays 1:1, wins $5')
  })
})
