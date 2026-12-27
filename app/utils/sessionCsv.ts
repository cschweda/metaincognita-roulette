import type { SpinLogEntry } from '../stores/sessionState'
import { colorOf } from '../engine/wheel'
import { downloadText } from './download'

export function sessionToCsv(log: SpinLogEntry[]): string {
  const header = ['spin', 'event', 'number', 'color', 'staked_cents', 'returned_cents', 'net_cents', 'bankroll_cents', 'wheel', 'second_wheel']
  const rows = log.map((e, i) => {
    const event = e.event ?? 'spin' // entries predating the event column are spins
    const isSpin = e.pocket !== null
    const number = isSpin ? e.pocket : ''
    const color = isSpin ? colorOf(e.pocket!) : ''
    // A spin on the Lab's rigged wheel is not a fair-wheel result; say so per row.
    const wheel = isSpin ? (e.biased ? 'biased' : 'true') : ''
    return [i + 1, event, number, color, e.stakeCents, e.returnCents, e.netCents, e.bankrollCents, wheel, e.multiplier === undefined ? '' : `x${e.multiplier}`].join(',')
  })
  return [header.join(','), ...rows].join('\n') + '\n'
}

export function downloadSessionCsv(log: SpinLogEntry[]): void {
  downloadText('roulette-session.csv', sessionToCsv(log))
}
