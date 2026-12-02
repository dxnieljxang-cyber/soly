import { expect, test } from 'vitest'
import { CANDLE_INTERVAL_MS, CANDLE_WINDOW, recordCandle, type Candle } from './candles'

test('one-second candles keep the opening price and intrasecond high, low and close', () => {
  let candles: readonly Candle[] = []
  candles = recordCandle(candles, 100, 10, 13)
  candles = recordCandle(candles, 350, 13, 8)
  candles = recordCandle(candles, 999, 8, 11)
  candles = recordCandle(candles, 1000, 11, 9)
  expect(candles).toEqual([
    { time: 0, open: 10, high: 13, low: 8, close: 11 },
    { time: 1000, open: 11, high: 11, low: 9, close: 9 },
  ])
})

test('empty seconds stay empty and older candles roll out of the chart window', () => {
  let candles = recordCandle([], 0, 10, 12)
  candles = recordCandle(candles, 2500, 12, 9)
  expect(candles.map(candle => candle.time)).toEqual([0, 2000])
  candles = recordCandle(candles, CANDLE_WINDOW * CANDLE_INTERVAL_MS, 9, 11)
  expect(candles.map(candle => candle.time)).toEqual([2000, 60_000])
})
