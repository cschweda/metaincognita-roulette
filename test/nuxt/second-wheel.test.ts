// @vitest-environment nuxt
import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SecondWheel from '../../app/components/wheel/SecondWheel.vue'
import EvAdvisor from '../../app/components/wheel/EvAdvisor.vue'
import BetEvTable from '../../app/components/analysis/BetEvTable.vue'
import { WEDGES } from '../../app/engine/secondWheel'
import { useRouletteStore } from '../../app/stores/roulette'

type Exposed = { play: (w: number) => Promise<void> }

describe('SecondWheel', () => {
  it('stops with the drawn wedge under the pointer', async () => {
    const w = await mountSuspended(SecondWheel, { props: { speed: 'quick' } })
    expect(w.get('svg').attributes('aria-label')).toContain('at rest')
    const done = (w.vm as unknown as Exposed).play(8)
    await w.vm.$nextTick()
    // Nothing is said until it stops
    expect(w.get('svg').attributes('aria-label')).toBe('Second wheel, turning')
    await done
    await w.vm.$nextTick()
    expect(w.get('svg').attributes('aria-label')).toContain(`times ${WEDGES[8]}`)
    expect(w.findAll('g')[0]!.attributes('transform')).toBe(`rotate(${-8 * 15})`)
  })

  it('leaving the table finishes the turn at once', async () => {
    const w = await mountSuspended(SecondWheel)
    const done = (w.vm as unknown as Exposed).play(3)
    w.unmount()
    await expect(done).resolves.toBeUndefined()
  })
})

describe('edges shown for the Second Wheel', () => {
  it('the advisor prices the bets, and says what a split costs', async () => {
    const store = useRouletteStore()
    store.initializeGame({ presetId: 'second-wheel', playerName: 'Ada', bankrollCents: 100_000, selectedChipCents: 100 }, 1)
    const w = await mountSuspended(EvAdvisor)
    expect(w.text()).toContain('2.70–4.50%')
    store.placeBet({ type: 'split', numbers: [7, 8] }, 1000)
    await w.vm.$nextTick()
    expect(w.text()).toContain('(4.50%)')
    expect(w.get('[data-test="split-note"]').text()).toContain('2.70%')
  })

  it('the bet table has its own column of pays', async () => {
    const w = await mountSuspended(BetEvTable)
    await w.findAll('button').find(b => b.text() === 'Second Wheel')!.trigger('click')
    const rows = w.findAll('tbody tr').map(r => r.text().replace(/\s+/g, ' '))
    expect(rows[0]).toMatch(/Straight up ?21:1 × wheel.*2\.70%/)
    expect(rows[1]).toMatch(/Split ?10:1 × wheel.*4\.50%/)
    expect(rows[3]).toMatch(/Corner ?8:1 ?4.*2\.70%/)
    expect(w.text()).not.toContain('every bet carries the same house edge')
  })
})
