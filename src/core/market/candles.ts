export const CANDLE_INTERVAL_MS = 1_000
export const CANDLE_WINDOW = 30 * 60
export const CHART_INTERVALS = [
  { label: '1s', ms: CANDLE_INTERVAL_MS }, { label: '5s', ms: 5_000 },
  { label: '15s', ms: 15_000 }, { label: '1m', ms: 60_000 },
] as const
const LONGEST_INTERVAL_MS = CHART_INTERVALS.at(-1)!.ms
export const DEFAULT_VISIBLE_SLOTS = 40
const MIN_VISIBLE_SLOTS = 8
const MAX_VISIBLE_SLOTS = 180

export interface Candle {
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

export function recordCandle(candles: readonly Candle[], tradeTime: number, before: number, after: number): readonly Candle[] {
  const time = Math.floor(tradeTime / CANDLE_INTERVAL_MS) * CANDLE_INTERVAL_MS
  const current = candles.at(-1)
  if (current?.time === time) {
    return [...candles.slice(0, -1), {
      ...current,
      high: Math.max(current.high, after),
      low: Math.min(current.low, after),
      close: after,
    }]
  }

  // Keep a complete oldest minute so aggregated high and low values stay accurate.
  const cutoff = Math.floor((time - (CANDLE_WINDOW - 1) * CANDLE_INTERVAL_MS) / LONGEST_INTERVAL_MS) * LONGEST_INTERVAL_MS
  return [...candles.filter(candle => candle.time >= cutoff), {
    time, open: before, high: Math.max(before, after), low: Math.min(before, after), close: after,
  }]
}

export function aggregateCandles(candles: readonly Candle[], interval: number): readonly Candle[] {
  if (interval === CANDLE_INTERVAL_MS) return candles
  const grouped: Candle[] = []
  for (const candle of candles) {
    const time = Math.floor(candle.time / interval) * interval
    const last = grouped.at(-1)
    if (last?.time === time) {
      grouped[grouped.length - 1] = { ...last, high: Math.max(last.high, candle.high), low: Math.min(last.low, candle.low), close: candle.close }
    } else {
      grouped.push({ ...candle, time })
    }
  }
  return grouped
}

export function chartWindow(candles: readonly Candle[], interval: number, requestedEnd?: number, requestedSlots = DEFAULT_VISIBLE_SLOTS) {
  const first = candles[0]?.time ?? 0
  const latest = candles.at(-1)?.time ?? first
  const maximumSlots = Math.min(MAX_VISIBLE_SLOTS, Math.max(MIN_VISIBLE_SLOTS, (latest - first) / interval + 1))
  const slots = Math.min(maximumSlots, Math.max(MIN_VISIBLE_SLOTS, requestedSlots))
  const oldestEnd = Math.min(latest, first + (slots - 1) * interval)
  const end = Math.max(oldestEnd, Math.min(latest, requestedEnd ?? latest))
  const start = end - (slots - 1) * interval
  return { start, end, latest, oldestEnd, slots, candles: candles.filter(candle => candle.time >= start - interval / 2 && candle.time <= end + interval / 2) }
}

export function zoomChart(candles: readonly Candle[], interval: number, current: ReturnType<typeof chartWindow>, factor: number, anchor: number) {
  const resized = chartWindow(candles, interval, current.end, current.slots * factor)
  if (resized.slots === current.slots) return current
  const anchorTime = current.start + (current.end - current.start) * anchor
  const nextEnd = anchorTime + (resized.slots - 1) * interval * (1 - anchor)
  return chartWindow(candles, interval, nextEnd, resized.slots)
}
