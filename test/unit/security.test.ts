import { describe, it, expect } from 'vitest'
import { parseSession, serializeSession, LOG_LIMIT, HISTORY_LIMIT, type RouletteSession } from '../../app/stores/sessionState'
import { parseBetKey, isWellFormedBet, settleBet } from '../../app/engine/bets'
import { sessionToCsv } from '../../app/utils/sessionCsv'
import { isLegalBet } from '../../app/utils/legalBets'
import { lineBetHotspots } from '../../app/utils/matLineBets'
import { simulateSpin } from '../../app/engine/physics'
import { mulberry32 } from '../../app/engine/prng'
import { cryptoSeed128 } from '../../app/utils/seed'

// Red-team regressions: everything the app reads back from storage or from the
// DOM is hostile until proven otherwise.

const base: RouletteSession = {
  version: 1, presetId: 'american', stakeId: 'low', variant: 'double', evenMoney: 'none', playerName: 'T',
  buyInCents: 20_000, bankrollCents: 20_000, selectedChipCents: 100, bets: [], pendingPocket: null,
  spinHistory: [], sessionStats: { spins: 0, wageredCents: 0, netCents: 0, wins: 0, losses: 0, bestNetCents: 0, worstNetCents: 0 },
  bankrollHistory: [20_000], wheelCondition: {}, sessionLog: [], spinSpeed: 'realistic'
}
const blob = (over: Record<string, unknown>): string => JSON.stringify({ ...base, ...over })
const row = (over: Record<string, unknown> = {}) => ({ event: 'spin', pocket: 7, stakeCents: 100, returnCents: 0, netCents: -100, bankrollCents: 19_900, ...over })

describe('stored bets must be real bets', () => {
  it('rejects a "straight" naming every number (paid 35:1 on any spin)', () => {
    const all = Array.from({ length: 36 }, (_, i) => i + 1)
    expect(parseSession(blob({ bets: [{ type: 'straight', numbers: all, stakeCents: 100 }] }))).toBeNull()
    expect(parseBetKey('straight:' + all.join(','))).toBeNull()
    expect(isWellFormedBet('straight', all)).toBe(false)
  })

  it('rejects wrong counts, repeats and unknown or inherited types', () => {
    for (const key of ['split:7', 'corner:7,8,10', 'split:7,7', 'red:1', 'dozen:1,2,3', 'constructor:17', '__proto__:1', 'straight:37', 'straight:1.5', 'straight:-1']) {
      expect(parseBetKey(key), key).toBeNull()
    }
    for (const bets of [
      [{ type: 'split', numbers: [7, 7], stakeCents: 100 }],
      [{ type: 'red', numbers: [], stakeCents: -100 }],
      [{ type: 'red', numbers: [], stakeCents: 0.5 }],
      [{ type: 'red', numbers: [], stakeCents: 1e300 }],
      [{ type: 'toString', numbers: [], stakeCents: 100 }]
    ]) expect(parseSession(blob({ bets }))).toBeNull()
  })

  it('rejects bets with the right count but no place on the layout', () => {
    for (const bets of [
      [{ type: 'split', numbers: [1, 3], stakeCents: 100 }], // not neighbours
      [{ type: 'firstFive', numbers: [1, 2, 3, 4, 5], stakeCents: 100 }],
      [{ type: 'street', numbers: [1, 2, 4], stakeCents: 100 }],
      [{ type: 'corner', numbers: [1, 2, 3, 4], stakeCents: 100 }],
      [{ type: 'column', numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], stakeCents: 100 }],
      [{ type: 'dozen', numbers: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34], stakeCents: 100 }]
    ]) expect(parseSession(blob({ bets })), JSON.stringify(bets[0])).toBeNull()
    expect(isLegalBet('split', [1, 3], 'double')).toBe(false)
    expect(isLegalBet('split', [1, 2], 'double')).toBe(true)
    expect(isLegalBet('corner', [7, 8, 10, 11], 'single')).toBe(true)
    // The double-zero bets exist on the double-zero layout only.
    expect(isLegalBet('firstFive', [0, '00', 1, 2, 3], 'double')).toBe(true)
    expect(isLegalBet('firstFive', [0, '00', 1, 2, 3], 'single')).toBe(false)
    expect(isLegalBet('straight', ['00'], 'single')).toBe(false)
    expect(parseSession(blob({ variant: 'single', bets: [{ type: 'straight', numbers: ['00'], stakeCents: 100 }] }))).toBeNull()
  })

  it('accepts every position the mat offers', () => {
    for (const variant of ['single', 'double'] as const) {
      for (const h of lineBetHotspots(variant)) expect(isLegalBet(h.type, h.numbers, variant), `${h.type} ${h.numbers}`).toBe(true)
    }
  })

  it('stakes and bankrolls above the ceiling are refused, and the ceiling itself pays out exactly', () => {
    expect(parseSession(blob({ bets: [{ type: 'straight', numbers: [7], stakeCents: Number.MAX_SAFE_INTEGER }] }))).toBeNull()
    expect(parseSession(blob({ bankrollCents: Number.MAX_SAFE_INTEGER }))).toBeNull()
    // The largest stake that is accepted still pays out exactly.
    const top = parseSession(blob({ bankrollCents: 1e13, bets: [{ type: 'straight', numbers: [7], stakeCents: 1e13 }] }))!
    const paid = settleBet(top.bets[0]!, 7, { variant: 'double', evenMoney: 'none' })
    expect(paid.returnCents).toBe(36e13)
    expect(Number.isSafeInteger(paid.returnCents)).toBe(true)
    expect(parseSession(blob({ bets: [{ type: 'straight', numbers: [7], stakeCents: 1e13 + 1 }] }))).toBeNull()
  })

  it('a well-formed bet still settles to a finite, whole number of cents', () => {
    const parsed = parseBetKey('corner:7,8,10,11')!
    const s = settleBet({ ...parsed, stakeCents: 500 }, 8, { variant: 'double', evenMoney: 'none' })
    expect(Number.isSafeInteger(s.returnCents)).toBe(true)
  })
})

describe('stored numbers cannot poison the arithmetic', () => {
  it('rejects bankrolls and stats that are not safe whole cents', () => {
    for (const over of [
      { bankrollCents: 1e300 }, { bankrollCents: -1 }, { bankrollCents: 0.5 }, { bankrollCents: '100' }, { bankrollCents: null },
      { sessionStats: { ...base.sessionStats, netCents: 1e300 } }, { sessionStats: { ...base.sessionStats, netCents: 0.5 } },
      { spinHistory: [{ pocket: 7, netCents: 0.5 }] }, { spinHistory: [{ pocket: 7, netCents: -1e300 }] }, { sessionStats: { ...base.sessionStats, spins: -1 } },
      { variant: 'triple' }, { evenMoney: 'free_money' }, { version: 2 }
    ]) expect(parseSession(blob(over)), JSON.stringify(over)).toBeNull()
  })

  it('never throws on junk', () => {
    for (const raw of ['', 'null', '[]', '1', '"x"', '{', '{"__proto__":{"polluted":true},"version":1}', JSON.stringify({ ...base, bets: null })]) {
      expect(() => parseSession(raw, raw)).not.toThrow()
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('forces the wheel condition into range, so a spin always lands in a pocket', () => {
    const s = parseSession(blob({ wheelCondition: { biasStrength: 1e9, biasCenter: -50, biasWidth: 'wide', extra: '<img onerror=x>' } }))!
    expect(s.wheelCondition).toEqual({ biasStrength: 1, biasCenter: 0 })
    const r = mulberry32(3)
    for (let i = 0; i < 2000; i++) {
      const { pocket } = simulateSpin(r, 'double', s.wheelCondition)
      expect(pocket === '00' || (Number.isInteger(pocket) && pocket >= 0 && pocket <= 36)).toBe(true)
    }
  })

  it('discards a bankroll history that is not whole, non-negative cents', () => {
    for (const bankrollHistory of [[100, 0.5], [100, -1], [100, 1e300], ['100']]) {
      expect(parseSession(blob({ bankrollHistory }))!.bankrollHistory, JSON.stringify(bankrollHistory)).toEqual([])
    }
  })

  it('recovers the original buy-in from a long legacy history before trimming it', () => {
    const history = [20_000, ...Array.from({ length: 200 }, (_, i) => 30_000 + i)]
    const { buyInCents: _b, ...legacy } = base
    const s = parseSession(JSON.stringify({ ...legacy, bankrollHistory: history }))!
    expect(s.buyInCents).toBe(20_000)
    expect(s.bankrollHistory.length).toBe(60)
  })

  it('reads back no more than the app would have written', () => {
    const s = parseSession(blob({
      playerName: 'x'.repeat(100_000),
      spinHistory: Array.from({ length: 5000 }, () => ({ pocket: 1, netCents: 0 })),
      bankrollHistory: Array.from({ length: 5000 }, () => 1)
    }), JSON.stringify(Array.from({ length: 5000 }, () => row())))!
    expect(s.playerName.length).toBe(32)
    expect(s.spinHistory.length).toBe(HISTORY_LIMIT)
    expect(s.bankrollHistory.length).toBe(60)
    expect(s.sessionLog.length).toBe(LOG_LIMIT)
  })
})

describe('the spin log is rebuilt from known fields before it is used or exported', () => {
  const hostile = [
    row({ event: '=HYPERLINK("http://evil.example","click")' }),
    row({ event: 'spin,1,1,1\n=cmd|calc' }),
    row({ pocket: '=1+1' }),
    row({ stakeCents: '=SUM(A1)' }),
    row({ netCents: 0.5 }),
    row({ bankrollCents: -5 }),
    row({ event: 'rebuy' }), // a re-buy has no pocket
    row({ event: 'spin', pocket: null }),
    null, 'junk', 42, []
  ]

  it('drops every malformed row and keeps the good ones', () => {
    const good = [row(), row({ biased: true, pocket: '00' }), { event: 'rebuy', pocket: null, stakeCents: 0, returnCents: 5000, netCents: 0, bankrollCents: 5000 }]
    const s = parseSession(blob({}), JSON.stringify([...hostile, ...good]))!
    expect(s.sessionLog).toEqual(good)
  })

  it('strips unknown fields from rows it keeps', () => {
    const s = parseSession(blob({}), JSON.stringify([row({ note: '=evil()', biased: 'yes' })]))!
    expect(s.sessionLog).toEqual([row()])
  })

  it('the exported CSV contains nothing but numbers and fixed words', () => {
    const s = parseSession(blob({ sessionLog: hostile }))! // the old in-blob log takes the same path
    const csv = sessionToCsv(parseSession(blob({}), JSON.stringify([...hostile, row(), row({ biased: true })]))!.sessionLog)
    expect(s.sessionLog).toEqual([])
    for (const line of csv.trim().split('\n').slice(1)) {
      expect(line).toMatch(/^\d+,(spin|rebuy),(\d{1,2})?,(red|black|green)?,\d+,\d+,-?\d+,\d+,(true|biased)?,(x[1-8])?$/)
    }
    expect(csv).not.toMatch(/[=@"]|evil/)
  })

  it('rows saved with the session are merged by their number, not by how they look', () => {
    const same = row() // three spins can produce three identical rows
    const merged = (logSeq: number, logTail: unknown[], seq: number, rows: unknown[]) =>
      parseSession(blob({ logSeq, logTail }), JSON.stringify({ seq, rows }))!.sessionLog.length
    expect(merged(3, [same], 2, [same, same])).toBe(3) // the log write never happened: the row is added
    expect(merged(3, [same], 3, [same, same, same])).toBe(3) // it did happen: nothing is added twice
    expect(merged(3, [same, same], 2, [same, same])).toBe(3) // one of the two was already there
    expect(merged(3, [same, same, same], 0, [])).toBe(3) // the log is empty: everything comes from the session
    // A log from before the counter existed is numbered by its length.
    expect(parseSession(blob({ logSeq: 3, logTail: [same] }), JSON.stringify([same, same]))!.sessionLog.length).toBe(3)
  })

  it('round-trips what the app itself writes', () => {
    const session = { ...base, sessionLog: [row(), row({ biased: true })] }
    expect(parseSession(serializeSession(session, true))!.sessionLog).toEqual(session.sessionLog)
  })
})

describe('the live seed', () => {
  it('is four 32-bit words from the crypto source, different every time', () => {
    const a = cryptoSeed128()
    const b = cryptoSeed128()
    expect(a.length).toBe(4)
    for (const w of a) expect(Number.isInteger(w) && w >= 0 && w <= 0xffffffff).toBe(true)
    expect(a).not.toEqual(b)
  })

  it('refuses to seat a table without a secure random source', () => {
    const real = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
    try {
      expect(() => cryptoSeed128()).toThrow(/secure random/)
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true })
    }
  })
})
