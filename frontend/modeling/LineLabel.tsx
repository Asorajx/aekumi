import { useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { LABEL_WIDTH, labelSize, narrowestLabel, wrapLabel } from '../../shared/layout'
import { updateLine } from '../core/model'
import type { Point } from './anchors'
import { whileDragging } from './canvasKeys'
import { alongRoute, clearShare, fractionAlong } from './labelPlace'


/* =========================
   The name on a line
   ========================= */

// How far, in pixels on the screen, the pointer has to move before a press on a name drags it, so a click does not.
const SLIP = 3

type Props = { diagramId: string; id: string; text: string; at: Point; route: Point[]; width?: number; placed: boolean; selected: boolean }
type Change = { labelAt?: number; labelWidth?: number }

// Drag the name to slide it along its line. When the line is picked, drag either side of the name to make it wider or narrower, and the
// words wrap to fit. Double-click to let the name choose its own place and width again. What is shown while dragging is what is kept.
export default function LineLabel({ diagramId, id, text, at, route, width, placed, selected }: Props) {
  const { screenToFlowPosition, setEdges, setNodes } = useReactFlow()
  const [preview, setPreview] = useState<Change | null>(null)
  const shownAt = preview?.labelAt !== undefined ? alongRoute(route, preview.labelAt) : at
  const shownWidth = preview?.labelWidth ?? width

  // Follows the pointer until it is let go, when the last change shown is kept. Escape keeps nothing.
  const drag = (e: React.PointerEvent, changeAt: (pointer: Point) => Change) => {
    if (e.button !== 0) return
    e.stopPropagation()
    // Pressing on the name picks its line, as pressing on the line does.
    setNodes((nodes) => nodes.map((n) => (n.selected ? { ...n, selected: false } : n)))
    setEdges((edges) => edges.map((edge) => (!!edge.selected === (edge.id === id) ? edge : { ...edge, selected: edge.id === id })))
    let change: Change | null = null
    const move = (event: PointerEvent) => {
      if (!change && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < SLIP) return
      change = changeAt(screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false }))
      setPreview(change)
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      setPreview(null)
    }
    const stop = whileDragging(() => { end(); stop() })
    const release = () => {
      end()
      stop()
      if (change) updateLine(diagramId, id, change)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
  }

  // The name is moved by as much as the pointer is, so it does not jump to the pointer when it is picked up.
  const move = (e: React.PointerEvent) => {
    const from = screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false })
    drag(e, (pointer) => ({ labelAt: clearShare(route, fractionAlong(route, { x: at.x + pointer.x - from.x, y: at.y + pointer.y - from.y }), labelSize(text, width)) }))
  }

  // The name stays where it is while its width changes, so both sides move.
  const resize = (e: React.PointerEvent, outwards: 1 | -1) =>
    drag(e, (pointer) => {
      const labelWidth = Math.round(Math.min(LABEL_WIDTH.most, Math.max(narrowestLabel(text), (pointer.x - at.x) * outwards * 2)))
      return { labelAt: clearShare(route, fractionAlong(route, at), labelSize(text, labelWidth)), labelWidth }
    })

  return (
    <div
      className="line-label line-name nodrag nopan"
      style={{ transform: `translate(-50%, -50%) translate(${shownAt.x}px, ${shownAt.y}px)`, width: shownWidth, minHeight: labelSize(text, shownWidth).height }}
      onPointerDown={move}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (placed || width !== undefined) updateLine(diagramId, id, { labelAt: undefined, labelWidth: undefined })
      }}
    >
      {wrapLabel(text, shownWidth)}
      {selected && (['left', 'right'] as const).map((side) => <span key={side} className={`line-name-handle ${side}`} onPointerDown={(e) => resize(e, side === 'left' ? -1 : 1)} />)}
    </div>
  )
}
