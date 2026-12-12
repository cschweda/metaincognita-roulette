// @vitest-environment nuxt
import { describe, it, expect } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import RouletteWheel from '../../app/components/wheel/RouletteWheel.vue'
import { simulateTrajectory, type SpinTrajectory } from '../../app/engine/physics'
import { mulberry32 } from '../../app/engine/prng'

describe('RouletteWheel', () => {
  it('renders a canvas', async () => {
    const wrapper = await mountSuspended(RouletteWheel, { props: { variant: 'single', reducedMotion: true } })
    expect(wrapper.find('canvas').exists()).toBe(true)
  })
  it('reduced-motion play settles on the pocket the engine landed on', async () => {
    const wrapper = await mountSuspended(RouletteWheel, { props: { variant: 'single', reducedMotion: true } })
    const spin = simulateTrajectory(mulberry32(17), 'single')
    await (wrapper.vm as unknown as { play: (s: SpinTrajectory) => Promise<void> }).play(spin)
    const settled = wrapper.emitted('settled')
    expect(settled).toBeTruthy()
    expect(settled![0]![0]).toBe(spin.pocket)
  })
})
