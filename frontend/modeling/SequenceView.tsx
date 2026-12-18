import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import type { Element } from '../../shared/schema'
import ContextMenu, { below, grouped } from '../components/ContextMenu'
import type { ContextItem } from '../components/ContextMenu'
import { ChevronDownIcon, PlusIcon, RedoIcon, UndoIcon } from '../components/icons'
import {
  addBar, addClass, addElement, addMessage, deleteMessage, addFragment, deleteSequenceItems, getModel, nudgeSequence, reconnectMessage, updateFragment, moveNodes, placeElement, redo, removeFromDiagram, resizeLifeline, setMessageKind, setMessageLabelWidth, undo, updateBar, updateElement, updateMessage, useHistoryState, useModel,
} from '../core/model'
import { drawingOrder, enclosedBy, MIN_HEIGHT, MIN_PART, MIN_WIDTH, tidyFragment, wrapBox } from '../../shared/fragments'
import { clearPicked, setPicked, usePicked } from '../core/selection'
import type { Picked } from '../core/selection'
import { useGrid } from '../core/viewSettings'
import type { ViewProps } from './diagramViews'
import { InlineInput } from './nodes'
import { AXIS_LOCK_PX, drags, isPanning, PAN_KEYS, usePanning, whileDragging } from './canvasKeys'
import { GRID, pageBounds } from './page'
import { labelOf, layoutSequence, messageLines, messageWidth, ROW, SELF_DROP, SELF_WIDTH, WORDS_LINE } from './sequence'
import { LABEL_WIDTH } from '../../shared/layout'
import Sheet from './Sheet'
import { onGrid, STEP } from '../../shared/grid'
import { useSnapping } from './snapping'
import { askAndDeleteElement } from '../core/confirmDelete'
import { describeUsage } from '../core/usage'
import FragmentShape, { conditionX, elseX } from './FragmentShape'
import type { FragmentHandle } from './FragmentShape'
import PanelToggle from './PanelToggle'
import { addFromPalette, PALETTE_TYPE, usePaletteSource } from './palette'
import Toolbar from './Toolbar'
import { ZoomReporter } from './zoom'
import { usageItem } from './usageItems'
import { recalledView, rememberView } from '../core/viewport'
import { useViewCommands } from './viewCommands'
import useStayPut from './useStayPut'
import { isInView } from './view'
import { isSettingsOpen } from '../core/settingsPage'
import { mod } from '../core/shortcuts'


/* =========================
   Sequence diagram
   ========================= */

// The box at the top of a lifeline, and the bar that shows a lifeline is busy.
const HEAD_WIDTH = 160
const HEAD_TOP = 20
const ACTOR_WIDTH = 100
const HEAD_LEAST = 60
const BAR_WIDTH = 10

// How far beside a bar the arrows that show where a message can start are.
const BAR_OFFSET = 20
const BAR_LENGTH = 40
const BAR_LEAST = 20
const GAP = 200
// The least x of a lifeline, so the arrow on its left stays on the page.
const LEFT = 40

// How close, sideways, the pointer has to be to a lifeline to drop a message or a bar on it, and how wide the arrow is that
// shows where a message can start.
const REACH = 60
const GHOST = 22

// How far from a lifeline the arrows that show where a message can start are, and how close a bar has to be to a lifeline to join it.
const OFFSET = 60
const BAR_SNAP = 20

// The arrow that shows where a message can start is the same one the other diagrams show beside a box.
const ARROW = 'M12 3l9 10h-6v8H9v-8H3z'

// Things are placed on the grid, as on the other diagrams, unless snapping is switched off.

// The text that is being changed, and where it is. A name is centred on its place, and a message beside a call to itself is not.
type Edit = { kind: 'message' | 'name' | 'condition' | 'else'; id: string; x: number; y: number; centred: boolean }

const isLifeline = (e?: Element) => e?.type === 'class' || e?.type === 'actor'

// A sequence diagram. A lifeline is a class or an actor: drag its box anywhere, and drag the end of its line to make it longer
// or shorter. Point at a lifeline and an arrow shows where a message can start. Drag from it to a lifeline, or the same one, to
// add a message. Double-click a lifeline to add a bar, which can be moved to another lifeline and made longer or shorter. A
// message can be dragged up and down. Double-click a message, or a name, to change it. A call to a class is a call to one of
// its operations, so the class is filled in as the diagram is drawn.
function Sequence({ diagramId, focus, onShowElement, onOpenTask }: Pick<ViewProps, 'diagramId' | 'focus' | 'onShowElement' | 'onOpenTask'>) {
  const { diagrams, elements } = useModel()
  const { fitBounds, fitView, getViewport, getZoom, screenToFlowPosition, setCenter, zoomIn, zoomOut, zoomTo } = useReactFlow()
  useStayPut()
  const frame = useRef<HTMLDivElement>(null)
  const [grid] = useGrid()
  const space = usePanning() // While Space is down or the hand is on, dragging moves the view.
  // Things dragged move a whole step at a time from where they were, and with snapping on they also land on the grid.
  const { nudge, place: snap } = useSnapping()
  const { canUndo, canRedo } = useHistoryState()
  const diagram = diagrams[diagramId]
  // What is picked is kept where every diagram keeps it: a lifeline, or messages and bars.
  const picked = usePicked(diagramId)
  const selected = picked.filter((p) => p.kind === 'message' || p.kind === 'bar' || p.kind === 'fragment').map((p) => p.id)
  // What is picked, by kind. What is neither a bar nor a fragment is a message.
  const split = (ids: string[]) => {
    const bars = ids.filter((id) => diagram.bars?.some((b) => b.id === id))
    const fragments = ids.filter((id) => diagram.fragments?.some((f) => f.id === id))
    return { bars, fragments, messages: ids.filter((id) => !bars.includes(id) && !fragments.includes(id)) }
  }
  const chosen = picked.find((p) => p.kind === 'element')?.id ?? null
  const pickNone = () => setPicked(diagramId, [])
  const selectAll = () => setPicked(diagramId, [...(diagram.fragments ?? []).map((f): Picked => ({ kind: 'fragment', id: f.id })), ...(diagram.bars ?? []).map((b): Picked => ({ kind: 'bar', id: b.id })), ...messages.map((m): Picked => ({ kind: 'message', id: m.id }))])
  const pickMessage = (id: string) => setPicked(diagramId, [{ kind: 'message', id }])
  const pickBar = (id: string) => setPicked(diagramId, [{ kind: 'bar', id }])
  const pickFragment = (id: string) => setPicked(diagramId, [{ kind: 'fragment', id }])
  const chooseLifeline = (id: string) => setPicked(diagramId, [{ kind: 'element', id }])
  useEffect(() => () => clearPicked(diagramId), [diagramId])
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null) // The box dragged to pick several.
  const [editing, setEditing] = useState<Edit | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; left: number; right: number; y: number; bar?: { id: string; top: number; bottom: number; width: number } } | null>(null) // Where the arrow that shows a message can start is.
  const [draft, setDraft] = useState<{ from: string; fx: number; x: number; y: number } | null>(null)
  const [moving, setMoving] = useState<{ id: string; dx: number; dy: number } | null>(null)
  const [shifting, setShifting] = useState<{ ids: string[]; dy: number } | null>(null) // The messages and bars that are being dragged up or down, and how far.
  const [fragDrag, setFragDrag] = useState<{ id: string; left: number; right: number; top: number; bottom: number; elseAt?: number } | null>(null) // A fragment that is being moved or resized.
  const [reconnecting, setReconnecting] = useState<{ id: string; end: 'from' | 'to'; x: number } | null>(null) // The end of a message that is being dragged to another lifeline.
  // The width of the words of a message while one of its sides is dragged.
  const [wordsDrag, setWordsDrag] = useState<{ id: string; width: number } | null>(null)
  const [barDrag, setBarDrag] = useState<{ id: string; lifeline: string; x?: number; width?: number; top: number; bottom: number } | null>(null)
  const [sizing, setSizing] = useState<{ id: string; x: number; width: number; end: number } | null>(null) // A lifeline that is being resized.
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextItem[] } | null>(null)
  const area = useRef<SVGSVGElement>(null)
  const cursor = useRef<{ x: number; y: number } | null>(null) // Where the pointer last was over the picture, for pasting.
  const copied = useRef<{ lifeline: string; length: number; width?: number } | null>(null) // The bar that was copied.
  // The arrows go a moment after the pointer leaves, so it can move onto one of them.
  const goodbye = useRef(0)
  const keep = () => window.clearTimeout(goodbye.current)
  const leave = () => {
    keep()
    goodbye.current = window.setTimeout(() => setHover(null), 300)
  }
  // The one thing on the canvas stays the same object, or React Flow measures it again and it flickers whenever anything moves.
  const nodes = useMemo(() => [{ id: 'sequence', type: 'sequence', position: { x: 0, y: 0 }, data: {}, draggable: false, selectable: false, focusable: false, deletable: false }], [])

  const heads = diagram.nodes.filter((n) => isLifeline(elements[n.elementId])).sort((a, b) => a.x - b.x)
  const headOf = (n: (typeof heads)[number]) => {
    const size = sizing?.id === n.elementId ? sizing : null
    return {
      left: (size ? size.x : n.x) + (moving?.id === n.elementId ? moving.dx : 0),
      top: n.y + (moving?.id === n.elementId ? moving.dy : 0),
      width: size ? size.width : n.width ?? (elements[n.elementId]?.type === 'actor' ? ACTOR_WIDTH : HEAD_WIDTH),
    }
  }
  const lifelines = heads.map((n) => ({ id: n.elementId, x: headOf(n).left + headOf(n).width / 2 }))
  const messages = diagram.messages ?? []
  const nameOf = (id: string) => elements[id]?.name ?? ''
  const operationsOf = (id: string) => {
    const el = elements[id]
    return el?.type === 'class' ? el.properties.operations : []
  }
  const labelFor = (m: (typeof messages)[number]) => labelOf(m, operationsOf(m.to))
  // While an end of a message is dragged, that end is joined to nothing and follows the pointer.
  // Messages that are dragged up or down are moved from where they are drawn now.
  const withWords = messages.map((m) => ({ ...m, words: labelFor(m) }))
  const drawnAt = shifting ? new Map(layoutSequence(lifelines, withWords).messages.map((m) => [m.id, m.y])) : null
  const live = withWords.map((m) =>
    shifting?.ids.includes(m.id) ? { ...m, y: (drawnAt!.get(m.id) ?? 0) + shifting.dy } : reconnecting?.id === m.id ? (reconnecting.end === 'from' ? { ...m, from: '', fromX: reconnecting.x } : { ...m, to: '', toX: reconnecting.x }) : m,
  )
  const layout = layoutSequence(lifelines, live)
  const placed = new Map(layout.messages.map((m) => [m.id, m]))
  const lifeX = new Map(lifelines.map((l) => [l.id, l.x]))
  // A bar is on a lifeline, or has a place across of its own when it is not joined to one.
  const centreOf = (b: { lifeline: string; x?: number }) => lifeX.get(b.lifeline) ?? b.x
  const bars = (diagram.bars ?? [])
    .map((b) => (barDrag?.id === b.id ? { ...b, ...barDrag } : shifting?.ids.includes(b.id) ? { ...b, top: b.top + shifting.dy, bottom: b.bottom + shifting.dy } : b))
    .filter((b) => centreOf(b) !== undefined)
  // The fragments as they are drawn: one that is being moved or resized, or that is dragged with the rest, is where the drag has put it.
  const fragments = (diagram.fragments ?? []).map((f) =>
    fragDrag?.id === f.id ? { ...f, ...fragDrag } : shifting?.ids.includes(f.id) ? { ...f, top: f.top + shifting.dy, bottom: f.bottom + shifting.dy, ...(f.elseAt === undefined ? {} : { elseAt: f.elseAt + shifting.dy }) } : f,
  )
  // Where a lifeline ends. Until it is given a length it is a set length, or goes below the lowest message or bar.
  const lowest = Math.max(0, ...layout.messages.map((m) => m.y), ...(diagram.bars ?? []).map((b) => b.bottom))
  const endOf = (n: (typeof heads)[number]) =>
    sizing?.id === n.elementId ? sizing.end : n.height !== undefined ? headOf(n).top + n.height : Math.max(headOf(n).top + 600, lowest + 60)
  // The size does not depend on what is being dragged, so the page under the picture stays still while it is.
  const width = Math.max(800, ...heads.map((n) => n.x + (n.width ?? HEAD_WIDTH) + SELF_WIDTH + OFFSET + 120), ...(diagram.bars ?? []).map((b) => (b.x ?? 0) + 120), ...(diagram.fragments ?? []).map((f) => f.right + 40))
  const height = Math.max(layout.height + 80, ...(diagram.bars ?? []).map((b) => b.bottom + 80), ...(diagram.fragments ?? []).map((f) => f.bottom + 80), ...heads.map((n) => (n.height !== undefined ? n.y + n.height + 60 : n.y + 660)))

  // Where a message meets a lifeline. The lifeline has a bar when it is busy, and the message meets the edge of the bar.
  // When it is not, the message meets the lifeline itself, so there is never a gap.
  const meet = (lifeline: string, across: number, y: number, towards: 1 | -1) => {
    const bar = lifeline ? bars.find((b) => b.lifeline === lifeline && b.top <= y && y <= b.bottom) : undefined
    return across + (bar ? (towards * (bar.width ?? BAR_WIDTH)) / 2 : 0)
  }

  // The point in the picture that an event is at, whatever the zoom.
  const at = (event: { clientX: number; clientY: number }) => {
    const box = area.current!.getBoundingClientRect()
    const scale = box.width / width
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale }
  }

  // Drag either side of the words of a picked message to make them wider or narrower, and they wrap to fit. The words stay where they are, so both sides move.
  const startWords = (id: string, centre: number, text: string, from: number, to: number, self: boolean, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    const next = (p: { x: number }) => Math.round(Math.min(LABEL_WIDTH.most, Math.max(messageWidth(text, from, to, self, LABEL_WIDTH.least), 2 * Math.abs(p.x - centre))))
    drag(
      (p) => setWordsDrag({ id, width: next(p) }),
      (p) => {
        setWordsDrag(null)
        setMessageLabelWidth(diagramId, id, next(p))
      },
    )
  }

  // The lifeline nearest to a place across, if one is close enough. The whole lifeline takes a message, not one spot on it.
  const lifelineAt = (x: number, reach = REACH) => {
    const near = lifelines.reduce<(typeof lifelines)[number] | null>((best, l) => (!best || Math.abs(l.x - x) < Math.abs(best.x - x) ? l : best), null)
    return near && Math.abs(near.x - x) <= reach ? near : null
  }

  // Follows the pointer from a press until it is let go, and says where it ended.
  // How far Shift has to be dragged before it keeps to a direction: pixels on the screen, in the units of the picture.
  const far = () => AXIS_LOCK_PX * (width / area.current!.getBoundingClientRect().width)

  // Escape stops it, and puts everything back as it was.
  const cancelAll = () => {
    setDraft(null)
    setMoving(null)
    setShifting(null)
    setFragDrag(null)
    setReconnecting(null)
    setBarDrag(null)
    setSizing(null)
    setMarquee(null)
  }
  const drag = (onMove: (p: { x: number; y: number }, shift: boolean) => void, onEnd: (p: { x: number; y: number }) => void) => {
    const move = (e: PointerEvent) => onMove(at(e), e.shiftKey)
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      stopKeys()
    }
    const up = (e: PointerEvent) => {
      stop()
      onEnd(at(e))
    }
    const stopKeys = whileDragging(() => {
      stop()
      cancelAll()
    })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Drawing a message: press on a lifeline, drag to another, and let go. It is made at once, and has no name until it is given one.
  // The message is level, so it stays at the height it was started at, which can be given when it starts at an anchor.
  // It can end on a lifeline, or anywhere else, where it is joined to nothing. A bar that is joined to no lifeline starts it from where it is.
  const startDraft = (from: string, fx: number, event: React.PointerEvent, level?: number) => {
    if (isPanning(event)) return // Ctrl or Space and drag moves the view, as on the other diagrams.
    event.preventDefault()
    pickNone()
    const first = at(event)
    const y = Math.max(snap(level ?? first.y), 80)
    setDraft({ from, fx, x: first.x, y })
    setHover(null)
    drag(
      (p) => setDraft({ from, fx, x: onGrid(p.x), y }),
      (p) => {
        setDraft(null)
        const to = lifelineAt(p.x)
        if (Math.abs(p.x - fx) < 12 && Math.abs(p.y - first.y) < 12) return
        const ends = { from, ...(from ? {} : { fromX: fx }), to: to?.id ?? '', ...(to ? {} : { toX: snap(p.x) }) }
        const id = addMessage(diagramId, { ...ends, text: '', y })
        pickMessage(id)
        setEditSoon({ kind: 'message', id })
      },
    )
  }

  // Pressing a lifeline picks the whole of it, the box and the line.
  const select = (id: string, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    chooseLifeline(id)
  }

  // A lifeline's box can be put anywhere, and the lifeline goes with it.
  const startMove = (id: string, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    const start = at(event)
    const node = diagram.nodes.find((n) => n.elementId === id)!
    // The box jumps a step at a time while it is dragged, to the place it will be saved at.
    // With Shift held it keeps to the direction it is moved furthest in.
    let level = false
    let along: 'x' | 'y' | null = null // The direction that was chosen, once it was moved far enough to be clear.
    const to = (p: { x: number; y: number }) => {
      if (level && along === null && Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y)) >= far()) along = Math.abs(p.x - start.x) >= Math.abs(p.y - start.y) ? 'x' : 'y'
      const x = level && along !== 'x' ? node.x : nudge(node.x, p.x - start.x)
      const y = level && along !== 'y' ? node.y : nudge(node.y, p.y - start.y)
      return { x: Math.max(LEFT, x), y: Math.max(0, y) }
    }
    drag(
      (p, shift) => {
        level = shift
        if (!shift) along = null
        setMoving({ id, dx: to(p).x - node.x, dy: to(p).y - node.y })
      },
      (p) => {
        setMoving(null)
        if (Math.hypot(p.x - start.x, p.y - start.y) > 4) moveNodes(diagramId, [{ ...node, ...to(p) }])
      },
    )
  }

  // A picked lifeline has points to make its box wider and its line longer or shorter. A point on the left moves the left edge.
  const startResize = (id: string, side: 'left' | 'right' | 'middle', lower: boolean, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    const node = diagram.nodes.find((n) => n.elementId === id)!
    const box = headOf(node)
    const end0 = endOf(node)
    const start = at(event)
    const next = (p: { x: number; y: number }) => {
      const dx = p.x - start.x
      let [left, width] = [box.left, box.width]
      if (side === 'left') {
        left = Math.min(nudge(box.left, dx), box.left + box.width - HEAD_LEAST)
        width = box.left + box.width - left
      } else if (side === 'right') width = Math.max(nudge(box.width, dx), HEAD_LEAST)
      // The width is a whole number of double steps, so the line down the middle of the box stays on the grid.
      const even = Math.max(Math.round(width / (2 * STEP)) * 2 * STEP, HEAD_LEAST)
      if (side === 'left') left = box.left + box.width - even
      width = even
      return { id, x: Math.max(left, 0), width, end: lower ? Math.max(nudge(end0, p.y - start.y), node.y + 100) : end0 }
    }
    drag(
      (p) => setSizing(next(p)),
      (p) => {
        const size = next(p)
        setSizing(null)
        resizeLifeline(diagramId, id, { x: size.x, width: size.width, height: size.end - node.y })
      },
    )
  }

  // A message can be dragged up or down. With Shift it is added to what is picked, or taken out of it, and is not dragged. Dragging an item
  // that is one of several picked, a message or a bar, takes all of them with it by the same distance. The highest of them goes where an item
  // alone would, on the grid or a step at a time, and none goes above the top. An item that is not picked is dragged alone.
  const startShift = (id: string, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    if (event.shiftKey) {
      const chosen = selected.includes(id) ? picked.filter((p) => p.id !== id) : [...picked, { kind: 'message' as const, id }]
      setPicked(diagramId, chosen.filter((p) => p.kind === 'message' || p.kind === 'bar' || p.kind === 'fragment'))
      return
    }
    const together = selected.includes(id) && selected.length > 1
    if (!together) pickMessage(id)
    dragTogether(together ? selected : [id], event)
  }

  // Drags the messages, bars and fragments that are given, by the same distance, from where the pointer was pressed.
  const dragTogether = (ids: string[], event: React.PointerEvent) => {
    const { bars: pickedBars, fragments: pickedFragments, messages: pickedMessages } = split(ids)
    const start = at(event)
    const tops = [
      ...pickedMessages.map((x) => placed.get(x)?.y ?? start.y),
      ...pickedBars.map((x) => diagram.bars!.find((b) => b.id === x)!.top),
      ...pickedFragments.map((x) => diagram.fragments!.find((f) => f.id === x)!.top),
    ]
    const highest = Math.min(...tops)
    const distance = (p: { y: number }) => Math.max(nudge(highest, p.y - start.y), 80) - highest
    drag(
      (p) => Math.abs(p.y - start.y) > 3 && setShifting({ ids, dy: distance(p) }),
      (p) => {
        setShifting(null)
        if (Math.abs(p.y - start.y) > 3) nudgeSequence(diagramId, { bars: pickedBars, messages: pickedMessages, fragments: pickedFragments }, 0, distance(p), false)
      },
    )
  }

  // The end of a picked message can be dragged to another lifeline. Let go on a lifeline and the end is joined to it. Let go anywhere else
  // and the message is left as it was.
  const startReconnect = (id: string, end: 'from' | 'to', event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    drag(
      (p) => setReconnecting({ id, end, x: p.x }),
      (p) => {
        setReconnecting(null)
        const target = lifelineAt(p.x)
        if (target) reconnectMessage(diagramId, id, end, target.id)
      },
    )
  }

  // A fragment is pressed by its border or its tab. Dragged alone, it is moved across and down, and what is inside it stays where it is. One of
  // several that are picked takes the others with it, as a message or a bar does.
  const startFragment = (id: string, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    if (event.shiftKey) {
      const chosen = selected.includes(id) ? picked.filter((p) => p.id !== id) : [...picked, { kind: 'fragment' as const, id }]
      setPicked(diagramId, chosen.filter((p) => p.kind === 'message' || p.kind === 'bar' || p.kind === 'fragment'))
      return
    }
    if (selected.includes(id) && selected.length > 1) return dragTogether(selected, event)
    pickFragment(id)
    const f = diagram.fragments!.find((x) => x.id === id)!
    const start = at(event)
    const box = (p: { x: number; y: number }) => {
      const left = Math.max(nudge(f.left, p.x - start.x), 0)
      const top = Math.max(nudge(f.top, p.y - start.y), 0)
      return { id, left, right: left + (f.right - f.left), top, bottom: top + (f.bottom - f.top), ...(f.elseAt === undefined ? {} : { elseAt: top + (f.elseAt - f.top) }) }
    }
    drag(
      (p) => Math.hypot(p.x - start.x, p.y - start.y) > 3 && setFragDrag(box(p)),
      (p) => {
        setFragDrag(null)
        if (Math.hypot(p.x - start.x, p.y - start.y) > 3) {
          const { id: _id, ...place } = box(p)
          updateFragment(diagramId, id, place)
        }
      },
    )
  }

  // A picked fragment has points on its corners and sides to make it bigger or smaller. It is never smaller than the least, and the side that is
  // not moved stays where it is.
  const startFragmentSize = (id: string, handle: FragmentHandle, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    const f = diagram.fragments!.find((x) => x.id === id)!
    const start = at(event)
    const box = (p: { x: number; y: number }) => {
      const dx = p.x - start.x
      const dy = p.y - start.y
      const left = handle.includes('w') ? Math.max(Math.min(nudge(f.left, dx), f.right - MIN_WIDTH), 0) : f.left
      const right = handle.includes('e') ? Math.max(nudge(f.right, dx), f.left + MIN_WIDTH) : f.right
      const top = handle.includes('n') ? Math.max(Math.min(nudge(f.top, dy), f.bottom - MIN_HEIGHT), 0) : f.top
      const bottom = handle.includes('s') ? Math.max(nudge(f.bottom, dy), f.top + MIN_HEIGHT) : f.bottom
      return tidyFragment({ ...f, left, right, top, bottom })
    }
    drag(
      (p) => setFragDrag(box(p)),
      (p) => {
        setFragDrag(null)
        const { left, right, top, bottom } = box(p)
        updateFragment(diagramId, id, { left, right, top, bottom })
      },
    )
  }

  // The dividing line of an alt can be dragged up and down, and stays a least part from the top and the bottom.
  const startElse = (id: string, event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    pickFragment(id)
    const f = diagram.fragments!.find((x) => x.id === id)!
    const start = at(event)
    const line = (p: { y: number }) => Math.min(Math.max(nudge(f.elseAt!, p.y - start.y), f.top + MIN_PART), f.bottom - MIN_PART)
    drag(
      (p) => Math.abs(p.y - start.y) > 2 && setFragDrag({ ...f, elseAt: line(p) }),
      (p) => {
        setFragDrag(null)
        if (Math.abs(p.y - start.y) > 2) updateFragment(diagramId, id, { elseAt: line(p) })
      },
    )
  }

  // The condition of a fragment, or the condition of the second part of an alt, is typed in beside where it is drawn.
  const editFragment = (id: string, part: 'condition' | 'else') => {
    // A fragment that was only just added is not in this render yet, so the model is asked.
    const f = getModel().diagrams[diagramId]?.fragments?.find((x) => x.id === id)
    if (!f) return
    pickFragment(id)
    setEditing(part === 'condition' ? { kind: 'condition', id, x: conditionX(f), y: f.top + 2, centred: false } : { kind: 'else', id, x: elseX(f), y: (f.elseAt ?? f.top) + 2, centred: false })
  }

  const fragmentMenu = (id: string, event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    pickFragment(id)
    const f = diagram.fragments!.find((x) => x.id === id)!
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: grouped(
        [{ label: 'Edit condition', onSelect: () => editFragment(id, 'condition') }, ...(f.kind === 'alt' ? [{ label: 'Edit else condition', onSelect: () => editFragment(id, 'else') }] : [])],
        [{ label: 'Delete', shortcut: 'Delete', danger: true, onSelect: () => { deleteSequenceItems(diagramId, { bars: [], messages: [], fragments: [id] }); pickNone() } }],
      ),
    })
  }

  // A new fragment wraps the messages and bars that are picked, a little way outside them. With none picked it goes in the middle of what is on
  // screen. Its condition is typed in at once.
  // Dropped from the Palette, it goes where it was dropped, across the lifelines, and does not wrap what is picked.
  const addFragmentOf = (kind: 'alt' | 'loop' | 'opt', drop?: { x: number; y: number }) => {
    const { bars: pickedBars, messages: pickedMessages } = drop ? { bars: [] as string[], messages: [] as string[] } : split(selected)
    const boxes = [
      ...layout.messages.filter((m) => pickedMessages.includes(m.id)).map((m) => ({ left: Math.min(m.fromX, m.toX), right: Math.max(m.fromX, m.toX) + (m.self ? SELF_WIDTH : 0), top: m.y - 20, bottom: m.y + (m.self ? SELF_DROP : 0) + 10 })),
      ...bars.filter((b) => pickedBars.includes(b.id)).map((b) => ({ left: centreOf(b)! - (b.width ?? BAR_WIDTH) / 2, right: centreOf(b)! + (b.width ?? BAR_WIDTH) / 2, top: b.top, bottom: b.bottom })),
    ]
    const screen = frame.current?.getBoundingClientRect()
    const middle = screen ? screenToFlowPosition({ x: (screen.left + screen.right) / 2, y: (screen.top + screen.bottom) / 2 }) : { x: 300, y: 300 }
    // With nothing picked it goes across the lifelines, at the middle of what is on screen. Fragments added one after the other step down, so
    // they do not lie exactly over each other.
    const step = drop ? 0 : ((diagram.fragments?.length ?? 0) % 5) * 40
    const top = Math.max(snap((drop ?? middle).y - 70), 160) + step
    const across = lifelines.length ? { left: Math.min(...lifelines.map((l) => l.x)) - 60, right: Math.max(...lifelines.map((l) => l.x)) + 60, top, bottom: top + 140 } : { x: Math.max(middle.x, 200), y: top + 70 }
    const id = addFragment(diagramId, kind, boxes.length ? wrapBox(boxes) : across)
    if (!id) return
    pickFragment(id)
    editFragment(id, 'condition')
  }

  // Dragging over empty space draws a box, and the messages and bars it touches are picked. Ctrl and drag moves the view.
  const startMarquee = (event: React.PointerEvent) => {
    if (isPanning(event) || event.button !== 0) return
    if (event.target !== event.currentTarget && event.target !== area.current) return
    pickNone()
    const { x: x0, y: y0 } = at(event)
    drag(
      (p) => setMarquee({ x0, y0, x1: p.x, y1: p.y }),
      (p) => {
        setMarquee(null)
        const [left, right, top, bottom] = [Math.min(x0, p.x), Math.max(x0, p.x), Math.min(y0, p.y), Math.max(y0, p.y)]
        if (right - left < 4 && bottom - top < 4) return
        const bars = (diagram.bars ?? []).filter((b) => {
          const x = centreOf(b)
          return x !== undefined && x + (b.width ?? BAR_WIDTH) / 2 >= left && x - (b.width ?? BAR_WIDTH) / 2 <= right && b.bottom >= top && b.top <= bottom
        })
        const hit = layout.messages.filter((m) => m.y >= top && m.y <= bottom && Math.max(m.fromX, m.toX) >= left && Math.min(m.fromX, m.toX) <= right)
        // A fragment is picked only when the whole of it is inside the box.
        const enclosed = (diagram.fragments ?? []).filter((f) => enclosedBy(f, { left, right, top, bottom }))
        setPicked(diagramId, [...enclosed.map((f): Picked => ({ kind: 'fragment', id: f.id })), ...bars.map((b): Picked => ({ kind: 'bar', id: b.id })), ...hit.map((m): Picked => ({ kind: 'message', id: m.id }))])
      },
    )
  }

  // A bar can be dragged up and down, and to another lifeline, where it snaps to the line. Its top or its bottom can be
  // dragged to make it longer or shorter.
  const startBar = (id: string, part: 'bar' | 'top' | 'bottom' | 'left' | 'right', event: React.PointerEvent) => {
    if (isPanning(event)) return
    event.stopPropagation()
    // A bar that is one of several picked is dragged with the others. Its edges still make it longer or shorter, on its own.
    if (part === 'bar' && selected.includes(id) && selected.length > 1) return dragTogether(selected, event)
    pickBar(id)
    const bar = bars.find((b) => b.id === id)!
    const start = at(event)
    let level = false // With Shift held, a bar that is moved keeps to the direction it is moved furthest in.
    let along: 'x' | 'y' | null = null
    const next = (p: { x: number; y: number }) => {
      if (level && along === null && Math.max(Math.abs(p.x - start.x), Math.abs(p.y - start.y)) >= far()) along = Math.abs(p.x - start.x) >= Math.abs(p.y - start.y) ? 'x' : 'y'
      const dy = level && along === 'x' ? 0 : level && along === null ? 0 : p.y - start.y
      const kept = { id, lifeline: bar.lifeline, x: bar.x, width: bar.width }
      if (part === 'top') return { ...kept, top: Math.min(nudge(bar.top, dy), bar.bottom - BAR_LEAST), bottom: bar.bottom }
      if (part === 'bottom') return { ...kept, top: bar.top, bottom: Math.max(nudge(bar.bottom, dy), bar.top + BAR_LEAST) }
      // The bar stays on its line, so a side that is pulled out or in changes the width on both sides.
      if (part === 'left' || part === 'right') return { ...kept, width: Math.max(nudge(bar.width ?? BAR_WIDTH, 2 * (part === 'right' ? 1 : -1) * (p.x - start.x)), BAR_WIDTH), top: bar.top, bottom: bar.bottom }
      const top = Math.max(nudge(bar.top, dy), 80)
      // It snaps to a lifeline that is close, and is anywhere else when it is not.
      const centre = centreOf(bar)!
      if (level && along !== 'x') return { id, lifeline: bar.lifeline, x: bar.x, width: bar.width, top, bottom: top + bar.bottom - bar.top }
      const near = lifelineAt(centre + p.x - start.x, BAR_SNAP)
      return { id, lifeline: near?.id ?? '', x: near ? undefined : nudge(centre, p.x - start.x), width: bar.width, top, bottom: top + bar.bottom - bar.top }
    }
    drag(
      (p, shift) => {
        level = shift
        if (!shift) along = null
        if (Math.hypot(p.x - start.x, p.y - start.y) > 3) setBarDrag(next(p))
      },
      (p) => {
        setBarDrag(null)
        if (Math.hypot(p.x - start.x, p.y - start.y) > 3) {
          const { lifeline, x, width, top, bottom } = next(p)
          updateBar(diagramId, id, { lifeline, x, width, top, bottom })
        }
      },
    )
  }

  // The View menu and the keyboard zoom the view, at once, and where it ends up is remembered. Zooming to what is picked fits the
  // lifeline, bars and messages that are picked.
  useViewCommands((command) => {
    const instant = { duration: 0 }
    if (command === 'zoomIn') zoomIn(instant)
    else if (command === 'zoomOut') zoomOut(instant)
    else if (command === 'actualSize') zoomTo(1, instant)
    else if (command === 'fit') fitView({ maxZoom: 1, padding: '5%', ...instant })
    else {
      const boxes = [
        ...bars.filter((b) => selected.includes(b.id)).map((b) => ({ x: centreOf(b)! - (b.width ?? BAR_WIDTH) / 2, y: b.top, width: b.width ?? BAR_WIDTH, height: b.bottom - b.top })),
        ...layout.messages.filter((m) => selected.includes(m.id)).map((m) => ({ x: Math.min(m.fromX, m.toX), y: m.y - 20, width: Math.abs(m.toX - m.fromX) || SELF_WIDTH, height: 40 })),
        ...heads.filter((n) => chosen === n.elementId).map((n) => ({ x: headOf(n).left, y: headOf(n).top, width: headOf(n).width, height: endOf(n) - headOf(n).top })),
      ]
      if (boxes.length === 0) fitView({ maxZoom: 1, padding: '5%', ...instant })
      else {
        const left = Math.min(...boxes.map((b) => b.x))
        const top = Math.min(...boxes.map((b) => b.y))
        fitBounds({ x: left, y: top, width: Math.max(...boxes.map((b) => b.x + b.width)) - left, height: Math.max(...boxes.map((b) => b.y + b.height)) - top }, { padding: '5%', ...instant })
      }
    }
    setTimeout(() => rememberView(diagramId, getViewport()))
  })

  // The sidebar asked for a lifeline: it is shown picked. The view only moves when the lifeline's box is not wholly on
  // screen, and then it keeps the zoom.
  useEffect(() => {
    const head = focus && diagram.nodes.find((n) => n.elementId === focus.id)
    if (!focus || !head) return
    chooseLifeline(focus.id)
    const timer = setTimeout(() => {
      const screen = frame.current?.getBoundingClientRect()
      if (!screen) return
      const from = screenToFlowPosition({ x: screen.left, y: screen.top })
      const to = screenToFlowPosition({ x: screen.right, y: screen.bottom })
      const box = { x: head.x, y: head.y, width: head.width ?? HEAD_WIDTH, height: 70 }
      if (isInView(box, { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y })) return
      setCenter(head.x + box.width / 2, head.y + box.height / 2, { zoom: getZoom(), duration: 250 })
    }, 50)
    return () => clearTimeout(timer)
    // Only a new request should do this, not every change to the diagram.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  // Delete takes away the message or the bar that is picked. Ctrl and C copies a bar, and Ctrl and V pastes it at the pointer,
  // on the lifeline nearest to it.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSettingsOpen()) return // The page over the diagram has the keys.
      const typing = editing || (e.target as HTMLElement).closest('input, [contenteditable]')
      if ((e.ctrlKey || e.metaKey) && !typing) {
        const bar = diagram.bars?.find((b) => selected.includes(b.id))
        if (e.key.toLowerCase() === 'c' && bar) copied.current = { lifeline: bar.lifeline, length: bar.bottom - bar.top, width: bar.width }
        if (e.key.toLowerCase() === 'v' && copied.current && lifelines.length) {
          const { length, lifeline, width } = copied.current
          const point = cursor.current
          const line = point ? lifelines.reduce((best, l) => (Math.abs(l.x - point.x) < Math.abs(best.x - point.x) ? l : best)) : lifelines.find((l) => l.id === lifeline) ?? lifelines[0]
          const top = point ? snap(point.y - length / 2) : snap(Math.max(100, ...(diagram.bars ?? []).filter((b) => b.lifeline === line.id).map((b) => b.bottom)) + 20)
          pickBar(addBar(diagramId, line.id, Math.max(top, 100), Math.max(top, 100) + length, width))
        }
      }
      if (e.key === 'Escape' && !typing && drags.active === 0 && !document.querySelector('[role="menu"]')) pickNone()
      const { bars: pickedBars, fragments: pickedFragments, messages: pickedMessages } = split(selected)
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length && !editing && !(e.target as HTMLElement).closest('input, [contenteditable]')) {
        deleteSequenceItems(diagramId, { bars: pickedBars, messages: pickedMessages, fragments: pickedFragments })
        pickNone()
      }
      if (typing) return
      const command = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey ? e.key.toLowerCase() : ''
      // Select all picks every message and bar. Cut takes the picked bar off and keeps it to paste. Duplicate copies the picked
      // bars a little lower down.
      if (command === 'a') {
        e.preventDefault()
        e.stopImmediatePropagation()
        selectAll()
      } else if (command === 'x' && pickedBars.length) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const bar = diagram.bars!.find((b) => b.id === pickedBars[0])!
        copied.current = { lifeline: bar.lifeline, length: bar.bottom - bar.top, width: bar.width }
        deleteSequenceItems(diagramId, { bars: pickedBars, messages: [] })
        pickNone()
      } else if (command === 'd' && pickedBars.length) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const made = pickedBars.map((id) => diagram.bars!.find((b) => b.id === id)!).map((b) => addBar(diagramId, b.lifeline, b.top + 40, b.bottom + 40, b.width))
        setPicked(diagramId, made.map((id): Picked => ({ kind: 'bar', id })))
      }
      // The arrow keys move what is picked: a step, or a grid square with Shift.
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      if (arrows[e.key] && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const step = e.shiftKey ? GRID : STEP
        const [x, y] = [arrows[e.key][0] * step, arrows[e.key][1] * step]
        const lifeline = chosen ? diagram.nodes.find((n) => n.elementId === chosen) : undefined
        if (lifeline) moveNodes(diagramId, [{ ...lifeline, x: Math.max(LEFT, lifeline.x + x), y: Math.max(0, lifeline.y + y) }], {}, 'nudge')
        else if (selected.length) nudgeSequence(diagramId, { bars: pickedBars, messages: pickedMessages, fragments: pickedFragments }, x, y)
        else return
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [selected, chosen, editing, diagramId, diagram.bars, diagram.fragments, diagram.nodes, messages, lifelines])

  // Saves what was typed in place.
  const save = (text: string) => {
    if (!editing) return
    const value = text.trim()
    if (editing.kind === 'condition' || editing.kind === 'else') {
      updateFragment(diagramId, editing.id, editing.kind === 'condition' ? { condition: value } : { elseCondition: value })
      return
    }
    if (editing.kind === 'name') {
      if (value && value !== nameOf(editing.id)) updateElement(editing.id, { name: value })
      return
    }
    // A call to an operation keeps its name when the field is left empty.
    const message = messages.find((m) => m.id === editing.id)
    if (message && (value || !message.operationId)) updateMessage(diagramId, editing.id, value)
  }

  const editMessage = (id: string) => {
    const m = placed.get(id)
    if (!m) return
    setEditing(m.self ? { kind: 'message', id, x: m.fromX + SELF_WIDTH + 8, y: m.y + SELF_DROP / 2 - 12, centred: false } : { kind: 'message', id, x: (m.fromX + m.toX) / 2, y: m.y - 26, centred: true })
  }

  // A new lifeline or message is opened for typing its name once it has been drawn and has a place.
  const [editSoon, setEditSoon] = useState<{ kind: 'message' | 'name'; id: string } | null>(null)
  useEffect(() => {
    if (!editSoon) return
    if (editSoon.kind === 'message' ? !placed.has(editSoon.id) : !heads.some((h) => h.elementId === editSoon.id)) return
    if (editSoon.kind === 'message') editMessage(editSoon.id)
    else editName(editSoon.id)
    setEditSoon(null)
  })
  const nameNew = (id: string) => {
    chooseLifeline(id)
    setEditSoon({ kind: 'name', id })
  }

  const editName = (id: string) => {
    const n = heads.find((h) => h.elementId === id)
    const el = elements[id]
    if (!n || !el) return
    const top = headOf(n).top + (el.type === 'actor' ? 50 : 15)
    setEditing({ kind: 'name', id, x: lifeX.get(id) ?? 0, y: top, centred: true })
  }

  const messageMenu = (id: string, event: React.MouseEvent) => {
    event.preventDefault()
    pickMessage(id)
    const index = messages.findIndex((m) => m.id === id)
    const message = messages[index]
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: 'Edit', onSelect: () => editMessage(id) },
        { label: 'Reset name width', disabled: message.labelWidth === undefined, onSelect: () => setMessageLabelWidth(diagramId, id, undefined) },
        { label: 'Asynchronous', checked: message.kind === 'async', onSelect: () => setMessageKind(diagramId, id, message.kind === 'async' ? 'call' : 'async') },
        { label: 'Dashed', checked: message.kind === 'return', onSelect: () => setMessageKind(diagramId, id, message.kind === 'return' ? 'call' : 'return') },
        ...(message.kind === 'call'
          ? [{
              label: 'Add return',
              onSelect: () => pickMessage(addMessage(diagramId, { from: message.to, to: message.from, kind: 'return', text: '', y: (placed.get(id)?.y ?? 0) + ROW }, index + 1)),
            }]
          : []),
        'separator',
        { label: 'Delete', shortcut: 'Delete', danger: true, onSelect: () => deleteMessage(diagramId, id) },
      ],
    })
  }

  const headMenu = (id: string, event: React.MouseEvent) => {
    event.preventDefault()
    // The same groups as the menu of a box on the other diagrams: editing, where it is used, then what takes it away.
    setMenu({
      x: event.clientX,
      y: event.clientY,
      items: grouped(
        [{ label: 'Rename', onSelect: () => editName(id) }],
        [usageItem(getModel(), id, diagramId, onShowElement, onOpenTask)],
        [
          { label: 'Remove from diagram', onSelect: () => removeFromDiagram(diagramId, id) },
          { label: 'Delete from model', danger: true, detail: describeUsage(getModel(), id), onSelect: () => askAndDeleteElement(id) },
        ],
      ),
    })
  }

  const lifelineMenu = (id: string, event: React.MouseEvent) => {
    event.preventDefault()
    const y = at(event).y
    setMenu({ x: event.clientX, y: event.clientY, items: [{ label: 'Add activation bar', onSelect: () => pickBar(addBar(diagramId, id, Math.max(snap(y), 80))) }] })
  }

  // A new bar goes in the middle of what is on screen, on the lifeline that was picked, or the one nearest the middle. It can be
  // dragged anywhere from there, and snaps to a lifeline.
  // Dropped from the Palette, it goes on the lifeline nearest to where it was dropped.
  const addFreeBar = (drop?: { x: number; y: number }) => {
    if (drop) return void pickBar(addBar(diagramId, lifelineAt(drop.x, Infinity)!.id, Math.max(snap(drop.y - BAR_LENGTH / 2), 100)))
    const screen = frame.current?.getBoundingClientRect()
    const middle = screen ? screenToFlowPosition({ x: (screen.left + screen.right) / 2, y: (screen.top + screen.bottom) / 2 }) : { x: 0, y: 200 }
    const nearest = lifelines.reduce((best, l) => (Math.abs(l.x - middle.x) < Math.abs(best.x - middle.x) ? l : best))
    const line = chosen && lifeX.has(chosen) ? chosen : nearest.id
    pickBar(addBar(diagramId, line, Math.max(snap(middle.y - BAR_LENGTH / 2), 100)))
  }

  // Right-clicking empty space offers what the toolbar's Add offers, and Select all, as on the other diagrams. A lifeline, bar or message
  // has a menu of its own.
  const paneMenu = (event: React.MouseEvent) => {
    if (event.defaultPrevented || (event.target as HTMLElement).closest('.seq-bar, .seq-handle, .seq-size')) return // A bar has no menu.
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, items: grouped(addItems(), messages.length || diagram.bars?.length || diagram.fragments?.length ? [{ label: 'Select all', shortcut: 'Ctrl+A', onSelect: selectAll }] : []) })
  }

  // What can be added: a new class or actor, and the ones that exist but are not on this diagram. A lifeline dropped from the Palette goes where it was dropped,
  // unless that is on top of another one, and then it goes after the last one.
  const addItems = (drop?: { x: number; y: number }): ContextItem[] => {
    const dropped = drop && { x: Math.max(LEFT, snap(drop.x - HEAD_WIDTH / 2)), y: HEAD_TOP }
    const end = { x: drop && heads.length ? heads[heads.length - 1].x + GAP : LEFT + heads.length * GAP, y: HEAD_TOP }
    const spot = dropped && heads.every((h) => Math.abs(h.x - dropped.x) >= HEAD_WIDTH) ? dropped : end
    const hidden = Object.values(elements).filter((e) => isLifeline(e) && !diagram.nodes.some((n) => n.elementId === e.id))
    return [
      { label: 'Add class', onSelect: () => nameNew(addClass(diagramId, spot)) },
      { label: 'Add actor', onSelect: () => nameNew(addElement(diagramId, 'actor', spot)) },
      ...(heads.length ? [{ label: 'Add activation bar', onSelect: () => addFreeBar(drop) }] : []),
      { label: 'Fragment', items: (['alt', 'loop', 'opt'] as const).map((kind) => ({ label: kind[0].toUpperCase() + kind.slice(1), onSelect: () => addFragmentOf(kind, drop) })) },
      ...(hidden.length ? (['separator'] as const) : []),
      ...hidden.map((e): ContextItem => ({ label: `Add ${e.name}`, detail: 'Existing', onSelect: () => placeElement(diagramId, e.id, spot) })),
    ]
  }

  usePaletteSource((screen) => addItems(screen && at({ clientX: screen.x, clientY: screen.y })))

  const ghost = hover

  // The lifeline a message being drawn would reach, shown picked while it is dragged.
  const reach = draft ? lifelineAt(draft.x) : reconnecting ? lifelineAt(reconnecting.x) : null

  const editedMessage = editing?.kind === 'message' ? messages.find((m) => m.id === editing.id) : undefined

  // The picture is one thing on the canvas, so it moves and zooms like the other diagrams.
  const canvas = () => (
    <div className="sequence-page nodrag" style={{ width, height }} onPointerDown={startMarquee} onPointerMove={(e) => (cursor.current = at(e))} onContextMenu={paneMenu}>
      <svg ref={area} width={width} height={height} role="img" aria-label="Sequence diagram">
        <defs>
          <marker id="seq-call" viewBox="0 0 12 12" refX="12" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0 L12,6 L0,12 z" fill="currentColor" />
          </marker>
          <marker id="seq-return" viewBox="0 0 12 12" refX="12" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M0,0 L12,6 L0,12" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </marker>
        </defs>

        {heads.map((n) => {
          const el = elements[n.elementId]
          const head = headOf(n)
          const x = head.left + head.width / 2
          const renaming = editing?.kind === 'name' && editing.id === n.elementId
          // The line starts at the bottom of the box, or of the name under an actor, so it touches it.
          const start = head.top + (el.type === 'actor' ? 70 : 50)
          const end = endOf(n)
          return (
            <g key={n.elementId} className="seq-lifeline">
              <line className={`seq-line${reach?.id === n.elementId ? ' target' : ''}`} x1={x} y1={start} x2={x} y2={end} />
              <line
                className="seq-hit"
                x1={x}
                y1={start}
                x2={x}
                y2={end}
                onPointerDown={(e) => select(n.elementId, e)}
                onPointerMove={(e) => {
                  if (draft || moving || barDrag || reconnecting || shifting || fragDrag) return
                  keep()
                  // The arrows are beside the lifeline, or beside its outline when it is picked.
                  const picked = chosen === n.elementId
                  setHover({ id: n.elementId, x, left: picked ? head.left - 4 - GHOST : x - OFFSET - GHOST, right: picked ? head.left + head.width + 4 : x + OFFSET, y: Math.min(Math.max(onGrid(at(e).y), start + 10), end - 10) })
                }}
                onPointerLeave={leave}
                onDoubleClick={(e) => pickBar(addBar(diagramId, n.elementId, Math.max(snap(at(e).y - BAR_LENGTH / 2), 80)))}
                onContextMenu={(e) => lifelineMenu(n.elementId, e)}
              />
              <g className={`seq-head${chosen === n.elementId ? ' chosen' : ''}`} onPointerDown={(e) => { chooseLifeline(n.elementId); startMove(n.elementId, e) }} onContextMenu={(e) => headMenu(n.elementId, e)} onDoubleClick={() => editName(n.elementId)}>
                {el.description && <title>{el.description}</title>}
                {el.type === 'actor' ? (
                  <>
                    <rect x={head.left} y={head.top} width={head.width} height={56} fill="transparent" />
                    <g transform={`translate(${x - 18} ${head.top - 2})`} className="seq-figure">
                      <circle cx="18" cy="9" r="7" />
                      <path d="M18 16v16M6 22h24M18 32L8 46M18 32l10 14" />
                    </g>
                    {!renaming && <text x={x} y={head.top + 64} textAnchor="middle" className="seq-name">{el.name}</text>}
                  </>
                ) : (
                  <>
                    <rect x={head.left} y={head.top} width={head.width} height={50} rx={3} className="seq-box" />
                    {!renaming && <text x={x} y={head.top + 30} textAnchor="middle" className="seq-name">:{el.name}</text>}
                  </>
                )}
              </g>
            </g>
          )
        })}

        {/* The outline of the picked lifeline and its points are over every other lifeline, so a box next to it cannot take them. */}
        {heads.filter((n) => chosen === n.elementId).map((n) => {
          const head = headOf(n)
          const end = endOf(n)
          const x = head.left + head.width / 2
          // The middle of the sides of the box, where its width is changed.
          const middle = head.top + (elements[n.elementId].type === 'actor' ? 35 : 25)
          return (
            <g key={`frame-${n.elementId}`} className="seq-frame">
              <rect x={head.left} y={head.top} width={head.width} height={end - head.top} pointerEvents="none" />
              {([['left', false, head.left, head.top], ['right', false, head.left + head.width, head.top], ['left', false, head.left, middle], ['right', false, head.left + head.width, middle], ['left', true, head.left, end], ['right', true, head.left + head.width, end], ['middle', true, x, end]] as const).map(([side, lower, hx, hy]) => (
                <circle key={`${side}-${lower}-${hy}`} className={`seq-size${hy === middle ? ' across' : ''}`} cx={hx} cy={hy} r={4} onPointerDown={(e) => startResize(n.elementId, side, lower, e)} />
              ))}
            </g>
          )
        })}

        {/* The fragments are over the lifelines, so what is written in them can be reached, and under the bars and messages. */}
        {drawingOrder(fragments, selected).map((f) => (
          <FragmentShape
            key={f.id}
            fragment={f}
            picked={selected.includes(f.id)}
            number={(diagram.fragments ?? []).findIndex((x) => x.id === f.id)}
            onPress={(e) => startFragment(f.id, e)}
            onElse={(e) => startElse(f.id, e)}
            onSize={(handle, e) => startFragmentSize(f.id, handle, e)}
            onEdit={(part) => editFragment(f.id, part)}
            onMenu={(e) => fragmentMenu(f.id, e)}
            editing={editing?.id === f.id && (editing.kind === 'condition' || editing.kind === 'else') ? editing.kind : null}
          />
        ))}

        {bars.map((b) => {
          const x = centreOf(b)! - (b.width ?? BAR_WIDTH) / 2
          return (
            <rect key={b.id} className={`seq-bar${selected.includes(b.id) ? ' selected' : ''}`} x={x} y={b.top} width={b.width ?? BAR_WIDTH} height={b.bottom - b.top} onPointerDown={(e) => startBar(b.id, 'bar', e)}
              onPointerMove={(e) => {
                if (draft || moving || barDrag || reconnecting || shifting) return
                keep()
                // The arrow jumps to the anchor in the middle of the sides when it is near it.
                const y = onGrid(at(e).y)
                const anchor = [snap((b.top + b.bottom) / 2)].find((a) => Math.abs(a - y) < 8)
                setHover({ id: b.lifeline, x: centreOf(b)!, left: centreOf(b)! - (b.width ?? BAR_WIDTH) / 2 - BAR_OFFSET - GHOST, right: centreOf(b)! + (b.width ?? BAR_WIDTH) / 2 + BAR_OFFSET, y: anchor ?? Math.min(Math.max(y, b.top + 6), b.bottom - 6), bar: { id: b.id, top: b.top, bottom: b.bottom, width: b.width ?? BAR_WIDTH } })
              }}
              onPointerLeave={leave}
            />
          )
        })}

        {live.map((message) => {
          const m = placed.get(message.id)
          if (!m) return null
          const sign = m.toX >= m.fromX ? 1 : -1
          const x1 = meet(message.from, m.fromX, m.y, sign)
          const x2 = meet(message.to, m.toX, m.y, (-sign) as 1 | -1)
          const label = labelFor(messages.find((x) => x.id === message.id)!)
          const picked = selected.includes(message.id)
          const d = m.self
            ? `M${meet(message.from, m.fromX, m.y, 1)},${m.y} H${m.fromX + SELF_WIDTH} V${m.y + SELF_DROP} H${meet(message.to, m.toX, m.y + SELF_DROP, 1)}`
            : `M${x1},${m.y} H${x2}`
          return (
            <g
              key={message.id}
              className={`seq-message${picked ? ' selected' : ''}${message.kind === 'return' ? ' return' : ''}${message.kind === 'async' ? ' async' : ''}`}
              onPointerDown={(e) => startShift(message.id, e)}
              onDoubleClick={() => editMessage(message.id)}
              onContextMenu={(e) => messageMenu(message.id, e)}
            >
              <path className="seq-hit" d={d} />
              <path className="seq-arrow" d={d} markerEnd={`url(#${message.kind === 'call' ? 'seq-call' : 'seq-return'})`} />
              {picked && selected.length === 1 && (
                <>
                  <circle className="seq-end" cx={m.self ? meet(message.from, m.fromX, m.y, 1) : x1} cy={m.y} r={5} onPointerDown={(e) => startReconnect(message.id, 'from', e)} />
                  <circle className="seq-end" cx={m.self ? meet(message.to, m.toX, m.y + SELF_DROP, 1) : x2} cy={m.self ? m.y + SELF_DROP : m.y} r={5} onPointerDown={(e) => startReconnect(message.id, 'to', e)} />
                </>
              )}
              {editing?.id !== message.id && (() => {
                const own = wordsDrag?.id === message.id ? wordsDrag.width : message.labelWidth
                const lines = messageLines(label, m.fromX, m.toX, m.self, own)
                const wide = messageWidth(label, m.fromX, m.toX, m.self, own)
                const left = m.self ? m.fromX + SELF_WIDTH + 8 : (x1 + x2) / 2 - wide / 2
                const first = m.self ? m.y + SELF_DROP / 2 + 4 - ((lines.length - 1) * WORDS_LINE) / 2 : m.y - 7 - (lines.length - 1) * WORDS_LINE
                const top = first - WORDS_LINE + 3
                const centre = m.self ? left + wide / 2 : (x1 + x2) / 2
                return (
                  <>
                    <text x={m.self ? left : centre} y={first} textAnchor={m.self ? 'start' : 'middle'} className="seq-label">
                      {lines.map((line, i) => <tspan key={i} x={m.self ? left : centre} dy={i === 0 ? 0 : WORDS_LINE}>{line}</tspan>)}
                    </text>
                    {picked && selected.length === 1 && !m.self && (
                      <>
                        <rect className="seq-words-frame" x={centre - wide / 2} y={top} width={wide} height={lines.length * WORDS_LINE} />
                        {([-1, 1] as const).map((side) => (
                          <rect key={side} className="seq-words-handle" x={centre + (side * wide) / 2 - 3} y={top + (lines.length * WORDS_LINE) / 2 - 6} width={6} height={12} onPointerDown={(e) => startWords(message.id, centre, label, m.fromX, m.toX, m.self, e)} />
                        ))}
                      </>
                    )}
                  </>
                )
              })()}
            </g>
          )
        })}

        {/* The ends of the bars are over the messages, so they can be picked. */}
        {bars.map((b) => {
          const x = centreOf(b)! - (b.width ?? BAR_WIDTH) / 2
          return (
            <g key={`ends-${b.id}`}>
              <rect className="seq-handle" x={x} y={b.top - 3} width={b.width ?? BAR_WIDTH} height={6} onPointerDown={(e) => startBar(b.id, 'top', e)} />
              <rect className="seq-handle" x={x} y={b.bottom - 3} width={b.width ?? BAR_WIDTH} height={6} onPointerDown={(e) => startBar(b.id, 'bottom', e)} />
            </g>
          )
        })}

        {/* The arrows that show where a message can start. Dragging one starts the message. */}
        {ghost && !draft && !moving && !barDrag && !sizing && !reconnecting && !shifting && !fragDrag && (
          <g className="seq-ghost">
            <path
              transform={`translate(${ghost.right} ${ghost.y - 11}) rotate(90 11 11) scale(0.9167)`}
              d={ARROW}
              onPointerEnter={keep}
              onPointerLeave={leave}
              onPointerDown={(e) => startDraft(ghost.id, ghost.x, e, ghost.y)}
            />
            <path
              transform={`translate(${ghost.left} ${ghost.y - 11}) rotate(270 11 11) scale(0.9167)`}
              d={ARROW}
              onPointerEnter={keep}
              onPointerLeave={leave}
              onPointerDown={(e) => startDraft(ghost.id, ghost.x, e, ghost.y)}
            />
            {ghost.bar && (
              <>
                {(['left', 'right'] as const).map((part) => (
                  <circle key={part} className="seq-size across" cx={ghost.x + (part === 'right' ? 1 : -1) * (ghost.bar!.width / 2)} cy={snap((ghost.bar!.top + ghost.bar!.bottom) / 2)} r={3} onPointerEnter={keep} onPointerLeave={leave} onPointerDown={(e) => startBar(ghost.bar!.id, part, e)} />
                ))}
                {(['top', 'bottom'] as const).map((part) => (
                  <circle key={part} className="seq-size" cx={ghost.x} cy={ghost.bar![part]} r={3} onPointerEnter={keep} onPointerLeave={leave} onPointerDown={(e) => startBar(ghost.bar!.id, part, e)} />
                ))}
              </>
            )}
          </g>
        )}

        {marquee && <rect className="seq-marquee" x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} />}

        {draft && (
          <g className="seq-draft" pointerEvents="none">
            {(() => {
              // It is drawn the way the message will be, so what is dropped looks like what was shown.
              const fx = draft.fx
              const y = draft.y
              if (draft.from && reach?.id === draft.from) return <path d={`M${meet(draft.from, fx, y, 1)},${y} H${fx + SELF_WIDTH} V${y + SELF_DROP} H${meet(draft.from, fx, y + SELF_DROP, 1)}`} markerEnd="url(#seq-call)" />
              const sign = (reach ? reach.x : draft.x) >= fx ? 1 : -1
              const end = reach ? meet(reach.id, reach.x, y, (-sign) as 1 | -1) : draft.x
              return <path d={`M${meet(draft.from, fx, y, sign)},${y} H${end}`} markerEnd="url(#seq-call)" />
            })()}
          </g>
        )}
      </svg>

      {editing && (
        <div className={`seq-inline${editing.kind === 'name' ? ' name' : ''}`} style={{ left: editing.x, top: editing.y, transform: editing.centred ? 'translateX(-50%)' : undefined }}>
          {editing.kind === 'name' && elements[editing.id]?.type === 'class' && ':'}
          <InlineInput
            label={editing.kind === 'name' ? 'Name' : editing.kind === 'condition' ? 'Condition' : editing.kind === 'else' ? 'Else condition' : 'Message'}
            value={editing.kind === 'name' ? nameOf(editing.id) : editing.kind === 'condition' ? (diagram.fragments?.find((f) => f.id === editing.id)?.condition ?? '') : editing.kind === 'else' ? (diagram.fragments?.find((f) => f.id === editing.id)?.elseCondition ?? '') : editedMessage ? labelFor(editedMessage) : ''}
            placeholder={editing.kind === 'name' ? 'Name' : editing.kind === 'condition' || editing.kind === 'else' ? 'condition' : 'name(): type'}
            onSave={save}
            onDone={() => setEditing(null)}
          />
        </div>
      )}
    </div>
  )

  return (
    <section className="diagram" data-picked={picked.length} data-diagram-id={diagramId}>
      <Toolbar>
        <button className="toolbar-button" aria-label="Add" aria-haspopup="menu" onClick={(e) => setMenu({ ...below(e.currentTarget), items: addItems() })}>
          <PlusIcon />
          <ChevronDownIcon />
        </button>
        <button className="icon-button" aria-label="Undo" data-shortcut={`${mod}Z`} disabled={!canUndo} onClick={undo}><UndoIcon /></button>
        <button className="icon-button" aria-label="Redo" data-shortcut={`${mod}Y`} disabled={!canRedo} onClick={redo}><RedoIcon /></button>
        <PanelToggle />
      </Toolbar>
      <Picture.Provider value={canvas}>
        <ReactFlow
          ref={frame}
          proOptions={{ hideAttribution: true }}
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          panOnDrag={space ? true : [1, 2]}
          panActivationKeyCode={PAN_KEYS}
          zoomOnDoubleClick={false}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(PALETTE_TYPE)) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }}
          onDrop={(e) => {
            const index = e.dataTransfer.getData(PALETTE_TYPE)
            if (index === '') return
            e.preventDefault()
            addFromPalette(Number(index), { x: e.clientX, y: e.clientY })
          }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          onPaneClick={pickNone}
          minZoom={0.2}
          defaultViewport={recalledView(diagramId) ?? { x: 24, y: 24, zoom: 1 }}
          onMoveEnd={(_, view) => rememberView(diagramId, view)}
        >
          <Sheet page={pageBounds([{ x: 0, y: 0, width, height }])} grid={grid} />
          <ZoomReporter />
        </ReactFlow>
      </Picture.Provider>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </section>
  )
}

// The picture is drawn by the sequence diagram itself.
const Picture = createContext<() => React.ReactNode>(() => null)

function SequenceNode(_: NodeProps) {
  return useContext(Picture)()
}

const nodeTypes = { sequence: SequenceNode }

export default function SequenceView({ diagramId, focus, onShowElement, onOpenTask }: ViewProps) {
  return (
    <ReactFlowProvider>
      <Sequence diagramId={diagramId} focus={focus} onShowElement={onShowElement} onOpenTask={onOpenTask} />
    </ReactFlowProvider>
  )
}
