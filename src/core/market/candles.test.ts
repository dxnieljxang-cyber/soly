import { expect, test } from 'vitest'
import { aggregateCandles, CANDLE_INTERVAL_MS, CANDLE_WINDOW, chartWindow, recordCandle, zoomChart, type Candle } from './candles'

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
  const final = (CANDLE_WINDOW + 60) * CANDLE_INTERVAL_MS
  candles = recordCandle(candles, final, 9, 11)
  expect(candles.map(candle => candle.time)).toEqual([final])
})

test('larger intervals keep the first open, the full range and the last close, with gaps', () => {
  let candles: readonly Candle[] = []
  candles = recordCandle(candles, 1_200, 10, 15)
  candles = recordCandle(candles, 2_000, 15, 7)
  candles = recordCandle(candles, 4_999, 7, 11)
  candles = recordCandle(candles, 10_100, 11, 13)
  expect(aggregateCandles(candles, 5_000)).toEqual([
    { time: 0, open: 10, high: 15, low: 7, close: 11 },
    { time: 10_000, open: 11, high: 13, low: 11, close: 13 },
  ])
  expect(aggregateCandles(candles, 60_000)).toEqual([{ time: 0, open: 10, high: 15, low: 7, close: 13 }])
})

test('the viewport pans through retained candles, clamps to history and follows live by default', () => {
  const candles = Array.from({ length: 100 }, (_, index) => ({ time: index * 1_000, open: 3, high: 4, low: 2, close: 3 }))
  expect(chartWindow(candles, 1_000)).toMatchObject({ start: 60_000, end: 99_000, slots: 40 })
  expect(chartWindow(candles, 1_000, 50_000)).toMatchObject({ start: 11_000, end: 50_000 })
  expect(chartWindow(candles, 1_000, -1_000)).toMatchObject({ start: 0, end: 39_000 })
  expect(chartWindow(candles, 1_000, 120_000)).toMatchObject({ end: 99_000 })
})

test('zoom keeps the cursor time anchored away from the live and history boundaries', () => {
  const candles = Array.from({ length: 100 }, (_, index) => ({ time: index * 1_000, open: 3, high: 4, low: 2, close: 3 }))
  const current = chartWindow(candles, 1_000, 70_000)
  const closer = zoomChart(candles, 1_000, current, 0.5, 0.25)
  expect(closer).toMatchObject({ start: 36_000, end: 55_000, slots: 20 })
  expect(zoomChart(candles, 1_000, closer, 2, 0.25)).toEqual(current)
  const live = chartWindow(candles, 1_000)
  expect(zoomChart(candles, 1_000, live, 0.5, 1)).toMatchObject({ end: 99_000, slots: 20 })
  expect(zoomChart(candles, 1_000, live, 1_000, 1)).toMatchObject({ start: 0, end: 99_000, slots: 100 })
})
