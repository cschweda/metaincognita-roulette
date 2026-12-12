export interface SparkPoint { x: number, y: number }

/**
 * Map a series onto a w×h box (y grows downward, as in SVG), leaving `pad`
 * pixels clear above and below. Returns null when there is nothing to draw.
 */
export function sparkPoints(values: readonly number[], w: number, h: number, pad: number): SparkPoint[] | null {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  return values.map((v, i) => ({
    x: +((i / (values.length - 1)) * w).toFixed(1),
    y: +(h - pad - ((v - min) / range) * (h - 2 * pad)).toFixed(1)
  }))
}

export const toPolyline = (pts: readonly SparkPoint[]): string => pts.map(p => `${p.x},${p.y}`).join(' ')

/** True when the series ends at or above where it starts (or is too short to say). */
export function trendingUp(values: readonly number[]): boolean {
  return values.length < 2 || values[values.length - 1]! >= values[0]!
}
