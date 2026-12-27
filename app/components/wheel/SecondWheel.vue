<!-- The second wheel: 24 equal wedges under a fixed brass pointer. It shows a
     wedge the engine has already drawn; nothing is decided here. It stays still
     unless a single number or a split has won. -->
<template>
  <svg
    ref="svgRef"
    :width="size"
    :height="size"
    viewBox="-100 -100 200 200"
    role="img"
    :aria-label="label"
    data-test="second-wheel"
  >
    <defs>
      <linearGradient
        id="sw-rim"
        x1="0"
        y1="0"
        x2="0"
        y2="1"
      >
        <stop
          offset="0"
          stop-color="#7a5232"
        />
        <stop
          offset="1"
          stop-color="#3d2713"
        />
      </linearGradient>
      <radialGradient
        id="sw-hub"
        cx="0.4"
        cy="0.35"
        r="0.8"
      >
        <stop
          offset="0"
          stop-color="#e8e2cf"
        />
        <stop
          offset="0.45"
          stop-color="#b9a06a"
        />
        <stop
          offset="1"
          stop-color="#6b5226"
        />
      </radialGradient>
    </defs>
    <circle
      r="98"
      fill="url(#sw-rim)"
    />
    <circle
      r="87"
      fill="#161616"
    />
    <g
      :transform="`rotate(${turn})`"
    >
      <g
        v-for="(m, i) in WEDGES"
        :key="i"
        :transform="`rotate(${i * STEP})`"
      >
        <path
          :d="WEDGE_PATH"
          :fill="FILL[m] ?? (i % 2 ? '#0a5c36' : '#074a2b')"
          stroke="#d4a847"
          stroke-opacity="0.6"
          stroke-width="0.7"
        />
        <text
          y="-68"
          text-anchor="middle"
          dominant-baseline="central"
          :fill="m === 8 ? '#1a1206' : '#f5f0e1'"
          :font-size="m === 1 ? 9 : 14"
          font-weight="700"
          font-family="'Fira Code', monospace"
        >{{ m }}</text>
      </g>
    </g>
    <circle
      r="31"
      fill="url(#sw-hub)"
    />
    <circle
      r="24"
      fill="#2a1c0c"
    />
    <text
      text-anchor="middle"
      dominant-baseline="central"
      fill="#f5f0e1"
      font-size="19"
      font-weight="700"
      font-family="'Fira Code', monospace"
    >{{ shown === null ? '×' : `×${multiplierOf(shown)}` }}</text>
    <path
      d="M-7 -99 H7 L0 -80 Z"
      fill="#e8cf8a"
      stroke="#3d2713"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { WEDGES, multiplierOf } from '~/engine/secondWheel'

const props = withDefaults(defineProps<{
  size?: number
  speed?: 'realistic' | 'quick'
  /** The wedge it last stopped on, to rest there after a reload. */
  resting?: number | null
}>(), { size: 170, speed: 'realistic', resting: null })
const emit = defineEmits<{ /** a wedge goes past the pointer */ tick: [] }>()

const STEP = 360 / WEDGES.length
const HALF = (STEP / 2) * Math.PI / 180
const at = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(3)} ${(-r * Math.cos(a)).toFixed(3)}`
const WEDGE_PATH = `M${at(31, -HALF)} L${at(86, -HALF)} A86 86 0 0 1 ${at(86, HALF)} L${at(31, HALF)} Z`
const FILL: Record<number, string> = { 8: '#d4a847', 5: '#a5232b', 3: '#26406e', 2: '#5c3a1e' }
const SECONDS = { realistic: 4.6, quick: 1.6 } as const
const TURNS = { realistic: 4, quick: 2 } as const

/** Degrees clockwise. Wedge `i` is under the pointer at `-i * STEP`. */
const turn = ref(-(props.resting ?? 1) * STEP) // new, it rests on a ×1
/** The wedge it has stopped on; null while turning, or before it ever has. */
const shown = ref<number | null>(props.resting)
const turning = ref(false)
const svgRef = ref<SVGSVGElement | null>(null)
const label = computed(() => {
  if (turning.value) return 'Second wheel, turning'
  return shown.value === null ? 'Second wheel, at rest' : `Second wheel, stopped on times ${multiplierOf(shown.value)}`
})

let raf = 0
let finishNow: (() => void) | null = null

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** Turn, slow down and stop on `wedge`. Resolves when it is at rest. */
function play(wedge: number): Promise<void> {
  if (turning.value) return Promise.resolve()
  return new Promise((resolve) => {
    const from = turn.value % 360
    const rest = (((-wedge * STEP - from) % 360) + 360) % 360
    const travel = rest + 360 * TURNS[props.speed]
    const finish = (): void => {
      cancelAnimationFrame(raf)
      finishNow = null
      turn.value = -wedge * STEP
      shown.value = wedge
      turning.value = false
      resolve()
    }
    if (reducedMotion()) {
      finish()
      return
    }
    // On a phone the layout may have scrolled it off the screen.
    svgRef.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    turning.value = true
    shown.value = null
    finishNow = finish
    const began = performance.now()
    let passed = 0
    const frame = (now: number): void => {
      const t = Math.max(0, (now - began) / 1000 / SECONDS[props.speed])
      if (t >= 1) {
        finish()
        return
      }
      // Friction: it slows evenly to a stop.
      const gone = travel * (1 - (1 - t) ** 2)
      turn.value = from + gone
      const wedges = Math.floor(gone / STEP)
      if (wedges > passed) {
        passed = wedges
        emit('tick')
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  })
}

/** Forget the last result, when new bets go down. */
function clear(): void {
  if (!turning.value) shown.value = null
}

defineExpose({ play, clear })
// Leaving the table must not hold up the round: it is already decided.
onUnmounted(() => finishNow?.())
</script>
