// @vitest-environment nuxt
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import DefaultLayout from '../../app/layouts/default.vue'
import WheelPage from '../../app/pages/wheel.vue'
import RouletteWheel from '../../app/components/wheel/RouletteWheel.vue'
import { play, setOnFloor, setSoundOn, startLoop } from '~/utils/casinoAudio'
import { useRouletteStore } from '~/stores/roulette'
import { settleRound } from '~/engine/round'
import { simulateTrajectory, trajectoryAt, type SpinTrajectory } from '~/engine/physics'
import { mulberry32 } from '~/engine/prng'

const loop = vi.hoisted(() => ({ set: vi.fn(), stop: vi.fn() }))
// The real switches, with the sounds themselves and the crowd listened in on.
vi.mock('~/utils/casinoAudio', async original => ({
  ...await original<typeof import('~/utils/casinoAudio')>(),
  play: vi.fn(),
  setOnFloor: vi.fn(),
  startLoop: vi.fn(() => loop)
}))

const cues = () => vi.mocked(play).mock.calls.map(c => c[0])
let page: VueWrapper | undefined

beforeEach(() => {
  localStorage.clear()
  setSoundOn('game', true)
  setSoundOn('floor', true)
  vi.clearAllMocks()
})
afterEach(() => {
  page?.unmount()
  page = undefined
})

describe('the two sound switches', () => {
  const state = (w: VueWrapper) => ['game', 'floor'].map(id => w.get(`[data-test="sound-${id}"]`).attributes('aria-checked'))

  it.each(['/', '/wheel', '/history'])('are in the top bar on %s, both on', async (route) => {
    page = await mountSuspended(DefaultLayout, { route })
    const bar = page.findAll('nav')[0]!
    expect(bar.findAll('[role="switch"]').map(s => s.attributes('aria-label'))).toEqual(['Game sound', 'Casino crowd'])
    expect(state(page)).toEqual(['true', 'true'])
  })

  it('switch separately', async () => {
    page = await mountSuspended(DefaultLayout, { route: '/' })
    await page.get('[data-test="sound-floor"]').trigger('click')
    expect(state(page)).toEqual(['true', 'false'])
    await page.get('[data-test="sound-game"]').trigger('click')
    expect(state(page)).toEqual(['false', 'false'])
    await page.get('[data-test="sound-floor"]').trigger('click')
    expect(state(page)).toEqual(['false', 'true'])
  })

  it.each([['/', true], ['/wheel', true], ['/history', false], ['/learn', false], ['/lab', false]])('the crowd on %s: %s', async (route, here) => {
    page = await mountSuspended(DefaultLayout, { route })
    expect(setOnFloor).toHaveBeenLastCalledWith(here)
  })
})

describe('what the wheel plays', () => {
  const store = () => useRouletteStore()

  async function sitDown() {
    store().initializeGame({ presetId: 'european', playerName: 'Hero', bankrollCents: 100000, selectedChipCents: 100 }, 1)
    page = await mountSuspended(WheelPage, { route: '/wheel' })
    vi.clearAllMocks()
  }
  const wheel = () => page!.getComponent(RouletteWheel)
  /** Bet, then settle the round on a chosen pocket. */
  async function settle(pocket: number, bets: [Parameters<ReturnType<typeof useRouletteStore>['placeBet']>[0], number][]) {
    for (const [bet, cents] of bets) store().placeBet(bet, cents)
    await nextTick()
    vi.mocked(play).mockClear()
    store().commitSpin(settleRound(store().bets, pocket, store().rules))
    await nextTick()
    return cues()
  }
  const RED = { type: 'red' as const, numbers: [] }
  const straight = (n: number) => ({ type: 'straight' as const, numbers: [n] })

  it('a chip for a bet, chips when bets are cleared or repeated', async () => {
    await sitDown()
    store().placeBet(RED, 500)
    await nextTick()
    store().placeBet(RED, 500)
    await nextTick()
    expect(cues()).toEqual(['chip', 'chip'])
    store().clearBets()
    await nextTick()
    expect(cues()).toEqual(['chip', 'chip', 'chips'])
  })

  it('chips and a win when the spin made money', async () => {
    await sitDown()
    expect(await settle(1, [[RED, 500]])).toEqual(['chips', 'win'])
  })

  it('a loss', async () => {
    await sitDown()
    expect(await settle(2, [[RED, 500]])).toEqual(['lose'])
  })

  it('a loss when the winning bet returns less than the others cost', async () => {
    await sitDown()
    expect(await settle(1, [[RED, 500], [straight(2), 1000]])).toEqual(['lose'])
  })

  it('a push when the spin comes out even', async () => {
    await sitDown()
    expect(await settle(1, [[RED, 500], [straight(2), 500]])).toEqual(['push'])
  })

  it('the big fanfare for a number', async () => {
    await sitDown()
    expect(await settle(7, [[straight(7), 500]])).toEqual(['chips', 'bigWin'])
  })

  // One spin that strikes a deflector and bounces, so every sound is in it.
  const spin = ((): SpinTrajectory => {
    for (let seed = 1; ; seed++) {
      const s = simulateTrajectory(mulberry32(seed), 'single')
      if (s.diamond >= 0 && s.hops === 3) return s
    }
  })()
  const until = (from: number, to: number) => {
    for (let t = from; t < to; t += 1 / 60) wheel().vm.$emit('frame', trajectoryAt(spin, t))
  }

  it('the ball slows, strikes a deflector, clicks over the frets and drops', async () => {
    await sitDown()
    until(0, spin.tDrop)
    expect(startLoop).toHaveBeenCalledExactlyOnceWith('ball')
    const levels = loop.set.mock.calls.map(c => c[0] as number)
    expect(levels[0]).toBe(1)
    expect(levels.every((v, i) => i === 0 || v <= levels[i - 1]! + 1e-9)).toBe(true)
    expect(levels.at(-1)).toBeLessThan(0.4)
    expect(cues()).toEqual([])

    until(spin.tDrop, spin.tLand)
    expect(cues()).toEqual(['pin'])
    expect(loop.stop).not.toHaveBeenCalled()

    until(spin.tLand, spin.duration)
    expect(loop.stop).toHaveBeenCalled()
    expect(cues()).toEqual(['pin', 'click', 'click', 'click', 'drop'])

    wheel().vm.$emit('settled', spin.pocket)
    expect(cues()).toHaveLength(5) // it does not drop twice
  })

  it('without the animation, the ball just drops', async () => {
    await sitDown()
    wheel().vm.$emit('settled', spin.pocket)
    expect(startLoop).not.toHaveBeenCalled()
    expect(cues()).toEqual(['drop'])
  })

  it('stops the ball, and keeps the result to itself, when the visitor leaves mid-spin', async () => {
    await sitDown()
    store().placeBet(RED, 500)
    await nextTick()
    await page!.get('.spin-btn').trigger('click')
    until(0, 1)
    vi.mocked(play).mockClear()
    page!.unmount()
    page = undefined
    await flushPromises()
    expect(loop.stop).toHaveBeenCalled()
    expect(store().sessionStats.spins).toBe(1) // the round itself still settles
    expect(cues()).toEqual([])
  })
})
