import { useContext } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { Anchor } from '../../shared/schema'
import { canReconnect, reconnectRefusal, reconnectRelationship } from '../core/model'
import { sameCross } from './loop'
import { anchorAt, pointOn } from './anchors'
import type { Point } from './anchors'
import { rectOf } from './AnchoredEdge'
import { whileDragging } from './canvasKeys'
import { ConnectingContext } from './connecting'
import type { Drag } from './ElbowHandle'


/* =========================
   Line end handle
   ========================= */

// For a line from a box to itself, the cross the other end is on, which this end cannot be moved to, or the line would be flat.
type Props = { diagramId: string; id: string; end: 'from' | 'to'; at: Point; onDrag: (drag: Drag | null) => void; blocked?: { elementId: string; anchor: Anchor } }

// How close, in pixels, the pointer has to be to a cross to mark it when the end is refused there.
const SNAP = 24

// The handle on each end of a selected line. Drag it to another class to join the line to that class instead. Over a class, the
// end goes to the nearest cross on the nearest edge, and with Ctrl held it goes exactly where the pointer is on that edge. Let go
// anywhere else, or on a class the line cannot join, it leaves the line as it was.
export default function EndHandle({ diagramId, id, end, at, onDrag, blocked }: Props) {
  const { screenToFlowPosition, getInternalNode } = useReactFlow()
  const setConnecting = useContext(ConnectingContext)

  // The box under the pointer, whatever part of it is there, such as one of its crosses.
  const nodeAt = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      const node = el.closest('.react-flow__node')
      if (node) return node
    }
    return null
  }

  // The place the end would go to, with Ctrl held (free) or not: the class under the pointer, if the end can be moved to it, and the cross or
  // the exact place on its edge. The one cross that the other end of a loop is on is not a place the end can go to.
  const targetAt = (x: number, y: number, free = false) => {
    const elementId = nodeAt(x, y)?.getAttribute('data-id')
    if (!elementId || !canReconnect(id, end, elementId)) return null
    const box = getInternalNode(elementId)
    const rect = box && rectOf(box)
    if (!rect) return null
    const anchor = anchorAt(rect, screenToFlowPosition({ x, y }), free)
    if (blocked && elementId === blocked.elementId && (free ? anchor.side === blocked.anchor.side && anchor.offset === blocked.anchor.offset : sameCross(anchor, blocked.anchor))) return null
    return { elementId, anchor, rect }
  }

  // Where the end is being refused: the box under the pointer, or the cross that the other end of a loop is on, and why. The cross is
  // marked, and the reason is shown, until the pointer moves on.
  const refusedAt = (x: number, y: number, free: boolean) => {
    const node = nodeAt(x, y)
    const elementId = node?.getAttribute('data-id')
    const box = elementId ? getInternalNode(elementId) : undefined
    const rect = box && rectOf(box)
    if (elementId && rect && blocked && elementId === blocked.elementId && canReconnect(id, end, elementId)) {
      const anchor = anchorAt(rect, screenToFlowPosition({ x, y }), free)
      return { handle: node!.querySelector<HTMLElement>(`.react-flow__handle[data-handleid="${anchor.side}-${anchor.offset}"]`) ?? undefined, reason: 'Both ends cannot be on the same point' }
    }
    let near: { d: number; handle: HTMLElement } | null = null
    for (const handle of document.querySelectorAll<HTMLElement>('.react-flow__handle[data-handleid]')) {
      const box = handle.getBoundingClientRect()
      const d = Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y)
      if (d <= SNAP && (!near || d < near.d)) near = { d, handle }
    }
    const refusedId = near?.handle.closest('.react-flow__node')?.getAttribute('data-id') ?? elementId
    return { handle: near?.handle, reason: (refusedId && reconnectRefusal(id, end, refusedId)) || undefined }
  }
  let marked: HTMLElement | undefined
  const mark = (handle?: HTMLElement) => {
    if (marked !== handle) marked?.removeAttribute('data-refused')
    handle?.setAttribute('data-refused', '')
    marked = handle
  }

  const grab = (e: React.PointerEvent) => {
    e.stopPropagation()
    setConnecting(true)
    let last: PointerEvent | null = null
    const move = (event: PointerEvent, free = event.ctrlKey) => {
      last = event
      const target = targetAt(event.clientX, event.clientY, free)
      // Over a class the end can go to, it is drawn where it will be placed.
      if (target) {
        mark()
        onDrag({ moving: { end, point: pointOn(target.rect, target.anchor), side: target.anchor.side } })
        return
      }
      const refused = refusedAt(event.clientX, event.clientY, free)
      mark(refused.handle && refused.reason ? refused.handle : undefined)
      onDrag({ moving: { end, point: screenToFlowPosition({ x: event.clientX, y: event.clientY }), refused: refused.reason } })
    }
    // Pressing or letting go of Ctrl changes the preview straight away, without the pointer moving.
    const ctrlChanged = (e: KeyboardEvent) => e.key === 'Control' && last && move(last, e.type === 'keydown')
    window.addEventListener('keydown', ctrlChanged)
    window.addEventListener('keyup', ctrlChanged)
    const stop = whileDragging(() => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('keydown', ctrlChanged)
      window.removeEventListener('keyup', ctrlChanged)
      mark()
      setConnecting(false)
      stop()
      onDrag(null)
    })
    const release = (event: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('keydown', ctrlChanged)
      window.removeEventListener('keyup', ctrlChanged)
      stop()
      mark()
      setConnecting(false)
      onDrag(null)
      const target = targetAt(event.clientX, event.clientY, event.ctrlKey)
      if (!target) return
      // With Ctrl the place is the end's own and stays where it was put. Without it, it is a cross that the line lets go of when boxes move.
      const place = event.ctrlKey ? (end === 'from' ? 'fromAnchor' : 'toAnchor') : end === 'from' ? 'drawnFrom' : 'drawnTo'
      reconnectRelationship(diagramId, id, end, target.elementId, { [place]: target.anchor })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release, { once: true })
  }

  return <div className="line-end-handle nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)` }} onPointerDown={grab} onDoubleClick={(e) => e.stopPropagation()} />
}
