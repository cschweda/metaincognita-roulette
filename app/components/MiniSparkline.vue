<template>
  <svg
    :viewBox="`0 0 ${W} ${H}`"
    :width="W"
    :height="H"
    preserveAspectRatio="none"
    role="img"
    :aria-label="ariaLabel"
    class="shrink-0"
  >
    <polyline
      v-if="points"
      :points="points"
      fill="none"
      :stroke="up ? '#34d399' : '#fb7185'"
      stroke-width="1.5"
      stroke-linejoin="round"
      stroke-linecap="round"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouletteStore } from '~/stores/roulette'
import { sparkPoints, toPolyline, trendingUp } from '~/utils/sparkline'

const store = useRouletteStore()
const W = 60
const H = 18

const up = computed(() => trendingUp(store.bankrollHistory))

const points = computed(() => {
  const pts = sparkPoints(store.bankrollHistory, W, H, 1.5)
  return pts ? toPolyline(pts) : null
})

const ariaLabel = computed(() =>
  store.bankrollHistory.length < 2
    ? 'Session bankroll trend'
    : `Session bankroll trend, ${up.value ? 'up' : 'down'}`
)
</script>
