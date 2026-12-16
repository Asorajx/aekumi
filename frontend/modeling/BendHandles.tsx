import { useReactFlow } from '@xyflow/react'
import { updateLine } from '../core/model'
import { onGrid } from '../../shared/grid'
import { whileDragging } from './canvasKeys'
import type { Point } from './anchors'
import { bendHandles, tidyBends } from './bends'


/* =========================
   Bend handles
   ========================= */

type Props = {
  diagramId: string
  id: string
  route: Point[]
  bends: Point[]
  onDrag: (bends: Point[] | null) => void
}

// How far the pointer moves before a new bend is made, so a click on the middle of a part does nothing.
const START = 4

// The shortest part of a line that has a handle to add a bend, so the handle clears the bend or end at the start of the part.
const LEAST_PART = 48

// A picked line has a handle on every bend, which moves it, and a smaller one on each part, which makes a new bend when it is
// dragged. A bend always lands on the grid. A bend dragged in line with the points either side of it goes, and so does one that is double-clicked.
// The line follows the pointer while it is dragged, and the change is saved when it is let go, as one step.
export default function BendHandles({ diagramId, id, route, bends, onDrag }: Props) {
  const { screenToFlowPosition } = useReactFlow()
  const handles = bendHandles(route, bends)
  const ends = { start: route[0], end: route[route.length - 1] }
  const save = (list: Point[]) => {
    const kept = tidyBends(list, ends)
    updateLine(diagramId, id, { bends: kept.length ? kept : undefined })
  }

  const grab = (index: number, adding: boolean) => (e: React.PointerEvent) => {
    e.stopPropagation()
    const origin = { x: e.clientX, y: e.clientY }
    let latest: Point[] | null = null
    const move = (event: PointerEvent) => {
      if (!latest && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < START) return
      const pointer = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      const place = { x: onGrid(pointer.x), y: onGrid(pointer.y) }
      latest = adding ? [...bends.slice(0, index), place, ...bends.slice(index)] : bends.map((b, i) => (i === index ? place : b))
      onDrag(latest)
    }
    const stop = whileDragging(() => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      stop()
      onDrag(null)
    })
    const release = () => {
      window.removeEventListener('pointermove', move)
      stop()
      if (latest) save(latest)
      onDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release, { once: true })
  }

  return (
    <>
      {handles.adds
        .filter((_, i) => Math.hypot(route[i + 1].x - route[i].x, route[i + 1].y - route[i].y) >= LEAST_PART)
        .map((a, i) => (
          <div key={`add-${i}`} className="bend-handle add nodrag nopan" aria-label="Add bend" style={{ transform: `translate(-50%, -50%) translate(${a.x}px, ${a.y}px)` }} onPointerDown={grab(a.index, true)} onDoubleClick={(e) => e.stopPropagation()} />
        ))}
      {handles.points.map((p) => (
        <div
          key={`bend-${p.index}`}
          className="bend-handle nodrag nopan"
          aria-label="Bend"
          style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}
          onPointerDown={grab(p.index, false)}
          onDoubleClick={(e) => { e.stopPropagation(); save(bends.filter((_, i) => i !== p.index)) }}
        />
      ))}
    </>
  )
}
