import { useReactFlow } from '@xyflow/react'
import type { Anchor } from '../../shared/schema'
import { updateLine } from '../core/model'
import { slideEnd } from './anchors'
import { whileDragging } from './canvasKeys'
import type { Point, Rect } from './anchors'
import { dragMode, elbowFraction, outerOffset } from './elbow'
import type { elbowSegments } from './elbow'
import { onGrid, STEP } from '../../shared/grid'


/* =========================
   Elbow handle
   ========================= */

// What a drag has changed so far: where the bend is, the crosses the ends have moved to, or where an end is being
// dragged to.
export type Drag = { bends?: Point[]; fraction?: number; out?: number; fromAnchor?: Anchor; toAnchor?: Anchor; moving?: { end: 'from' | 'to'; point: Point; side?: Anchor['side']; refused?: string } }

type Props = {
  diagramId: string
  id: string
  axis?: 'x' | 'y'
  segments: ReturnType<typeof elbowSegments>
  start: Point
  end: Point
  outer?: 1 | -1
  fromBox: Rect
  toBox: Rect
  fromSide: Anchor['side']
  toSide: Anchor['side']
  onDrag: (drag: Drag | null) => void
}

// How far the pointer moves before it is clear which way the drag goes.
const START = 6

// How thick the area to grab around a part of the line is.
const SEGMENT = 12

// Any straight part of a selected elbow line can be dragged, and the one under the pointer is highlighted. Dragging
// the moving part across the line, or either end part along it, moves the bend, which always moves on the grid.
// Dragging the moving part along the line shifts the whole line sideways, and dragging an end part
// along its box moves only that end. The ends hop to the crosses they reach and keep them. A drag does one of
// these, not both. Double-click to put the bend back in the middle and let the ends choose their crosses again.
// The line follows the pointer while it is dragged, and the change is saved when it is let go, as one step.
export default function ElbowHandle({ diagramId, id, axis, segments, start, end, outer, fromBox, toBox, fromSide, toSide, onDrag }: Props) {
  const { screenToFlowPosition } = useReactFlow()

  const grab = (part: 'from' | 'middle' | 'to') => (e: React.PointerEvent) => {
    e.stopPropagation()
    const origin = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    let mode: 'across' | 'along' | null = null
    let latest: Drag | null = null
    const move = (event: PointerEvent) => {
      const pointer = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      const moved = { x: pointer.x - origin.x, y: pointer.y - origin.y }
      // A line with one corner has no moving part, so a drag can only slide an end.
      mode = mode ?? (axis ? dragMode(axis, moved, START) : Math.hypot(moved.x, moved.y) < START ? null : 'along')
      if (mode === 'across' && axis) {
        if (outer) {
          const place = onGrid(pointer[axis])
          latest = { out: outerOffset(axis, outer, start, end, place) }
        } else {
          const fraction = elbowFraction(axis, start, end, pointer, STEP)
          if (fraction !== null) latest = { fraction }
        }
      } else if (mode === 'along') {
        latest = {
          ...(part !== 'to' && { fromAnchor: slideEnd(fromBox, fromSide, start, moved) }),
          ...(part !== 'from' && { toAnchor: slideEnd(toBox, toSide, end, moved) }),
        }
      }
      if (latest) onDrag(latest)
    }
    const stop = whileDragging(() => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      onDrag(null)
    })
    const release = () => {
      window.removeEventListener('pointermove', move)
      stop()
      // Only what the drag changed is saved, so moving the bend does not undo crosses that were set, and the other way round.
      if (latest) updateLine(diagramId, id, latest.fraction === undefined && latest.out === undefined ? { fromAnchor: latest.fromAnchor, toAnchor: latest.toAnchor } : { elbowAt: latest.fraction, elbowOut: latest.out })
      onDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release, { once: true })
  }

  const reset = () => updateLine(diagramId, id, { bends: undefined, elbowAt: undefined, elbowOut: undefined, fromAnchor: undefined, toAnchor: undefined, drawnFrom: undefined, drawnTo: undefined })

  return (
    <>
      {segments.map(({ part, a, b }) => {
        const sideways = a.y === b.y
        const size = { width: Math.abs(b.x - a.x) || SEGMENT, height: Math.abs(b.y - a.y) || SEGMENT }
        return (
          <div
            key={part}
            data-part={part}
            className={`elbow-segment nodrag nopan ${sideways ? 'sideways' : 'upright'}`}
            style={{ ...size, transform: `translate(${Math.min(a.x, b.x) - (sideways ? 0 : SEGMENT / 2)}px, ${Math.min(a.y, b.y) - (sideways ? SEGMENT / 2 : 0)}px)` }}
            onPointerDown={grab(part)}
            onDoubleClick={reset}
          />
        )
      })}
    </>
  )
}
