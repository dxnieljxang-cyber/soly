import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { aggregateCandles, CANDLE_INTERVAL_MS, CHART_INTERVALS, chartWindow, type Candle } from './core/market/candles'
import { formatPrice } from './core/market/curve'

const clockTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const width = 720
const height = 280
const left = 95
const right = width - 14
const top = 14
const bottom = height - 26

interface Point { x: number; y: number }

function pointOnChart(event: PointerEvent<HTMLCanvasElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect()
  return { x: (event.clientX - bounds.left) * width / bounds.width, y: (event.clientY - bounds.top) * height / bounds.height }
}

function drawChart(context: CanvasRenderingContext2D, window: ReturnType<typeof chartWindow>, interval: number, step: number, cursor?: Point) {
  context.clearRect(0, 0, width, height)
  if (window.candles.length === 0) return
  const minimum = Math.min(...window.candles.map(candle => candle.low))
  const maximum = Math.max(...window.candles.map(candle => candle.high))
  const span = maximum - minimum || maximum * 0.02
  const floor = minimum - span * 0.06
  const ceiling = maximum + span * 0.06
  const y = (price: number) => bottom - (price - floor) / (ceiling - floor) * (bottom - top)
  const bodyWidth = Math.min(17, step * 0.64)

  context.font = '12px sans-serif'
  context.lineWidth = 1
  context.textAlign = 'left'
  for (const price of maximum === minimum ? [maximum] : [maximum, (maximum + minimum) / 2, minimum]) {
    const level = y(price)
    context.fillStyle = '#334155'
    context.fillText(formatPrice(price), 4, level + 4, left - 12)
    context.strokeStyle = '#cbd5e1'
    context.beginPath()
    context.moveTo(left, level)
    context.lineTo(right, level)
    context.stroke()
  }
  for (const candle of window.candles) {
    const x = left + ((candle.time - window.start) / interval + 0.5) * step
    const color = candle.close >= candle.open ? '#168052' : '#b91c1c'
    context.strokeStyle = color
    context.fillStyle = color
    context.beginPath()
    context.moveTo(x, y(candle.high))
    context.lineTo(x, y(candle.low))
    context.stroke()
    const open = y(candle.open)
    const close = y(candle.close)
    context.fillRect(x - bodyWidth / 2, Math.min(open, close), bodyWidth, Math.max(2, Math.abs(open - close)))
  }
  if (cursor && cursor.x >= left && cursor.x < right && cursor.y >= top && cursor.y <= bottom) {
    context.save()
    context.setLineDash([4, 3])
    context.strokeStyle = '#64748b'
    context.beginPath()
    context.moveTo(cursor.x, top)
    context.lineTo(cursor.x, bottom)
    context.moveTo(left, cursor.y)
    context.lineTo(right, cursor.y)
    context.stroke()
    context.restore()
  }
  context.fillStyle = '#334155'
  context.fillText(clockTime.format(window.start), left, height - 4)
  context.textAlign = 'right'
  context.fillText(clockTime.format(window.end), right, height - 4)
}

export function PriceChart({ candles }: { candles: readonly Candle[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ pointerId: number; x: number; end: number; interval: number; step: number }>(undefined)
  const [interval, setInterval] = useState<number>(CANDLE_INTERVAL_MS)
  const [requestedEnd, setRequestedEnd] = useState<number>()
  const [cursor, setCursor] = useState<Point>()
  const series = useMemo(() => aggregateCandles(candles, interval), [candles, interval])
  const window = useMemo(() => chartWindow(series, interval, requestedEnd), [series, interval, requestedEnd])
  const step = (right - left) / window.slots
  const hoveredTime = cursor && cursor.x >= left && cursor.x < right && cursor.y >= top && cursor.y <= bottom
    ? window.start + Math.floor((cursor.x - left) / step) * interval : undefined
  const readout = hoveredTime === undefined ? window.candles.at(-1) : window.candles.find(candle => candle.time === hoveredTime)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (context) drawChart(context, window, interval, step, cursor)
  }, [window, interval, step, cursor])

  function panTo(end: number) {
    const clamped = Math.max(window.oldestEnd, Math.min(window.latest, end))
    setRequestedEnd(clamped === window.latest ? undefined : clamped)
  }

  return (
    <figure className="market-chart">
      <div className="chart-toolbar" role="group" aria-label="Chart interval">
        {CHART_INTERVALS.map(({ label, ms }) => (
          <button key={ms} type="button" aria-pressed={interval === ms} onClick={() => {
            setInterval(ms)
            setRequestedEnd(undefined)
            setCursor(undefined)
          }}>{label}</button>
        ))}
        <button type="button" disabled={requestedEnd === undefined} onClick={() => {
          setRequestedEnd(undefined)
          setCursor(undefined)
        }}>Back to live</button>
      </div>
      <canvas ref={canvas} width={width} height={height} tabIndex={0} role="img"
        aria-label="Candlestick chart of simulated SOL prices" aria-describedby="market-chart-help"
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return
          drag.current = { pointerId: event.pointerId, x: pointOnChart(event).x, end: window.end, interval, step }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const point = pointOnChart(event)
          setCursor(point)
          const start = drag.current
          if (start?.pointerId === event.pointerId) {
            panTo(start.end - Math.round((point.x - start.x) / start.step) * start.interval)
          }
        }}
        onPointerLeave={() => setCursor(undefined)}
        onLostPointerCapture={() => { drag.current = undefined }}
        onKeyDown={event => {
          const destinations: Partial<Record<string, number>> = { ArrowLeft: window.end - interval, ArrowRight: window.end + interval, Home: window.oldestEnd, End: window.latest }
          const destination = destinations[event.key]
          if (destination === undefined) return
          event.preventDefault()
          setCursor(undefined)
          panTo(destination)
        }} />
      <figcaption>
        <span id="market-chart-help">Drag or use the arrow keys to pan. Hover to inspect a candle.</span>
        {series.length > 0 && <div>{clockTime.format(window.start)}–{clockTime.format(window.end)} · SOL per token</div>}
        {readout ? <div>
          {clockTime.format(readout.time)} · Open {formatPrice(readout.open)} · High {formatPrice(readout.high)} · Low {formatPrice(readout.low)} · Close {formatPrice(readout.close)}
        </div> : <div>{series.length ? 'No trades in this interval.' : 'Waiting for the first candle.'}</div>}
      </figcaption>
    </figure>
  )
}
