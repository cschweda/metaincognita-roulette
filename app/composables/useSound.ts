import { initCasinoAudio, play, setOnFloor, startLoop, type LoopHandle } from '~/utils/casinoAudio'
import type { SpinFrame } from '~/engine/physics'

/** For the layout: starts the audio, and puts the crowd on the setup page and at the wheel. */
export function useCasinoSound() {
  const route = useRoute()
  let undo = () => {}
  onMounted(() => {
    undo = initCasinoAudio()
  })
  watch(() => route.path, path => setOnFloor(path === '/' || path === '/wheel'), { immediate: true })
  onBeforeUnmount(() => {
    undo()
    setOnFloor(false)
  })
}

/** A spin that wins this many times what was staked gets the big fanfare. */
const BIG_WIN = 5

/**
 * For the wheel page: every game sound. Chips and results are heard by watching
 * the store, so they play when the screen changes; the ball is heard by
 * following the frames the wheel draws. Give `onFrame` and `onSettled` to the wheel.
 */
export function useWheelSound() {
  const store = useRouletteStore()

  // ── The ball ──
  let ball: LoopHandle | null = null
  let last: SpinFrame | null = null
  let launchSpeed = 0
  let rising = false
  let falling = false
  let gone = false

  function reset() {
    ball?.stop()
    ball = null
    last = null
    launchSpeed = 0
    rising = false
    falling = false
  }

  function onFrame(frame: SpinFrame) {
    if (gone) return
    const was = last
    last = frame
    if (was === null) {
      ball = startLoop('ball')
      return
    }
    if (frame.depth < 2) {
      // The rotor turns steadily, so it is the clock: ball turns per rotor turn.
      const turned = frame.rotor - was.rotor
      if (turned > 0) {
        const speed = Math.abs(frame.ball - was.ball) / turned
        launchSpeed ||= speed
        ball?.set(speed / launchSpeed)
      }
      // In the air on the way down: it has just struck a deflector.
      if (frame.lift > 0 && was.lift === 0) play('pin')
      return
    }
    // Among the pockets: a click off each fret, then it drops into the one that holds it.
    ball?.stop()
    const rises = frame.lift > was.lift
    if (frame.depth > 2) {
      if (!falling) play('drop')
      falling = true
    } else if (rises && !rising) {
      play('click')
    }
    rising = rises
  }

  /** At rest. Without the animation (reduced motion) this is all there is of the ball. */
  function onSettled() {
    if (gone) return
    if (!falling) play('drop')
    reset()
  }

  /** A wedge of the second wheel goes past its pointer. Too fast to hear singly at first. */
  let lastTick = 0
  function onTick() {
    const now = performance.now()
    if (gone || now - lastTick < 70) return
    lastTick = now
    play('click')
  }

  // ── Chips and results ──
  watch(() => ({
    playing: store.phase !== 'setup',
    spinning: store.phase === 'spinning',
    spins: store.sessionStats.spins,
    staked: store.totalStakedCents,
    bets: store.bets.length,
    bankroll: store.bankrollCents,
    chip: store.selectedChipCents,
    speed: store.spinSpeed
  }), (now, was) => {
    if (!now.playing || !was.playing) return // a session being cleared
    if (now.spins !== was.spins) {
      const result = store.lastRoundResult
      if (!result) return
      if (result.netCents > 0) {
        play('chips', 7)
        play(result.netCents >= result.totalStakeCents * BIG_WIN ? 'bigWin' : 'win')
      } else {
        play(result.netCents < 0 ? 'lose' : 'push')
      }
    } else if (now.staked !== was.staked) {
      const oneBet = now.staked > was.staked && now.bets - was.bets <= 1
      if (oneBet) play('chip')
      else play('chips', Math.abs(now.bets - was.bets) + 2)
    } else if (now.bankroll > was.bankroll) {
      play('chips', 10) // bought more
    } else if (now.spinning !== was.spinning || now.speed !== was.speed) {
      play('button')
    } else if (now.chip !== was.chip) {
      play('chip')
    }
  })

  onBeforeUnmount(() => {
    gone = true
    reset()
  })

  return { onFrame, onSettled, onTick }
}
