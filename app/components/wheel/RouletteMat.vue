<template>
  <div class="mat">
    <!-- Top row: zero column + number grid + 2:1 column bets -->
    <div class="mat-top">
      <!-- Zero column -->
      <div class="zero-col">
        <button
          v-for="z in zeros"
          :key="z"
          type="button"
          class="cell cell-green"
          :class="[variant === 'single' ? 'cell-single-zero' : 'cell-double-zero', { covered: isCovered(z), preview: isPreview(z) }]"
          :data-zone="betKey('straight', [z])"
          :aria-label="`Straight up ${z}`"
          @click="place('straight', [z])"
        >
          {{ z }}
          <span
            v-if="stakeOn('straight', [z]) > 0"
            class="chip-badge"
          >{{ formatCents(stakeOn('straight', [z])) }}</span>
        </button>
      </div>

      <!-- Number grid: 12 columns × 3 rows, top row = 3,6,9,...,36 -->
      <div class="num-grid">
        <div
          v-for="(column, c) in grid"
          :key="c"
          class="num-col"
        >
          <button
            v-for="n in column"
            :key="n"
            type="button"
            class="cell"
            :class="[numClass(n), { covered: isCovered(n), preview: isPreview(n) }]"
            :data-zone="betKey('straight', [n])"
            :aria-label="`Straight up ${n}`"
            @click="place('straight', [n])"
          >
            {{ n }}
            <span
              v-if="stakeOn('straight', [n]) > 0"
              class="chip-badge"
            >{{ formatCents(stakeOn('straight', [n])) }}</span>
          </button>
        </div>

        <!-- Inside-combination bet hotspots overlay (on the gap lines between cells).
             The layer is pointer-events:none; only the buttons capture clicks/drops,
             so the straight-up cells underneath stay clickable at their centres. -->
        <div class="line-overlay">
          <button
            v-for="hs in hotspots"
            :key="betKey(hs.type, hs.numbers)"
            type="button"
            class="line-hotspot"
            :class="`line-${hs.type}`"
            :style="{
              left: (hs.cx - hs.w / 2) + 'px',
              top: (hs.cy - hs.h / 2) + 'px',
              width: hs.w + 'px',
              height: hs.h + 'px'
            }"
            :data-zone="betKey(hs.type, hs.numbers)"
            :aria-label="hotspotLabel(hs)"
            @click="place(hs.type, hs.numbers)"
            @mouseenter="previewOn(hs)"
            @mouseleave="previewOff"
          >
            <span
              v-if="stakeOn(hs.type, hs.numbers) > 0"
              class="line-chip"
            >{{ formatCents(stakeOn(hs.type, hs.numbers)) }}</span>
          </button>
        </div>
      </div>

      <!-- 2:1 column bets, top → bottom -->
      <div class="col-bets">
        <button
          v-for="zone in COLUMN_ZONES"
          :key="zone.aria"
          type="button"
          class="cell cell-col"
          :data-zone="betKey(zone.type, zone.numbers)"
          :aria-label="zone.aria"
          @click="place(zone.type, zone.numbers)"
        >
          {{ zone.label }}
          <span
            v-if="stakeOn(zone.type, zone.numbers) > 0"
            class="chip-badge"
          >{{ formatCents(stakeOn(zone.type, zone.numbers)) }}</span>
        </button>
      </div>
    </div>

    <!-- Outside rows: dozens, then the even-money bets -->
    <div
      v-for="row in OUTSIDE_ROWS"
      :key="row.name"
      class="out-row"
      :class="row.name"
    >
      <button
        v-for="zone in row.zones"
        :key="zone.aria"
        type="button"
        class="cell cell-out"
        :class="zone.cls"
        :data-zone="betKey(zone.type, zone.numbers)"
        :aria-label="zone.aria"
        @click="place(zone.type, zone.numbers)"
      >
        {{ zone.label }}
        <span
          v-if="stakeOn(zone.type, zone.numbers) > 0"
          class="chip-badge"
        >{{ formatCents(stakeOn(zone.type, zone.numbers)) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { colorOf, type Pocket, type Variant } from '~/engine/wheel'
import { COLUMNS, DOZENS, betKey, coverage, type Bet, type BetType } from '~/engine/bets'
import { formatCents } from '~/utils/format'
import { betLabel } from '~/utils/betLabel'
import { lineBetHotspots, numAt, type Hotspot } from '~/utils/matLineBets'

const props = defineProps<{
  variant: Variant
  bets: Bet[]
}>()

const emit = defineEmits<{
  place: [descriptor: { type: BetType, numbers: Pocket[] }]
}>()

interface Zone { type: BetType, numbers: Pocket[], label: string, aria: string, cls?: string }

// The layout's outside bets, as data. Columns run top → bottom on the felt.
const COLUMN_ZONES: Zone[] = [
  { type: 'column', numbers: COLUMNS[2]!, label: '2:1', aria: 'Top column' },
  { type: 'column', numbers: COLUMNS[1]!, label: '2:1', aria: 'Middle column' },
  { type: 'column', numbers: COLUMNS[0]!, label: '2:1', aria: 'Bottom column' }
]
const OUTSIDE_ROWS: { name: string, zones: Zone[] }[] = [
  {
    name: 'dozens-row',
    zones: [
      { type: 'dozen', numbers: DOZENS[0]!, label: '1st 12', aria: 'First dozen' },
      { type: 'dozen', numbers: DOZENS[1]!, label: '2nd 12', aria: 'Second dozen' },
      { type: 'dozen', numbers: DOZENS[2]!, label: '3rd 12', aria: 'Third dozen' }
    ]
  },
  {
    name: 'even-row',
    zones: [
      { type: 'low', numbers: [], label: '1 to 18', aria: '1 to 18' },
      { type: 'even', numbers: [], label: 'EVEN', aria: 'Even' },
      { type: 'red', numbers: [], label: 'RED', aria: 'Red', cls: 'cell-red-out' },
      { type: 'black', numbers: [], label: 'BLACK', aria: 'Black', cls: 'cell-black-out' },
      { type: 'odd', numbers: [], label: 'ODD', aria: 'Odd' },
      { type: 'high', numbers: [], label: '19 to 36', aria: '19 to 36' }
    ]
  }
]

// 12 columns of three numbers, top row first (3, 2, 1 / 6, 5, 4 / …).
const grid: number[][] = Array.from({ length: 12 }, (_, c) => [0, 1, 2].map(i => numAt(c, i)))

const zeros = computed<Pocket[]>(() => (props.variant === 'double' ? [0, '00'] : [0]))

// Stake per layout position, keyed once per render instead of searched per cell.
const stakes = computed(() => new Map(props.bets.map(b => [betKey(b.type, b.numbers), b.stakeCents])))
function stakeOn(type: BetType, numbers: Pocket[]): number {
  return stakes.value.get(betKey(type, numbers)) ?? 0
}

function place(type: BetType, numbers: Pocket[]): void {
  emit('place', { type, numbers })
}

function numClass(n: number): string {
  return `cell-${colorOf(n)}`
}

// Union of every pocket the current bets cover — so the mat lights up what's in play.
const coveredPockets = computed(() => {
  const s = new Set<string>()
  for (const bet of props.bets) {
    for (const p of coverage(bet)) s.add(String(p))
  }
  return s
})
function isCovered(n: Pocket): boolean {
  return coveredPockets.value.has(String(n))
}

// Inside-combination bet hotspots (splits, streets, corners, six-lines, First Five)
// that sit on the gap lines between the number cells. Pure geometry from matLineBets.
const hotspots = computed<Hotspot[]>(() => lineBetHotspots(props.variant))

function hotspotLabel(hs: Hotspot): string {
  return betLabel({ type: hs.type, numbers: hs.numbers, stakeCents: 0 })
}

// Preview-light the cells a hotspot would cover while it's hovered.
const hoverNumbers = ref<Set<string>>(new Set())
function previewOn(hs: Hotspot): void {
  hoverNumbers.value = new Set(hs.numbers.map(String))
}
function previewOff(): void {
  hoverNumbers.value = new Set()
}
function isPreview(n: Pocket): boolean {
  return hoverNumbers.value.has(String(n))
}
</script>

<style scoped>
.mat {
  display: inline-block;
  background: var(--felt);
  border: 6px solid var(--walnut, #3a2417);
  border-radius: 10px;
  padding: 12px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
  min-width: 520px;
  font-family: var(--font-mono, 'Fira Code', monospace);
}

.mat-top {
  display: flex;
  gap: 3px;
  align-items: stretch;
}

/* Zero column */
.zero-col {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

/* Number grid */
.num-grid {
  display: grid;
  grid-auto-flow: column;
  gap: 3px;
  position: relative;
}

/* Inside-combination bet hotspot overlay — sits on top of the cells, but only the
   hotspot buttons themselves capture pointer events (the layer passes them through). */
.line-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 6;
}

.line-hotspot {
  position: absolute;
  pointer-events: auto;
  background: transparent;
  border: 0;
  border-radius: 3px;
  padding: 0;
  cursor: pointer;
  transition: background 0.1s, box-shadow 0.1s;
}

.line-hotspot:hover {
  background: rgba(212, 168, 71, 0.3);
  box-shadow: inset 0 0 0 1px var(--gold, #d4a847);
}

.line-hotspot:focus-visible {
  outline: 2px solid var(--gold, #d4a847);
  outline-offset: 0;
  background: rgba(212, 168, 71, 0.2);
}

/* Chip badge for a placed inside-combination bet (mirrors .chip-badge, centred). */
.line-chip {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: var(--gold, #d4a847);
  color: #1a0a00;
  font-size: 9px;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 999px;
  pointer-events: none;
  line-height: 1.4;
  white-space: nowrap;
  z-index: 7;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}

.num-col {
  display: grid;
  gap: 3px;
}

/* 2:1 column bets */
.col-bets {
  display: grid;
  gap: 3px;
}

/* Outside rows */
.out-row {
  display: grid;
  gap: 3px;
  margin-top: 3px;
}

.dozens-row {
  grid-template-columns: repeat(3, 1fr);
  margin-left: 49px;
}

.even-row {
  grid-template-columns: repeat(6, 1fr);
  margin-left: 49px;
}

/* Base cell */
.cell {
  width: 42px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.28);
  font-weight: 700;
  font-size: 14px;
  color: #fff;
  cursor: pointer;
  position: relative;
  border-radius: 2px;
  transition: opacity 0.1s, outline-offset 0.1s;
  outline: none;
}

.cell:hover {
  outline: 2px solid var(--gold, #d4a847);
  outline-offset: -2px;
  z-index: 3;
}

.cell:focus-visible {
  outline: 3px solid var(--gold, #d4a847);
  outline-offset: -3px;
  z-index: 4;
}

/* A covered number — lit up to show it's part of a live bet */
.cell.covered {
  box-shadow: inset 0 0 0 2px var(--gold, #d4a847), 0 0 7px rgba(212, 168, 71, 0.45);
  z-index: 2;
}

/* Preview outline — the cells a hovered hotspot would cover (lighter than .covered). */
.cell.preview {
  box-shadow: inset 0 0 0 1px rgba(212, 168, 71, 0.7);
  z-index: 2;
}

/* Number cell colors */
.cell-red {
  background: var(--chip-red, #c1272d);
}

.cell-black {
  background: #1c1c1c;
}

.cell-green {
  background: var(--chip-green, #1b7a43);
  width: auto;
  padding: 0 8px;
}

/* Single-zero takes full height of 3 number rows + 2 gaps */
.cell-single-zero {
  height: calc(3 * 34px + 2 * 3px);
}

/* Double-zero: 0 and 00 split the height of the three number rows evenly */
.cell-double-zero {
  flex: 1;
  height: auto;
}

/* 2:1 column bets */
.cell-col {
  background: #0c4f2e;
  font-size: 12px;
  font-weight: 600;
  height: 34px;
  width: 42px;
}

/* Outside bets (dozens, even-money) */
.cell-out {
  background: #0c4f2e;
  border: 1px solid rgba(255, 255, 255, 0.32);
  font-size: 12.5px;
  font-weight: 600;
  width: auto;
  height: auto;
  min-height: 48px;
  padding: 10px 12px;
  line-height: 1.25;
  text-align: center;
}

.cell-red-out {
  background: var(--chip-red, #c1272d);
}

.cell-black-out {
  background: #1c1c1c;
}

/* Chip badge overlay */
.chip-badge {
  position: absolute;
  top: -8px;
  right: -8px;
  background: var(--gold, #d4a847);
  color: #1a0a00;
  font-size: 9px;
  font-weight: 800;
  padding: 1px 4px;
  border-radius: 999px;
  pointer-events: none;
  line-height: 1.4;
  white-space: nowrap;
  z-index: 5;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}
</style>
