import { ref } from 'vue'
import type { Pocket } from '~/engine/wheel'
import { parseBetKey, type BetType } from '~/engine/bets'

export function useChipDrag(onDrop: (descriptor: { type: BetType, numbers: Pocket[] }, cents: number) => void) {
  const dragging = ref(false)
  const chipCents = ref(0)
  const x = ref(0)
  const y = ref(0)
  let startX = 0
  let startY = 0
  let moved = false

  function onMove(ev: PointerEvent) {
    x.value = ev.clientX
    y.value = ev.clientY
    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) moved = true
  }
  function cleanup() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    dragging.value = false
  }
  function onUp(ev: PointerEvent) {
    cleanup()
    if (moved) {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as Element | null
      const zoneEl = el?.closest('[data-zone]')
      const descriptor = parseBetKey(zoneEl?.getAttribute('data-zone'))
      if (descriptor) onDrop(descriptor, chipCents.value)
    }
  }
  // The browser can cancel a pointer stream (gesture takeover, incoming call);
  // without this, the ghost chip stayed stuck on screen and listeners leaked.
  function onCancel() {
    cleanup()
  }
  function start(cents: number, ev: PointerEvent) {
    chipCents.value = cents
    startX = ev.clientX
    startY = ev.clientY
    x.value = ev.clientX
    y.value = ev.clientY
    moved = false
    dragging.value = true
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }
  return { dragging, chipCents, x, y, start }
}
