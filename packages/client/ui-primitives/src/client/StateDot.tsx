import clsx from 'clsx'
import { useRef } from 'react'
import type { CSSProperties } from 'react'
import css from './StateDot.module.css'
import { useOngoingLoaderClock } from './useOngoingLoaderClock.ts'
import { IconCheckOutlineRegular } from './icons/index.tsx'

/**
 * State semantic: green done / amber user-attention / tertiary-grey loading /
 * red error / neutral-grey idle for a tracked subject with nothing in progress.
 */
export type StateDotState = 'done' | 'warning' | 'ongoing' | 'error' | 'idle'

/**
 * Render the ongoing loader: a static track behind one arc that turns once per
 * 1.5 seconds while both of its ends breathe.
 *
 * The three animations are compositor-driven CSS transforms. OngoingLoaderClock
 * gives each visible loader the same frame-aligned negative animation-delay,
 * so loaders that appear at different moments rotate in phase.
 * @param props.edge - outer diameter in px.
 * @param props.className - extra class for layout placement.
 * @returns the loader, which is `aria-hidden`.
 */
function OngoingLoader({ edge, className }: { edge: number; className?: string | undefined }) {
  const root = useRef<HTMLSpanElement>(null)

  useOngoingLoaderClock(root)

  // The loader's stroke and its inset keep the spinner SVG's 24-unit
  // proportions, where the stroke is 2 and the ring's outer edge 10.5.
  const spinnerStyle = {
    width: edge,
    height: edge,
    '--dsh-state-dot-stroke': `${edge / 12}px`,
    '--dsh-state-dot-inset': `${edge / 16}px`,
  } as CSSProperties
  return (
    <span
      ref={root}
      className={clsx(css.spinner, className)}
      data-state="ongoing"
      style={spinnerStyle}
      aria-hidden="true"
    >
      <span className={css.spinnerTrack} />
      <span className={css.spinnerRotor}>
        <span className={css.spinnerClip} data-side="left"><span className={css.spinnerArc} /></span>
        <span className={css.spinnerClip} data-side="right"><span className={css.spinnerArc} /></span>
      </span>
    </span>
  )
}

/** Segmented ongoing sun: twelve long rectangular spokes with stepped rotation. */
const SEGMENT_COUNT = 12

/**
 * Render the segmented ongoing loader for the sidebar's activity rows.
 * @param props.edge - outer diameter in px.
 * @param props.className - extra class for layout placement.
 * @returns the segmented loader, which is `aria-hidden`.
 */
function SegmentedLoader({ edge, className }: { edge: number; className?: string | undefined }) {
  const root = useRef<SVGSVGElement>(null)
  useOngoingLoaderClock(root)
  return (
    <svg
      ref={root}
      className={clsx(css.spinner, className)}
      data-state="ongoing"
      width={edge} height={edge} viewBox="0 0 24 24"
      style={{ width: edge, height: edge }}
      aria-hidden="true"
    >
      <g className={css.segMotion}>
        {Array.from({ length: SEGMENT_COUNT }, (_, i) => (
          <line
            key={i}
            className={css.seg}
            x1="12" y1="1.8" x2="12" y2="9.5"
            opacity={0.35 + (0.65 * i) / (SEGMENT_COUNT - 1)}
            transform={`rotate(${(360 / SEGMENT_COUNT) * i} 12 12)`}
          />
        ))}
      </g>
    </svg>
  )
}

/**
 * Render a state dot.
 * @param props.state - which of `done`, `warning`, `ongoing`, `error`, or `idle` to show.
 * @param props.size - outer diameter in px; defaults to 14 for ongoing and 10 for solid states.
 * @param props.className - extra class for layout placement.
 * @param props.appearance - compact dot by default; step uses a filled check or hollow pending
 * circle; segments renders ongoing as a twelve-bar rectangular sun instead of the smooth ring.
 * @returns the dot element (aria-hidden; pair with text for accessibility).
 */
export function StateDot({ state, size, className, appearance = 'dot' }: {
  state: StateDotState
  size?: number | undefined
  className?: string | undefined
  appearance?: 'dot' | 'step' | 'segments'
}) {
  const edge = size ?? (state === 'ongoing' ? 14 : 10)
  if (state === 'ongoing' && appearance === 'segments') return <SegmentedLoader edge={edge} className={className} />
  if (state === 'ongoing') return <OngoingLoader edge={edge} className={className} />
  return (
    <span
      className={clsx(appearance === 'step' ? css.step : css.dot, className)}
      data-state={state}
      style={{ width: edge, height: edge }}
      aria-hidden="true"
    >{appearance === 'step' && state === 'done' && <IconCheckOutlineRegular size={edge - 2} />}</span>
  )
}
