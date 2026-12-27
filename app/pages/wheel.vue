<template>
  <div class="flex-1 flex flex-col min-h-0">
    <div
      v-if="store.storageWarning"
      class="bg-amber-500/15 text-amber-300 text-xs px-3 py-1 text-center"
    >
      Storage is full — playing in memory only; this session won't be saved.
    </div>
    <header class="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2 border-b border-neutral-800">
      <div class="text-sm text-neutral-300 flex-1 min-w-0 truncate">
        {{ store.playerName }}
      </div>
      <div class="flex items-center gap-2 sm:gap-3 shrink-0">
        <span
          class="font-mono text-base sm:text-lg"
          :style="{ color: 'var(--cream)' }"
        >
          {{ formatCents(store.bankrollCents) }}
        </span>
        <MiniSparkline class="hidden sm:block" />
        <span
          class="result-pill"
          :class="'tone-' + resultTone"
          :aria-live="resultTone === 'none' ? 'off' : 'polite'"
        >{{ resultText }}</span>
      </div>
      <div class="flex-1 min-w-0 flex items-center justify-end gap-2">
        <span
          v-if="store.wheelBiased"
          class="biased-badge shrink-0"
          title="The Lab applied a biased wheel at this table — worn frets make some pockets come up more than others, so the published edge no longer applies. Restore a true wheel in the Lab."
        >
          <UIcon
            name="i-lucide-triangle-alert"
            class="w-3 h-3"
          />
          <span class="hidden sm:inline">Biased wheel</span>
        </span>
        <span class="text-xs text-neutral-400 truncate min-w-0"><span class="hidden sm:inline">{{ store.preset.label }} · </span><span
          class="font-mono text-primary-400"
          :class="{ 'max-[359px]:hidden': store.secondWheel }"
        >{{ edgeText(store.preset) }}</span></span>
        <button
          type="button"
          class="speed-toggle shrink-0"
          :aria-label="`Spin speed: ${store.spinSpeed === 'quick' ? 'Quick' : 'Realistic'} — click to switch`"
          :title="`Spin speed: ${store.spinSpeed === 'quick' ? 'Quick' : 'Realistic'} — click to switch`"
          @click="onToggleSpeed"
        >
          <UIcon
            name="i-lucide-timer"
            class="w-3.5 h-3.5"
          />
          <span class="hidden sm:inline">{{ store.spinSpeed === 'quick' ? 'Quick' : 'Realistic' }}</span>
        </button>
      </div>
    </header>
    <div
      class="flex-1 flex flex-col gap-4 p-4 overflow-auto"
      :style="{ background: 'var(--felt-dark)' }"
    >
      <!-- Top: the wheel and the betting layout, aligned to the top -->
      <div class="flex flex-col lg:flex-row items-center lg:items-start lg:justify-center gap-6">
        <!-- Left: the wheel + result -->
        <div class="flex flex-col items-center gap-3 shrink-0 w-full lg:w-auto">
          <RouletteWheel
            ref="wheelRef"
            :variant="store.variant"
            :size="wheelSize"
            :speed="store.spinSpeed"
            @frame="onFrame"
            @settled="onSettled"
          />
          <div
            v-if="store.secondWheel"
            class="flex items-center gap-4"
          >
            <SecondWheel
              ref="secondRef"
              :size="150"
              :speed="store.spinSpeed"
              :resting="store.lastRoundResult?.wedge ?? null"
              @tick="onTick"
            />
            <p
              class="w-[150px] text-[13px] leading-snug"
              :style="{ color: 'var(--cream)' }"
              role="status"
              data-test="second-status"
            >
              {{ secondStatus }}
            </p>
          </div>
          <ResultBadge
            :latest="store.revealPocket"
            :history="historyPockets"
          />
        </div>

        <!-- Right: the betting layout -->
        <div class="flex flex-col items-center gap-4 w-full lg:max-w-[700px] min-w-0">
          <!-- The betting mat has a fixed pixel geometry (its inside-bet hotspots
               are computed from constant cell sizes), so rather than resizing it
               we measure the available width and scale-to-fit. transform: scale
               keeps the hotspot geometry and click/drag hit-testing intact. -->
          <div
            ref="matFit"
            class="w-full flex justify-center"
          >
            <div
              class="relative"
              :style="{ width: matScaledWidth + 'px', height: matScaledHeight + 'px' }"
            >
              <div
                ref="matNatural"
                class="absolute top-0 left-0 origin-top-left"
                :style="{ transform: `scale(${matScale})` }"
              >
                <RouletteMat
                  :variant="store.variant"
                  :bets="store.bets"
                  @place="onPlace"
                />
              </div>
            </div>
          </div>
          <ChipTray
            :selected="store.selectedChipCents"
            :chips="store.tableChips"
            :max-cents="store.bankrollCents"
            @select="store.setSelectedChip"
            @dragstart="(p) => dragStart(p.cents, p.ev)"
          />
          <div class="flex items-center justify-center gap-5">
            <BetControls
              :spinning="store.phase === 'spinning'"
              :total-staked="store.totalStakedCents"
              :can-repeat="store.lastRoundBets.length > 0"
              @spin="spin"
              @clear="onClear"
              @repeat="onRepeat"
            />
            <div class="flex flex-col items-center gap-1">
              <span class="text-[10px] uppercase tracking-wide text-neutral-400">Your stack</span>
              <BankrollStack
                :bankroll-cents="store.bankrollCents"
                :starting-cents="store.buyInCents"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom: session + expected-value dashboard, side by side -->
      <div class="flex flex-col sm:flex-row gap-3 w-full max-w-5xl mx-auto">
        <StatsPanel class="flex-1 min-w-0" />
        <EvAdvisor class="flex-1 min-w-0" />
        <ResultBreakdown class="flex-1 min-w-0" />
      </div>
    </div>
    <div
      v-if="dragActive"
      class="fixed z-50 pointer-events-none w-10 h-10 -ml-5 -mt-5 rounded-full border-2 border-white/70 flex items-center justify-center text-xs font-bold text-white shadow-lg"
      :style="{ left: dragX + 'px', top: dragY + 'px', background: 'var(--chip-red)' }"
    >
      {{ formatCents(dragChipCents) }}
    </div>

    <UModal
      v-model:open="showBroke"
      title="You're out of chips"
      :ui="{ footer: 'justify-end gap-2' }"
    >
      <template #body>
        <p class="text-sm text-neutral-300">
          <template v-if="store.bankrollCents === 0">
            Your bankroll is empty
          </template>
          <template v-else>
            You have <span class="font-mono">{{ formatCents(store.bankrollCents) }}</span> left — less than this table's
            {{ formatCents(store.stake.minBetCents) }} minimum
          </template>
          — {{ store.sessionStats.netCents < 0 ? 'down' : 'up' }}
          <span
            class="font-mono"
            :class="store.sessionStats.netCents < 0 ? 'text-rose-400' : 'text-emerald-400'"
          >{{ formatCents(Math.abs(store.sessionStats.netCents)) }}</span>
          over {{ store.sessionStats.spins }} spins. What would you like to do?
        </p>
      </template>
      <template #footer>
        <UButton
          variant="ghost"
          color="neutral"
          @click="onSaveSession"
        >
          Save session
        </UButton>
        <UButton
          variant="outline"
          color="neutral"
          @click="onNewSession"
        >
          New session
        </UButton>
        <UButton
          color="primary"
          @click="onBuyMoreChips"
        >
          Buy more chips (+{{ formatCents(store.buyInCents) }})
        </UButton>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouletteStore, type BetDescriptor } from '~/stores/roulette'
import { useFitScale } from '~/composables/useFitScale'
import { formatCents } from '~/utils/format'
import { edgeText } from '~~/roulette.config'
import { BONUS_PAYOUTS, WEDGES, multiplierOf } from '~/engine/secondWheel'
import SecondWheel from '~/components/wheel/SecondWheel.vue'
import { downloadSessionCsv } from '~/utils/sessionCsv'
import { betLabel } from '~/utils/betLabel'
import type { SpinTrajectory } from '~/engine/physics'
import RouletteWheel from '~/components/wheel/RouletteWheel.vue'
import ResultBadge from '~/components/wheel/ResultBadge.vue'
import RouletteMat from '~/components/wheel/RouletteMat.vue'
import ChipTray from '~/components/wheel/ChipTray.vue'
import BetControls from '~/components/wheel/BetControls.vue'
import StatsPanel from '~/components/wheel/StatsPanel.vue'
import ResultBreakdown from '~/components/wheel/ResultBreakdown.vue'
import BankrollStack from '~/components/wheel/BankrollStack.vue'
import EvAdvisor from '~/components/wheel/EvAdvisor.vue'

const store = useRouletteStore()
const { onFrame, onSettled, onTick } = useWheelSound()
const { dragging: dragActive, chipCents: dragChipCents, x: dragX, y: dragY, start: dragStart } = useChipDrag(placeChip)
const wheelRef = ref<{ play: (spin: SpinTrajectory) => Promise<void> } | null>(null)
const secondRef = ref<{ play: (wedge: number) => Promise<void>, clear: () => void } | null>(null)
const secondTurning = ref<number | '00' | null>(null)
const secondStatus = computed(() => {
  if (secondTurning.value !== null) return `${secondTurning.value} wins. The second wheel decides how much.`
  const last = store.lastRoundResult
  if (last && last.wedge !== null) return `${last.pocket} won, and the second wheel stopped on ×${multiplierOf(last.wedge)}.`
  return `Single numbers pay ${BONUS_PAYOUTS.straight}:1 and splits ${BONUS_PAYOUTS.split}:1. If one wins, this wheel multiplies it by 1 to ${Math.max(...WEDGES)}.`
})
const historyPockets = computed(() => store.spinHistory.map(s => s.pocket))
const lastNet = ref<number | null>(null)

// Responsive play surface ─────────────────────────────────────────────────────
// Track the viewport width so the (canvas) wheel can shrink on narrow screens.
// The RouletteWheel scales all of its geometry by `size`, so this is safe.
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1280)
function onViewportResize(): void {
  viewportWidth.value = window.innerWidth
}
const wheelSize = computed(() => Math.round(Math.max(store.secondWheel ? 270 : 300, Math.min(store.secondWheel ? 320 : 380, viewportWidth.value - 48))))

// Scale-to-fit for the betting mat: the mat has a fixed pixel geometry (its
// inside-bet hotspots are computed from constant cell sizes), so instead of
// resizing it we measure the available width and apply transform: scale.
const matFit = ref<HTMLElement | null>(null)
const matNatural = ref<HTMLElement | null>(null)
const { scale: matScale, naturalWidth: matNaturalWidth, naturalHeight: matNaturalHeight } = useFitScale(matFit, matNatural)
const matScaledWidth = computed(() => Math.round(matNaturalWidth.value * matScale.value))
const matScaledHeight = computed(() => Math.round(matNaturalHeight.value * matScale.value))

const resultTone = computed<'none' | 'win' | 'loss' | 'neutral'>(() => {
  if (lastNet.value === null || store.phase === 'spinning') return 'none'
  if (lastNet.value > 0) return 'win'
  if (lastNet.value < 0) return 'loss'
  return 'neutral'
})
const resultText = computed(() => {
  if (resultTone.value === 'none') return ''
  if (resultTone.value === 'win') return 'Won ' + formatCents(lastNet.value!)
  if (resultTone.value === 'loss') return 'Lost ' + formatCents(-lastNet.value!)
  return 'No win'
})

// Out of action — nothing on the layout and less than the smallest chip left
// (not only an exact $0: half-back rules can strand a few cents).
const showBroke = ref(false)
watch(() => store.isBroke, (broke) => {
  if (broke) showBroke.value = true
}, { immediate: true })

function onBuyMoreChips() {
  store.rebuy()
  showBroke.value = false
  store.showFlash('Bought in for ' + formatCents(store.buyInCents), 'info')
}
function onNewSession() {
  store.clearSession()
  showBroke.value = false
  navigateTo('/')
}
function onSaveSession() {
  downloadSessionCsv(store.sessionLog)
  showBroke.value = false
  navigateTo('/history')
}

onMounted(() => {
  window.addEventListener('resize', onViewportResize)
  onViewportResize()
  if (store.phase === 'setup') navigateTo('/')
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onViewportResize)
})

function placeChip(descriptor: BetDescriptor, cents: number) {
  const refusal = store.checkBet(descriptor, cents)
  if (refusal !== null) {
    store.showFlash(refusal)
    return
  }
  lastNet.value = null
  secondRef.value?.clear()
  store.placeBet(descriptor, cents)
  store.showFlash('Placed ' + formatCents(cents) + ' on ' + betLabel({ ...descriptor, stakeCents: cents }), 'info')
}

function onPlace(descriptor: BetDescriptor) {
  placeChip(descriptor, store.selectedChipCents)
}

function onRepeat() {
  if (store.repeatLastBet()) {
    lastNet.value = null
    secondRef.value?.clear()
    store.showFlash('Repeated your last bet', 'info')
  } else {
    store.showFlash('Can\'t repeat that bet — check your bankroll and the table maximum.')
  }
}

function onClear() {
  if (store.totalStakedCents === 0) return
  store.clearBets()
  store.showFlash('Bets cleared', 'info')
}

function onToggleSpeed() {
  const next = store.spinSpeed === 'quick' ? 'realistic' : 'quick'
  store.setSpinSpeed(next)
  store.showFlash(next === 'quick' ? 'Quick spin' : 'Realistic spin', 'info')
}

async function spin() {
  if (store.phase !== 'betting') return
  if (store.totalStakedCents === 0) {
    store.showFlash('Place a bet before spinning.')
    return
  }
  if (!wheelRef.value) return
  // The round is decided and saved here; the wheel only replays it.
  const result = store.computeSpin()
  if (result.spin) await wheelRef.value.play(result.spin)
  if (result.wedge !== null && secondRef.value) {
    secondTurning.value = result.pocket
    await secondRef.value.play(result.wedge)
    secondTurning.value = null
  }
  store.commitSpin(result)
  const net = result.netCents
  lastNet.value = net
  if (net > 0) {
    store.showFlash('Won ' + formatCents(net) + (result.wedge === null ? '' : ` with ×${multiplierOf(result.wedge)}`), 'win', 3500)
  } else if (net < 0) {
    store.showFlash('Lost ' + formatCents(-net), 'loss', 3500)
  } else {
    store.showFlash('No win this spin', 'neutral', 3500)
  }
}
</script>

<style scoped>
.result-pill {
  min-width: 104px;
  text-align: center;
  font-family: var(--font-mono, 'Fira Code', monospace);
  font-weight: 700;
  font-size: 14px;
  letter-spacing: 0.02em;
  padding: 3px 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  white-space: nowrap;
  transition: background 0.2s, color 0.2s, border-color 0.2s;
}

.result-pill.tone-none {
  background: transparent;
  color: transparent;
  border-color: transparent;
}

.result-pill.tone-win {
  background: rgba(34, 197, 94, 0.16);
  color: #4ade80;
  border-color: rgba(34, 197, 94, 0.35);
}

.result-pill.tone-loss {
  background: rgba(244, 63, 94, 0.14);
  color: #fb7185;
  border-color: rgba(244, 63, 94, 0.35);
}

.result-pill.tone-neutral {
  background: rgba(148, 163, 184, 0.12);
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.25);
}

.biased-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  color: #fb7185;
  border: 1px solid rgba(244, 63, 94, 0.45);
  background: rgba(244, 63, 94, 0.12);
  border-radius: 999px;
  padding: 2px 8px;
  white-space: nowrap;
}

.speed-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--gold, #d4a847);
  border: 1px solid rgba(212, 168, 71, 0.4);
  border-radius: 999px;
  padding: 2px 8px;
  white-space: nowrap;
  background: transparent;
  cursor: pointer;
  transition: background 0.15s;
}

.speed-toggle:hover {
  background: rgba(212, 168, 71, 0.1);
}

/* On the smallest screens, let the result pill shrink so the header fits on
   one line (it still reserves a little space to avoid layout shift). */
@media (max-width: 639px) {
  .result-pill {
    min-width: 0;
    font-size: 12px;
    padding: 3px 8px;
  }
}
</style>
