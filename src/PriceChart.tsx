import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { DashboardThemeContext } from './dashboardTheme'
import { aggregateCandles, CANDLE_INTERVAL_MS, CHART_INTERVALS, chartWindow, DEFAULT_VISIBLE_SLOTS, zoomChart, type Candle } from './core/market/candles'
import { CompactNumber } from './CompactNumber'
import { compactDecimalText } from './core/format/decimal'

const clockTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const chartBottomMargin = 45

interface Point { x: number; y: number }
interface Plot { left: number; right: number; top: number; bottom: number }
interface Size { width: number; height: number; density: number }
interface View { slots: number; end?: number }

function chartPoint(event: PointerEvent<HTMLCanvasElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect()
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
}

function insidePlot(point: Point, plot: Plot) {
  return point.x >= plot.left && point.x < plot.right && point.y >= plot.top && point.y <= plot.bottom
}

function drawChart(
  context: CanvasRenderingContext2D, size: Size, plot: Plot, viewport: ReturnType<typeof chartWindow>,
  interval: number, hasHistory: boolean, cursor?: Point,
) {
  const { width, height, density } = size
  const { left, right, top, bottom } = plot
  const plotWidth = right - left
  const step = plotWidth / viewport.slots
  const palette = getComputedStyle(context.canvas)
  const grid = palette.getPropertyValue('--chart-grid').trim()
  context.setTransform(density, 0, 0, density, 0, 0)
  context.clearRect(0, 0, width, height)
  context.font = '11px ui-monospace, Consolas, monospace'
  context.lineWidth = 1
  context.fillStyle = palette.getPropertyValue('--chart-text').trim()
  context.strokeStyle = palette.getPropertyValue('--chart-axis').trim()
  context.beginPath()
  context.moveTo(left, bottom)
  context.lineTo(right, bottom)
  context.lineTo(right, top)
  context.stroke()
  context.textAlign = 'center'
  context.fillText('Time (local)', left + plotWidth / 2, height - 6)
  context.save()
  context.translate(width - 5, (top + bottom) / 2)
  context.rotate(-Math.PI / 2)
  context.fillText('Price (SOL per token)', 0, 0)
  context.restore()

  if (hasHistory) {
    const divisions = Math.max(2, Math.min(5, Math.floor(plotWidth / 90)))
    context.strokeStyle = grid
    for (let index = 0; index < divisions; index += 1) {
      const fraction = index / (divisions - 1)
      const time = viewport.start + (viewport.end - viewport.start) * fraction
      const x = left + step / 2 + (plotWidth - step) * fraction
      context.textAlign = index === 0 ? 'left' : index === divisions - 1 ? 'right' : 'center'
      context.fillText(clockTime.format(time), x, bottom + 16)
      context.beginPath()
      context.moveTo(x, top)
      context.lineTo(x, bottom)
      context.stroke()
    }
  }

  if (!viewport.candles.length) return
  const low = Math.min(...viewport.candles.map(candle => candle.low))
  const high = Math.max(...viewport.candles.map(candle => candle.high))
  const padding = (high - low || high * 0.04) * 0.09
  const floor = Math.max(0, low - padding)
  const ceiling = high + padding
  const y = (price: number) => bottom - (price - floor) / (ceiling - floor) * (bottom - top)
  const bodyWidth = Math.min(5, Math.max(1, step * 0.36))

  context.textAlign = 'left'
  context.strokeStyle = grid
  for (let index = 0; index <= 4; index += 1) {
    const price = floor + (ceiling - floor) * (index / 4)
    const level = y(price)
    context.fillText(compactDecimalText(price), right + 5, level + 4, width - right - 22)
    if (index === 0) continue
    context.beginPath()
    context.moveTo(left, level)
    context.lineTo(right, level)
    context.stroke()
  }

  context.save()
  context.beginPath()
  context.rect(left, top, plotWidth, bottom - top)
  context.clip()
  const up = palette.getPropertyValue('--positive').trim()
  const down = palette.getPropertyValue('--negative').trim()
  for (const candle of viewport.candles) {
    const center = left + ((candle.time - viewport.start) / interval + 0.5) * step
    const x = (Math.floor(center * density) + 0.5) / density
    const color = candle.close >= candle.open ? up : down
    context.strokeStyle = color
    context.fillStyle = color
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(x, y(candle.high))
    context.lineTo(x, y(candle.low))
    context.stroke()
    const open = y(candle.open)
    const close = y(candle.close)
    context.fillRect(x - bodyWidth / 2, Math.min(open, close), bodyWidth, Math.max(1, Math.abs(open - close)))
  }
  if (cursor && insidePlot(cursor, plot)) {
    context.setLineDash([4, 3])
    context.strokeStyle = palette.getPropertyValue('--chart-cursor').trim()
    context.beginPath()
    context.moveTo(cursor.x, top)
    context.lineTo(cursor.x, bottom)
    context.moveTo(left, cursor.y)
    context.lineTo(right, cursor.y)
    context.stroke()
  }
  context.restore()
}

export function PriceChart({ candles, graduated }: { candles: readonly Candle[]; graduated: boolean }) {
  const theme = useContext(DashboardThemeContext)
  const helpId = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; x: number; end: number; msPerPixel: number }>(undefined)
  const [size, setSize] = useState<Size>({ width: 0, height: 0, density: 1 })
  const [interval, setInterval] = useState<number>(CANDLE_INTERVAL_MS)
  const [view, setView] = useState<View>({ slots: DEFAULT_VISIBLE_SLOTS })
  const [cursor, setCursor] = useState<Point>()
  const series = useMemo(() => aggregateCandles(candles, interval), [candles, interval])
  const viewport = useMemo(() => chartWindow(series, interval, view.end, view.slots), [series, interval, view])
  const plot = useMemo(() => ({ left: 8, right: Math.max(9, size.width - 96), top: 14, bottom: size.height - chartBottomMargin }), [size])
  const step = (plot.right - plot.left) / viewport.slots
  const hoveredTime = cursor && insidePlot(cursor, plot)
    ? Math.round((viewport.start + ((cursor.x - plot.left) / step - 0.5) * interval) / interval) * interval : undefined
  const readout = hoveredTime === undefined ? viewport.candles.at(-1) : viewport.candles.find(candle => candle.time === hoveredTime)

  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    const measure = () => {
      const bounds = element.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      const density = window.devicePixelRatio || 1
      setSize(previous => previous.width === bounds.width && previous.height === bounds.height && previous.density === density
        ? previous : { width: bounds.width, height: bounds.height, density })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (context && size.width > 0) drawChart(context, size, plot, viewport, interval, series.length > 0, cursor)
  }, [theme, size, plot, viewport, interval, series.length, cursor])

  const zoom = useCallback((factor: number, anchor = 1) => {
    setView(previous => {
      const current = chartWindow(series, interval, previous.end, previous.slots)
      const next = zoomChart(series, interval, current, factor, anchor)
      return next === current ? previous : { slots: next.slots, end: next.end < next.latest ? next.end : undefined }
    })
  }, [series, interval])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      if (!series.length || !event.deltaY) return
      event.preventDefault()
      const position = event.clientX - element.getBoundingClientRect().left
      const anchor = Math.max(0, Math.min(1, (position - plot.left) / (plot.right - plot.left)))
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1
      const delta = Math.max(-160, Math.min(160, event.deltaY * units))
      zoom(Math.exp(delta * 0.003), anchor)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [series.length, plot, zoom])

  function panTo(end: number) {
    const clamped = Math.max(viewport.oldestEnd, Math.min(viewport.latest, end))
    const nextEnd = clamped === viewport.latest ? undefined : clamped
    setView(previous => previous.end === nextEnd ? previous : { ...previous, end: nextEnd })
  }

  return (
    <>
      <header className="chart-heading">
        <div className="chart-title">
          <h4 id="market-preview-title">Price chart</h4>
          <span id={helpId}>Scroll to zoom · Drag to pan · Hover for candle values</span>
        </div>
        <div className="chart-readout" role="group" aria-label="Chart range and candle values">
          <div className="chart-time-range">{series.length
            ? `${clockTime.format(viewport.start)}–${clockTime.format(viewport.end)} · SOL per token`
            : 'Waiting for the first candle.'}</div>
          <div className="chart-candle">
            {readout ? (
              <time dateTime={new Date(readout.time).toISOString()}>{clockTime.format(readout.time)}</time>
            ) : <span title={series.length ? 'No trades in this interval' : undefined}>{hoveredTime === undefined ? '—' : clockTime.format(hoveredTime)}</span>}
            <span>Open {readout ? <CompactNumber value={readout.open} /> : '—'}</span>
            <span>High {readout ? <CompactNumber value={readout.high} /> : '—'}</span>
            <span>Low {readout ? <CompactNumber value={readout.low} /> : '—'}</span>
            <span>Close {readout ? <CompactNumber value={readout.close} /> : '—'}</span>
          </div>
        </div>
        {graduated && <span className="bond-status" role="status">Bond graduated</span>}
      </header>
      <figure className="market-chart">
        <div className="chart-toolbar">
          <div role="group" aria-label="Chart interval">
            {CHART_INTERVALS.map(({ label, ms }) => (
              <button key={ms} type="button" aria-pressed={interval === ms} onClick={() => {
                setInterval(ms)
                setView({ slots: DEFAULT_VISIBLE_SLOTS })
                setCursor(undefined)
              }}>{label}</button>
            ))}
          </div>
          <div role="group" aria-label="Chart controls">
            <button type="button" aria-label="Zoom out" onClick={() => zoom(1.3)} disabled={series.length < 2}>−</button>
            <button type="button" aria-label="Zoom in" onClick={() => zoom(1 / 1.3)} disabled={series.length < 2}>+</button>
            <button type="button" disabled={view.end === undefined} onClick={() => {
              setView(previous => ({ ...previous, end: undefined }))
              setCursor(undefined)
            }}>Back to live</button>
          </div>
        </div>
        <canvas ref={canvas} width={Math.round(size.width * size.density)} height={Math.round(size.height * size.density)}
          tabIndex={0} role="img" aria-label="Candlestick chart. Time on the horizontal axis and SOL per token on the vertical axis."
          aria-describedby={helpId}
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return
            drag.current = { id: event.pointerId, x: chartPoint(event).x, end: viewport.end, msPerPixel: interval / step }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={event => {
            const point = chartPoint(event)
            setCursor(point)
            const start = drag.current
            if (start?.id === event.pointerId) panTo(start.end - (point.x - start.x) * start.msPerPixel)
          }}
          onPointerLeave={() => setCursor(undefined)}
          onLostPointerCapture={() => { drag.current = undefined }}
          onKeyDown={event => {
            if (event.key === '+' || event.key === '=') {
              event.preventDefault()
              zoom(1 / 1.3)
              return
            }
            if (event.key === '-') {
              event.preventDefault()
              zoom(1.3)
              return
            }
            const destinations: Partial<Record<string, number>> = {
              ArrowLeft: viewport.end - interval, ArrowRight: viewport.end + interval, Home: viewport.oldestEnd, End: viewport.latest,
            }
            const destination = destinations[event.key]
            if (destination === undefined) return
            event.preventDefault()
            setCursor(undefined)
            panTo(destination)
          }} />
      </figure>
    </>
  )
}
