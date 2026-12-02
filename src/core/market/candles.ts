export const CANDLE_INTERVAL_MS = 1_000
export const CANDLE_WINDOW = 60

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

  const cutoff = time - (CANDLE_WINDOW - 1) * CANDLE_INTERVAL_MS
  return [...candles.filter(candle => candle.time >= cutoff), {
    time, open: before, high: Math.max(before, after), low: Math.min(before, after), close: after,
  }]
}
