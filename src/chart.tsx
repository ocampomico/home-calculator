import { useState, type CSSProperties, type PointerEvent } from 'react'
import { usd, usdCompact } from './ui'

export type Series<K extends string> = { key: K; label: string; color: string; width?: number; dashed?: boolean }

const W = 640
const H = 280
const PAD = { top: 12, right: 12, bottom: 28, left: 56 }

/** Space the popover needs above the chart on phones. With less than this it goes below. */
const POPOVER_ROOM = 200

/** Slides the marker along the line from one point to the next. */
const GLIDE = 'transition-transform duration-100 ease-out'

/** Round a maximum up to a tidy axis ceiling with four intervals. */
function niceMax(max: number): { top: number; ticks: number[] } {
  if (max <= 0) return { top: 1, ticks: [0, 1] }
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * step) }
}

export function Swatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-0.5 w-3.5 shrink-0 rounded-full"
      style={dashed ? { backgroundImage: `linear-gradient(90deg, ${color} 60%, transparent 60%)`, backgroundSize: '5px 2px' } : { background: color }}
    />
  )
}

export function Legend<K extends string>({ series }: { series: Series<K>[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <Swatch color={s.color} dashed={s.dashed} />
          {s.label}
        </li>
      ))}
    </ul>
  )
}

/** Line chart over years. Points are evenly spaced; `year` labels the x axis. */
export function LineChart<K extends string, P extends { year: number } & Record<K, number>>({
  points,
  series,
  label,
  xLabel = (y) => `Year ${y}`,
}: {
  points: P[]
  series: Series<K>[]
  label: string
  xLabel?: (year: number) => string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const [popoverBelow, setPopoverBelow] = useState(false)
  const n = points.length
  const { top, ticks } = niceMax(Math.max(0, ...points.flatMap((p) => series.map((s) => p[s.key]))))
  const x = (i: number) => PAD.left + (n > 1 ? (i / (n - 1)) * (W - PAD.left - PAD.right) : 0)
  const y = (v: number) => H - PAD.bottom - (Math.min(top, Math.max(0, v)) / top) * (H - PAD.top - PAD.bottom)
  const path = (k: K) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('')
  const everyN = n > 32 ? 10 : n > 12 ? 5 : n > 6 ? 2 : 1
  const h = hover !== null ? points[hover] : null

  const showPointAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * (n - 1))
    setHover(Math.min(n - 1, Math.max(0, i)))
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        // pan-y leaves up and down swipes to the page and sideways drags to the chart
        className="w-full touch-pan-y select-none [-webkit-touch-callout:none]"
        role="img"
        aria-label={label}
        onPointerDown={(e) => {
          // Keeps a finger drag going after it slides off the chart
          if (e.pointerType !== 'mouse') e.currentTarget.setPointerCapture(e.pointerId)
          setPopoverBelow(e.currentTarget.getBoundingClientRect().top < POPOVER_ROOM)
          showPointAt(e)
        }}
        onPointerMove={showPointAt}
        onPointerCancel={() => setHover(null)}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" className="num">
              {usdCompact(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          p.year % everyN === 0 || i === n - 1 ? (
            <text key={p.year} x={x(i)} y={H - 8} textAnchor={i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--muted)" className="num">
              {p.year}
            </text>
          ) : null,
        )}
        {[...series].reverse().map((s) => (
          <path
            key={s.key}
            d={path(s.key)}
            fill="none"
            stroke={s.color}
            strokeWidth={s.width ?? 2}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {h && hover !== null && (
          <g>
            <line y1={PAD.top} y2={H - PAD.bottom} stroke="var(--field)" strokeWidth="1" className={GLIDE} style={{ transform: `translateX(${x(hover)}px)` }} />
            {series.map((s) => (
              <circle
                key={s.key}
                r="4"
                fill={s.color}
                stroke="var(--card)"
                strokeWidth="2"
                className={GLIDE}
                style={{ transform: `translate(${x(hover)}px, ${y(h[s.key])}px)` }}
              />
            ))}
          </g>
        )}
      </svg>
      {/* On phones the popover sits above the chart, clear of the finger. Shifting it by the same
          percentage as its position keeps it inside the chart from edge to edge. */}
      {h && hover !== null && (
        <div
          className={`num pointer-events-none absolute z-10 w-max min-w-44 rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-sm sm:top-2 ${
            hover > n / 2 ? 'sm:right-[calc(102%-var(--at))]' : 'sm:left-[calc(var(--at)+2%)]'
          } max-sm:left-(--at) max-sm:max-w-full max-sm:-translate-x-(--at) max-sm:transition-[left,translate] max-sm:duration-100 max-sm:ease-out ${
            popoverBelow ? 'max-sm:top-full' : 'max-sm:bottom-full'
          }`}
          style={{ '--at': `${(x(hover) / W) * 100}%` } as CSSProperties}
        >
          <p className="mb-1 font-medium">{xLabel(h.year)}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center gap-2 sm:whitespace-nowrap">
              <Swatch color={s.color} dashed={s.dashed} />
              {s.label}
              <span className="ml-auto pl-4 font-medium">{usd(h[s.key])}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
