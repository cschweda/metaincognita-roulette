<script setup lang="ts">
import { version } from '~~/package.json'

const route = useRoute()
const router = useRouter()
const store = useRouletteStore()
useCasinoSound()

const NAV = [
  { to: '/history', label: 'History', icon: 'i-lucide-scroll-text' },
  { to: '/analysis', label: 'Analysis', icon: 'i-lucide-chart-no-axes-combined' },
  { to: '/learn', label: 'Learn', icon: 'i-lucide-graduation-cap' },
  { to: '/lab', label: 'Lab', icon: 'i-lucide-flask-conical' },
  { to: '/drills', label: 'Drills', icon: 'i-lucide-target' }
] as const

const isSetup = computed(() => route.path === '/')
const isWheel = computed(() => route.path === '/wheel')

// Back is never destructive: the session autosaves on every mutation, and the
// setup page offers Resume/Discard for an existing one.
function handleBack() {
  if (isWheel.value) router.push('/')
  else router.back()
}

const hasActiveSession = computed(() => store.phase !== 'setup')
</script>

<template>
  <div class="h-screen bg-neutral-950 flex flex-col overflow-hidden">
    <!-- Top status bar -->
    <nav class="h-9 flex items-center justify-between px-3 bg-neutral-900 border-b border-neutral-800 shrink-0 z-50">
      <div class="flex items-center gap-2">
        <!-- Out of the trainer entirely, on every route. Distinct from the Back
             button beside it, which only moves around inside this app. -->
        <AppHubLink />
        <span
          class="h-4 w-px bg-neutral-800"
          aria-hidden="true"
        />
        <button
          v-if="!isSetup"
          class="flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-200 transition-colors"
          @click="handleBack"
        >
          <UIcon
            name="i-lucide-arrow-left"
            class="w-3.5 h-3.5"
          />
          <span>Back</span>
        </button>
        <span
          v-else
          class="text-xs text-neutral-400 select-none"
        >
          <span class="text-amber-400">Roulette</span> Trainer
        </span>
      </div>
      <div class="flex items-center gap-2 sm:gap-3">
        <div
          v-if="hasActiveSession && !isWheel"
          class="flex items-center gap-1"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <!-- Below 640px the bar has to give something up to seat the hub exit,
               and the exit never degrades — prominence is the point of it.
               sr-only, not hidden: the status stays in the a11y tree, and the
               pulsing dot still carries it visually. -->
          <span class="text-[10px] text-neutral-400 max-sm:sr-only">Session active</span>
        </div>
        <SoundSwitches />
      </div>
    </nav>

    <!-- Page content -->
    <main class="flex-1 flex flex-col min-h-0">
      <slot />
    </main>

    <!-- Bottom status bar -->
    <nav class="h-9 flex items-center justify-between px-3 bg-neutral-900 border-t border-neutral-800 shrink-0 z-50">
      <div class="flex items-center gap-3 sm:gap-4">
        <NuxtLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="flex items-center gap-1.5 text-xs transition-colors p-1 -m-1 sm:p-0 sm:m-0 rounded"
          :class="route.path === item.to
            ? 'text-amber-400'
            : 'text-neutral-400 hover:text-neutral-200'"
          :aria-label="item.label"
          :aria-current="route.path === item.to ? 'page' : undefined"
          :title="item.label"
        >
          <UIcon
            :name="item.icon"
            class="w-4 h-4 sm:w-3.5 sm:h-3.5"
          />
          <span class="hidden sm:inline">{{ item.label }}</span>
        </NuxtLink>
      </div>
      <div class="flex items-center gap-2">
        <span class="hidden sm:inline text-[10px] text-neutral-400">v{{ version }}</span>
        <a
          href="https://github.com/cschweda/metaincognita-roulette"
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-200 transition-colors p-1 -m-1 sm:p-0 sm:m-0 rounded"
          aria-label="GitHub repository"
          title="GitHub repository"
        >
          <UIcon
            name="i-simple-icons-github"
            class="w-4 h-4 sm:w-3.5 sm:h-3.5"
          />
          <span class="hidden sm:inline">GitHub</span>
        </a>
      </div>
    </nav>

    <FlashToast />
  </div>
</template>
