import { useRouletteStore } from '~/stores/roulette'

// Restore the saved session once, before any page renders, so every route sees
// the same store and a spin that was interrupted by a reload is settled first.
export default defineNuxtPlugin((nuxtApp) => {
  const store = useRouletteStore(nuxtApp.$pinia as Parameters<typeof useRouletteStore>[0])
  if (store.phase === 'setup') store.loadFromLocalStorage()
})
