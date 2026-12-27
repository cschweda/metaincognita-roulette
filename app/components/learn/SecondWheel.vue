<template>
  <section
    aria-labelledby="learn-second-heading"
    class="rounded-lg border border-neutral-800 bg-neutral-900 p-4 sm:p-6 space-y-5"
  >
    <h2
      id="learn-second-heading"
      class="text-base font-semibold text-neutral-100"
    >
      The Second Wheel
    </h2>
    <div class="space-y-4 text-sm leading-relaxed text-neutral-300">
      <p>
        Many casinos now offer roulette with a bonus attached: a lucky number that pays hundreds
        to one, or a prize wheel above the table. The bonus is real, and so is the bill for it.
        It is paid by cutting what the ordinary wins pay.
      </p>
      <p>
        Our version puts that bargain in plain sight. At the <span class="text-neutral-100">European + Second Wheel</span>
        table, a single number pays <span class="font-mono text-amber-300">{{ BONUS_PAYOUTS.straight }}:1</span> instead of
        {{ PAYOUTS.straight }}:1, and a split pays <span class="font-mono text-amber-300">{{ BONUS_PAYOUTS.split }}:1</span>
        instead of {{ PAYOUTS.split }}:1. When either wins, a second wheel of {{ WEDGES.length }} equal wedges turns, and
        multiplies what you won. Every other bet pays as usual, and doesn't turn it.
      </p>

      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-neutral-800 text-left text-xs text-neutral-400">
              <th class="py-2 pr-3 font-medium">
                Wedge
              </th>
              <th class="py-2 px-3 font-medium text-right">
                Chance
              </th>
              <th class="py-2 px-3 font-medium text-right">
                Number pays
              </th>
              <th class="py-2 pl-3 font-medium text-right">
                Split pays
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="w in WEDGE_COUNTS"
              :key="w.multiplier"
              class="border-b border-neutral-800/60 last:border-0 font-mono"
            >
              <td class="py-2 pr-3 text-neutral-100">
                ×{{ w.multiplier }}
              </td>
              <td class="py-2 px-3 text-right">
                {{ w.wedges }} in {{ WEDGES.length }}
              </td>
              <td class="py-2 px-3 text-right">
                {{ BONUS_PAYOUTS.straight! * w.multiplier }}:1
              </td>
              <td class="py-2 pl-3 text-right">
                {{ BONUS_PAYOUTS.split! * w.multiplier }}:1
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="text-sm font-semibold text-neutral-200 pt-1">
        What the bonus costs
      </h3>
      <p>
        Three wins in four stop on ×1, and pay well under what an ordinary table would have. The
        rare big wedges make up the difference, or part of it. Over time a single number costs
        <span class="font-mono text-neutral-100">{{ edge('straight', [7]) }}%</span>, the same as anywhere on a European
        wheel, and a split costs <span class="font-mono text-rose-300">{{ edge('split', [7, 8]) }}%</span>.
      </p>
      <p>
        That gives you something ordinary roulette never does: a choice with a right answer. At
        any other table, one split and two single chips on the same numbers are the same bet. Here
        the split is the dearer way to buy them. And if you would rather have steady wins than a
        bonus, red, black, dozens and corners are untouched at
        <span class="font-mono text-neutral-100">{{ edge('red', []) }}%</span>. No bet here beats the house.
      </p>

      <h3 class="text-sm font-semibold text-neutral-200 pt-1">
        How real ones do it
      </h3>
      <p>
        The pays and wedges here are our own design, not a copy of any casino's game. The pattern
        is real, though. Rules filed with Nevada's regulator show single numbers cut from 35:1 to
        <a
          :href="`${NEVADA}Lightning%20Roulette%20Double%20Zero.pdf`"
          target="_blank"
          rel="noopener noreferrer"
          class="text-amber-400 hover:text-amber-300 underline underline-offset-2"
        >29:1 or 30:1</a>
        to pay for lucky numbers worth up to 499:1, and another game that cuts
        <a
          :href="`${NEVADA}Mega%20Fire%20Blaze%20Roulette%20Rules%20of%20Play.pdf`"
          target="_blank"
          rel="noopener noreferrer"
          class="text-amber-400 hover:text-amber-300 underline underline-offset-2"
        >every inside bet</a>
        for a bonus round, and leaves the outside bets alone. Those rules don't give the house
        edge. If you meet a bonus game, look first at what a plain win pays.
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { PAYOUTS, type BetType, type Rules } from '~/engine/bets'
import { edgePct } from '~/engine/ev'
import { BONUS_PAYOUTS, WEDGES, WEDGE_COUNTS } from '~/engine/secondWheel'

const NEVADA = 'https://www.gaming.nv.gov/uploadedFiles/gamingnvgov/content/divisions/enforcement/Rules-of-Play/'
const RULES: Rules = { variant: 'single', evenMoney: 'none', secondWheel: true }
const edge = (type: BetType, numbers: number[]): string => edgePct({ type, numbers, stakeCents: 100 }, RULES).toFixed(2)
</script>
