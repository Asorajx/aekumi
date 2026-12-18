import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ConnectionMode, ReactFlow, ReactFlowProvider, ViewportPortal, useEdgesState, useNodesState, useReactFlow,
} from '@xyflow/react'
import type { Connection, Edge, FinalConnectionState, Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { align, distribute, distributeBoth } from '../../shared/align'
import { planArrange, releaseEnds } from '../../shared/arrange'
import type { Placed } from '../../shared/arrange'
import { matchSize } from '../../shared/sizing'
import { groupMates, groupsOf } from '../../shared/groups'
import { alignGuides, descendants } from '../../shared/wireframe'
import { WIRE, WIRE_CATEGORIES, WIRE_KINDS } from '../../shared/wireKinds'
import { WIRE_PATTERNS } from '../../shared/wirePatterns'
import type { Guides } from '../../shared/wireframe'
import type { Alignment, Box, Move } from '../../shared/align'
import { labelSize } from '../../shared/layout'
import type { Direction } from '../../shared/layout'
import { allowedRelationshipTypes, canPlaceInDiagram } from '../../shared/relationshipRules'
import { ARCH_TYPES, isOwned, STEREOTYPES, USE_CASE_TYPES } from '../../shared/schema'
import type { LineLook, Relationship } from '../../shared/schema'
import ContextMenu, { below, grouped } from '../components/ContextMenu'
import type { ContextItem } from '../components/ContextMenu'
import {
  acceptSuggestions, canReverse, groupNodes, resetRoute, reverseRelationship, ungroupNodes, updateLine, addClass, addElement, addNote, addPart, addPattern, arrangeParts, placeEnds, orderPart, addRelationship, arrangeNodes, dismissSuggestions, getModel, moveNodes, pasteAsReference, pasteElements, placeElement, redo, removeElementsFromDiagram, removeFromDiagram, resizeNode, setCompartment, setNoteStyle, setStereotype, sizeNodes, suggestionsFor, undo,
  useHistoryState, useModel,
} from '../core/model'
import { AlignIcon, ArrangeIcon, ArrangeSelectionIcon, ChevronDownIcon, DistributeIcon, GroupIcon, PlusIcon, RedoIcon, SizeIcon, UndoIcon, UngroupIcon } from '../components/icons'
import { askAndDeleteElement } from '../core/confirmDelete'
import { showToast } from '../core/toast'
import { describeUsage } from '../core/usage'
import { clearPicked, setPicked, usePicked } from '../core/selection'
import type { Picked } from '../core/selection'
import { useArrangeDirection, useGrid, useSnap } from '../core/viewSettings'
import { anchorAt, anchorFromHandle } from './anchors'
import { planEnds } from './planEnds'
import { howBad, tidyEnds } from './tidy'
import type { TidyLine } from './tidy'
import type { Label } from './planEnds'
import { keepEnds, routeBetween } from './keepEnds'
import { editLineName } from './lineName'
import AnchoredEdge, { rectOf } from './AnchoredEdge'
import ConnectionLine from './ConnectionLine'
import { ConnectingContext } from './connecting'
import { WireNode } from './WireNode'
import { ACTOR_SIZE, ArchNode, ClassNode, NoteNode, SuggestedNode, TYPE_LABELS, USE_CASE_LABELS, UseCaseNode } from './nodes'
import { ghostSpots } from './ghosts'
import { clipboard } from './clipboard'
import { GRID, pageBounds } from './page'
import { followed, place, STEP } from '../../shared/grid'
import { useSeveralPicked } from './picking'
import Sheet from './Sheet'
import { lineKey } from '../core/reducer'
import { AXIS_LOCK_PX, drags, held, PAN_KEYS, usePanning } from './canvasKeys'
import { connection } from './connecting'
import { createFromItems } from './derivedActions'
import PanelToggle from './PanelToggle'
import { addFromPalette, PALETTE_TYPE, usePaletteSource } from './palette'
import Toolbar from './Toolbar'
import { ZoomReporter } from './zoom'
import { usageItem } from './usageItems'
import { recalledView, rememberView } from '../core/viewport'
import { endPresent, goToScreen, setShown, startPresent, usePresent } from '../core/present'
import { clickEvent, screenOf, visibleIds } from '../../shared/wirePresent'
import type { PresentPart } from '../../shared/wirePresent'
import { useViewCommands } from './viewCommands'
import useStayPut from './useStayPut'
import type { ViewProps } from './diagramViews'
import { lineOf } from './lineStyle'
import { drawnLine, type DrawnLine } from './lineStyle'
import { endTextPlaces, endTextSize, placeLabels } from './labelPlace'
import { LINE_LABELS } from './lineEnds'
import { isInView } from './view'
import { nextBox } from './tabOrder'
import { reuseEdges } from './reuseEdges'
import type { Rect } from './anchors'
import './modeling.css'
import { isSettingsOpen } from '../core/settingsPage'
import { mod } from '../core/shortcuts'

const nodeTypes = { class: ClassNode, arch: ArchNode, actor: UseCaseNode, usecase: UseCaseNode, boundary: UseCaseNode, note: NoteNode, wire: WireNode, suggested: SuggestedNode }

// The kind of node that draws an element.
// How near, in pixels on the screen, a dragged box has to be to line up with another.
const GUIDE_NEAR = 6
// How far the frame of a picked group is outside its boxes.
const GROUP_PAD = 8

const NODE_TYPE = { class: 'class', actor: 'actor', use_case: 'usecase', system_boundary: 'boundary', note: 'note', wire: 'wire' } as const
const edgeTypes = { anchored: AnchoredEdge }


/* =========================
   Diagram
   ========================= */

// How far, in pixels on the screen, a line has to be dragged out of a class before it can come back to the same class.
const FAR_ENOUGH = 40

function Diagram({ diagramId, focus, onSelect, onOpenTask, onOpenDiagram, onShowElement }: ViewProps) {
  const { diagrams, elements, relationships, lines, tasks } = useModel()
  // A relationship as this diagram draws it: what it means, with how this diagram draws it.
  const drawnAs = (r: Relationship): DrawnLine => drawnLine(diagrams[diagramId].type, r, lines[lineKey(diagramId, r.id)])
  const diagram = diagrams[diagramId]
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  // Where the boxes that are dragged were when the drag started.
  const dragStarts = useRef(new Map<string, { x: number; y: number }>())
  const axis = useRef<'x' | 'y' | null>(null) // The one direction a box is kept to while Shift is held.
  const cancelled = useRef(false) // Escape stopped the drag that is going on, so it changes nothing.
  // On a wireframe, the boxes a container carries while it is dragged, how many boxes are dragged, and the guide lines to show.
  const carried = useRef<string[]>([])
  const dragCount = useRef(0)
  const planned = useRef<{ relationships: object; lines: object; elements: object; key: string } | null>(null) // What the lines were last worked out from.
  const lineUpWith = useRef<Rect[]>([]) // The boxes that stay put during a drag.
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] })
  const [gaps, setGaps] = useState<Rect[]>([]) // Marks across the gaps that are equal.
  const connectingRef = useRef(false)
  const connectFrom = useRef<{ x: number; y: number } | null>(null) // Where the line that is being drawn was started, on the screen.
  // The view fits the content when a diagram opens, but an empty diagram stays put when its first element is added.
  const [startedWithNodes] = useState(diagram.nodes.length > 0)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const { fitBounds, fitView, getInternalNode, getNodes, getViewport, getZoom, screenToFlowPosition, setCenter, setViewport, zoomIn, zoomOut, zoomTo } = useReactFlow()
  useStayPut()
  // Where this diagram was last looked at. Coming back to it shows that, and only one that was never opened is fitted to its boxes.
  const [savedView] = useState(() => recalledView(diagramId))
  const frame = useRef<HTMLDivElement>(null)
  // With several things picked, none of them shows its arrows, anchors or toolbar.
  const several = useSeveralPicked(diagramId)
  const space = usePanning() // While Space is down or the hand is on, dragging moves the view instead of picking or moving boxes.
  // What is picked here is kept where every diagram keeps it, for whatever shows or edits the selection.
  const picked = usePicked(diagramId)
  useEffect(() => () => clearPicked(diagramId), [diagramId])
  useEffect(() => () => editLineName(null), [diagramId])

  // Whether Ctrl is held. It is not React state, so pressing it does not redraw the diagram.
  // While it is held, lines ignore the anchors.
  const ctrlRef = useRef(false)
  useEffect(() => {
    const track = (e: KeyboardEvent) => e.key === 'Control' && (ctrlRef.current = e.type === 'keydown')
    const release = () => (ctrlRef.current = false)
    window.addEventListener('keydown', track)
    window.addEventListener('keyup', track)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', track)
      window.removeEventListener('keyup', track)
      window.removeEventListener('blur', release)
    }
  }, [])
  const [connecting, setConnecting] = useState(false)

  const { canUndo, canRedo } = useHistoryState()
  const [grid] = useGrid()
  const [snap] = useSnap()
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [lineMenu, setLineMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [addMenu, setAddMenu] = useState<{ x: number; y: number } | null>(null)
  const [arrangeMenu, setArrangeMenu] = useState<{ x: number; y: number; kind: 'align' | 'distribute' | 'size' | 'direction' } | null>(null)
  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number; at: { x: number; y: number } } | null>(null)
  const [renameId, setRenameId] = useState<string | null>(null)

  // The boxes Tab has been through since the last click, so it does not bounce between two of them.
  const tabTrail = useRef<string[]>([])

  // An element that was just added or chosen is selected once its node exists.
  const pendingSelect = useRef<string | null>(null)
  // Pasted elements are all selected once their nodes exist.
  const pastedSelect = useRef<Set<string>>(new Set())

  // What the diagram this one follows suggests, shown faint under the rest until it is accepted or dismissed.
  const suggestions = suggestionsFor(diagramId)
  const suggestionKey = suggestions.map((c) => c.key).join(',')
  const spots = ghostSpots(suggestions)

  // Rebuild from the model, keeping React Flow's measured sizes.
  useEffect(() => {
    // Read now, because the update below may run after these are cleared.
    const pasted = pastedSelect.current
    const pending = pendingSelect.current
    setNodes((prev) => [
      ...diagram.nodes.map((n) => {
        const old = prev.find((p) => p.id === n.elementId)
        return {
          ...old,
          id: n.elementId,
          type: NODE_TYPE[getModel().elements[n.elementId]?.type as keyof typeof NODE_TYPE] ?? 'arch',
          position: { x: n.x, y: n.y },
          // A system boundary stays behind the use cases in it.
          zIndex: getModel().elements[n.elementId]?.type === 'system_boundary' ? -1 : undefined,
          // A resized box keeps its width, and its height is the least it can be. The sizes React Flow sets while a handle
          // is dragged are cleared, because the model now holds them.
          width: undefined,
          height: undefined,
          // An actor has its own size until it is resized.
          // A part of a wireframe has exactly the size it was given.
          style: getModel().elements[n.elementId]?.type === 'actor' ? { width: n.width ?? ACTOR_SIZE.width, minHeight: n.height ?? ACTOR_SIZE.height } : getModel().elements[n.elementId]?.type === 'wire' ? { width: n.width, height: n.height } : { width: n.width, minHeight: n.height },
          data: {
            elementId: n.elementId,
            width: n.width,
            height: n.height,
            renaming: renameId === n.elementId,
            onEditDone: () => setRenameId(null),
            onResize: (box: { x: number; y: number; width: number; height: number }) => resizeNode(diagramId, n.elementId, box),
            onTabOut: (direction: 1 | -1) => tabTo(n.elementId, direction),
          },
          // A locked part cannot be dragged. The others follow the canvas, which stops boxes moving while the view is being moved.
          draggable: getModel().elements[n.elementId]?.type === 'wire' && (getModel().elements[n.elementId] as { properties: { locked?: boolean } }).properties.locked ? false : undefined,
          selected: pasted.size ? pasted.has(n.elementId) : pending ? n.elementId === pending : old?.selected,
        }
      }),
      ...suggestions.map((c, i): Node => ({
        id: `suggested:${c.key}`,
        type: 'suggested',
        position: spots[i],
        data: {
          name: c.name,
          stereotype: c.stereotype,
          onAccept: () => acceptSuggestions(diagramId, [c.key], { [c.key]: spots[i] }),
          onDismiss: () => dismissSuggestions(diagramId, [c.key]),
        },
        draggable: false,
        selectable: false,
        deletable: false,
        focusable: false,
      })),
    ])
    if (diagram.nodes.some((n) => n.elementId === pendingSelect.current)) pendingSelect.current = null
    if ([...pastedSelect.current].some((id) => diagram.nodes.some((n) => n.elementId === id))) pastedSelect.current = new Set()
  }, [diagram.nodes, renameId, suggestionKey, setNodes])

  // A rename for an element that is gone, for example after Undo, must not reopen if it comes back.
  useEffect(() => {
    if (renameId && !diagram.nodes.some((n) => n.elementId === renameId)) setRenameId(null)
  }, [diagram.nodes, renameId])

  // The sidebar asked for an element: select it. The view only moves when the element is not wholly on screen, and then
  // it keeps the zoom if the element fits.
  useEffect(() => {
    if (!focus || !diagram.nodes.some((n) => n.elementId === focus.id)) return
    pendingSelect.current = focus.id
    setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === focus.id })))
    const timer = setTimeout(() => {
      const node = getInternalNode(focus.id)
      const rect = node && rectOf(node)
      const screen = frame.current?.getBoundingClientRect()
      if (!rect || !screen) return fitView({ nodes: [{ id: focus.id }], maxZoom: 1, duration: 250 })
      const from = screenToFlowPosition({ x: screen.left, y: screen.top })
      const to = screenToFlowPosition({ x: screen.right, y: screen.bottom })
      const view = { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y }
      if (isInView(rect, view)) return
      if (rect.width < view.width && rect.height < view.height) setCenter(rect.x + rect.width / 2, rect.y + rect.height / 2, { zoom: getZoom(), duration: 250 })
      else fitView({ nodes: [{ id: focus.id }], maxZoom: 1, duration: 250 })
    }, 50)
    return () => clearTimeout(timer)
    // Only a new request should do this, not every change to the diagram.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  // An edge shows only when both ends are in this diagram. Lines that end on the same side of a box are spread out,
  // and they follow the boxes while these are dragged.
  useEffect(() => {
    // A drag step that leaves every box where it was gives the same lines, so they are not worked out again.
    const key = `${diagramId}|${[...dragStarts.current.keys()].join()}|${nodes.map((n) => `${n.id},${n.position.x},${n.position.y},${n.measured?.width},${n.measured?.height}`).join(';')}`
    const last = planned.current
    if (last && last.relationships === relationships && last.lines === lines && last.elements === elements && last.key === key) return
    planned.current = { relationships, lines, elements, key }
    const boxes = new Map(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, width: n.measured?.width ?? 0, height: n.measured?.height ?? 0, ...(elements[n.id]?.type === 'use_case' && { ellipse: true }) }]))
    const shown = Object.values(relationships).filter((r) => boxes.has(r.from) && boxes.has(r.to)).map(drawnAs)
    // The ends that are not placed by hand are worked out for the boxes as they are now, so lines straighten while a box is dragged.
    const measured = Object.fromEntries([...boxes].filter(([, b]) => b.width > 0 && b.height > 0))
    const frames = new Set(nodes.filter((n) => elements[n.id]?.type === 'system_boundary').map((n) => n.id))
    // The name of an actor hangs under it, about as wide as its letters, and lines keep clear of it.
    const names = nodes.flatMap((n): Label[] => {
      const box = measured[n.id]
      const el = elements[n.id]
      if (!box || el?.type !== 'actor') return []
      const width = Math.max(box.width, el.name.length * 7.5 + 8)
      return [{ owner: n.id, rect: { x: box.x + box.width / 2 - width / 2, y: box.y + box.height, width, height: 24 } }]
    })
    const spread = planEnds(
      shown
        .filter((r) => r.from !== r.to && measured[r.from] && measured[r.to])
        .map((r) => ({
          id: r.id, fromId: r.from, toId: r.to, from: boxes.get(r.from)!, to: boxes.get(r.to)!, fromAnchor: r.fromAnchor ?? r.drawnFrom, toAnchor: r.toAnchor ?? r.drawnTo,
          manual: r.elbowAt !== undefined || r.elbowOut !== undefined || !!r.bends?.length, plain: r.elbow === false, at: r.elbowAt, out: r.elbowOut,
        })),
      measured,
      frames,
      new Set(dragStarts.current.keys()),
      names,
    )
    // The names on the lines are placed together, along the routes the lines take, clear of boxes and of each other.
    const named = shown.flatMap((r) => {
      const text = r.label || LINE_LABELS[r.type]
      const from = measured[r.from]
      const to = measured[r.to]
      if (!text || r.from === r.to || !from || !to) return []
      const fromAnchor = r.fromAnchor ?? r.drawnFrom ?? spread[r.id]?.from ?? null
      const toAnchor = r.toAnchor ?? r.drawnTo ?? spread[r.id]?.to ?? null
      return [{ id: r.id, size: labelSize(text, r.labelWidth), at: r.labelAt, route: routeBetween(from, to, fromAnchor, toAnchor, lineOf(r).elbow, r.elbowAt ?? spread[r.id]?.at, r.elbowOut ?? spread[r.id]?.out, r.bends) }]
    })
    const covered = [...Object.entries(measured).filter(([id]) => !frames.has(id)).map(([, b]) => b), ...names.map((n) => n.rect)]
    // The numbers and roles at the ends are kept clear of too.
    for (const r of shown) {
      const route = named.find((n) => n.id === r.id)?.route
      if (!route) continue
      const look = lineOf(r)
      const size = 10 + look.width * 2
      const texts = [
        ...endTextPlaces(route[0], route[1], look.start === 'none' ? 0 : size, r.fromMultiplicity, r.fromRole, route),
        ...endTextPlaces(route[route.length - 1], route[route.length - 2], look.end === 'none' ? 0 : size, r.toMultiplicity, r.toRole, route),
      ]
      for (const t of texts) {
        const { width, height } = endTextSize(t.text)
        covered.push({ x: t.x - width / 2, y: t.y - height / 2, width, height })
      }
    }
    const labelPlaces = placeLabels(named, covered)
    // A line that is drawn the same as before keeps its edge object, so only the lines that changed are drawn again.
    setEdges((previous) =>
      reuseEdges(
        previous,
        shown.map((r) => ({
          id: r.id, source: r.from, target: r.to, type: 'anchored',
          data: { diagramId, line: r, fromAnchor: r.fromAnchor ?? r.drawnFrom ?? null, toAnchor: r.toAnchor ?? r.drawnTo ?? null, spread: spread[r.id], labelPlace: labelPlaces[r.id] },
        })),
      ),
    )
  }, [nodes, relationships, lines, elements, setEdges])

  // The page grows when a node is dropped past its edge, not while it is being dragged.
  const page = pageBounds(
    diagram.nodes.map((n) => {
      const size = nodes.find((p) => p.id === n.elementId)?.measured
      return { x: n.x, y: n.y, width: size?.width ?? 0, height: size?.height ?? 0 }
    }),
  )

  const hidden = Object.values(elements).filter(
    (e) => canPlaceInDiagram(diagram.type, e.type) && !isOwned(e) && !diagram.nodes.some((n) => n.elementId === e.id),
  )

  // Copies the selected elements, and pastes new copies of them.
  const selectedIds = () => nodes.filter((n) => n.selected).map((n) => n.id)
  // Keeps the elements, and the places they have now, because a cut takes them off the diagram.
  const keep = (picked: string[], cut: boolean) => {
    // A part of a wireframe is kept with the parts inside it.
    const parents = Object.fromEntries(Object.values(getModel().elements).filter((e) => e.type === 'wire').map((e) => [e.id, e.parentId]))
    const ids = [...new Set(picked.flatMap((id) => [id, ...descendants(parents, id)]))]
    Object.assign(clipboard, {
      diagramId,
      ids,
      spots: getModel().diagrams[diagramId].nodes.filter((n) => ids.includes(n.elementId)),
      notes: ids.map((id) => getModel().elements[id]).filter((e) => e && isOwned(e)).map((e) => structuredClone(e)),
      pastes: 0,
      cut,
    })
  }
  // The element that was right-clicked, or everything that is picked when it is one of them.
  const aboutId = (id: string) => (selectedIds().includes(id) ? selectedIds() : [id])
  const copySelected = () => {
    const ids = selectedIds()
    if (ids.length === 0) return false
    keep(ids, false)
    return true
  }
  // Cutting takes the elements off the diagram, and pasting puts the same ones back where it is asked, here or on another diagram.
  const cutSelected = () => {
    if (!copySelected()) return false
    clipboard.cut = true
    removeElementsFromDiagram(diagramId, clipboard.ids)
    return true
  }
  // Copies the selected elements next to where they are, and leaves the clipboard as it was.
  const duplicateSelected = () => {
    const ids = selectedIds()
    if (ids.length === 0) return false
    pastedSelect.current = new Set(pasteElements(diagramId, ids, diagramId, GRID))
    return true
  }
  // Boxes are grouped on every diagram but a wireframe, which has its own way of holding parts inside parts. A group that is picked whole can be
  // taken apart, and boxes that are not one whole group can be put in one.
  const groupable = diagram.type !== 'wireframe'
  const groupState = (ids: string[]) => {
    const groups = groupsOf(diagram.nodes, ids)
    const whole = groups.length === 1 && groupMates(diagram.nodes, ids).length === ids.length && ids.every((id) => diagram.nodes.find((n) => n.elementId === id)?.groupId === groups[0])
    return { whole, canGroup: groupable && !whole && ids.length >= 2, canUngroup: groupable && groups.length > 0 }
  }
  const groupPicked = (ids: string[]) => {
    const state = groupState(ids)
    if (state.whole) ungroupNodes(diagramId, ids)
    else if (state.canGroup) groupNodes(diagramId, ids)
  }
  // Everything on the diagram is picked.
  const selectAll = () => {
    setNodes((prev) => prev.map((n) => (n.type === 'suggested' ? n : { ...n, selected: true })))
    setEdges((prev) => prev.map((e) => ({ ...e, selected: true })))
  }
  // The picked boxes move a step, or a grid square with Shift, as one undo step however many keys are pressed.
  const nudgeSelected = (dx: number, dy: number) => {
    const moved = nodes.filter((n) => n.selected && n.type !== 'suggested').map((n) => ({ ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }))
    if (moved.length > 0) saveMoves(moved, 'nudge')
    return moved.length > 0
  }
  const pasteCopied = (at?: { x: number; y: number }) => {
    if (clipboard.ids.length === 0) return
    clipboard.pastes += 1
    const added = clipboard.cut
      ? pasteAsReference(clipboard.diagramId, clipboard.ids, diagramId, clipboard.pastes * GRID, at, clipboard.spots, clipboard.notes)
      : pasteElements(clipboard.diagramId, clipboard.ids, diagramId, clipboard.pastes * GRID, at, clipboard.spots, clipboard.notes)
    // What was cut stays on the clipboard until it has been put somewhere, so pasting where it cannot go loses nothing.
    if (added.length > 0) clipboard.cut = false
    pastedSelect.current = new Set(added)
    if (added.length === 1) onSelect(added[0])
  }
  // The same elements are put on this diagram, not copies of them, and the ones that are already here are left out.
  const pasteReferenced = (at?: { x: number; y: number }) => {
    if (clipboard.ids.length === 0) return
    clipboard.pastes += 1
    const added = pasteAsReference(clipboard.diagramId, clipboard.ids, diagramId, clipboard.pastes * GRID, at, clipboard.spots, clipboard.notes)
    if (added.length > 0) clipboard.cut = false
    pastedSelect.current = new Set(added)
    if (added.length === 1) onSelect(added[0])
  }

  // Selects a box and opens its name for typing.
  const editBox = (id: string) => {
    setNodes((prev) => prev.map((n) => ({ ...n, selected: n.id === id })))
    onSelect(id)
    setRenameId(id)
  }

  // Tab after the last field of a box goes to the next box: one that this box points to, then the nearest.
  // Shift+Tab goes back the way it came.
  const tabTo = (from: string, direction: 1 | -1) => {
    const boxes: Record<string, Rect> = {}
    getNodes().filter((n) => n.type !== 'suggested').forEach((n) => (boxes[n.id] = { x: n.position.x, y: n.position.y, width: n.measured?.width ?? 0, height: n.measured?.height ?? 0 }))
    const lines = Object.values(getModel().relationships).filter((r) => r.from in boxes && r.to in boxes)
    const trail = tabTrail.current.at(-1) === from ? tabTrail.current : [from]
    let target: string
    if (direction === -1 && trail.length > 1) {
      target = trail[trail.length - 2]
      tabTrail.current = trail.slice(0, -1)
    } else {
      target = nextBox(from, boxes, lines, trail) ?? from
      tabTrail.current = trail.includes(target) ? [target] : [...trail, target]
    }
    editBox(target)
  }

  // The View menu and the keyboard zoom the view. It is done at once, and where it ends up is remembered.
  useViewCommands((command) => {
    const instant = { duration: 0 }
    if (command === 'zoomIn') zoomIn(instant)
    else if (command === 'zoomOut') zoomOut(instant)
    else if (command === 'actualSize') zoomTo(1, instant)
    else if (command === 'fit') fitView({ maxZoom: 1, padding: '14%', ...instant })
    else if (command === 'present') {
      // The screen of what is picked, or else the one nearest the middle of the view.
      const parts = presentParts()
      const pickedPart = getNodes().find((n) => n.selected && parts.some((p) => p.id === n.id))
      const screens = parts.filter((p) => p.kind === 'screen')
      const box = frame.current?.getBoundingClientRect()
      const middle = box ? screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) : { x: 0, y: 0 }
      const distance = (id: string) => {
        const r = getInternalNode(id) && rectOf(getInternalNode(id)!)
        return r ? Math.hypot(r.x + r.width / 2 - middle.x, r.y + r.height / 2 - middle.y) : Infinity
      }
      const screen = pickedPart ? screenOf(parts, pickedPart.id) : [...screens].sort((a, b) => distance(a.id) - distance(b.id))[0]?.id
      if (screen) startPresent(diagramId, screen)
      return
    }
    else {
      const picked = getNodes().filter((n) => n.selected && n.type !== 'suggested')
      // With nothing picked there is nothing to zoom in on, so it fits the whole diagram, as Fit to window does.
      fitView({ ...(picked.length ? { nodes: picked, maxZoom: 2 } : { maxZoom: 1 }), padding: '14%', ...instant })
    }
    setTimeout(() => rememberView(diagramId, getViewport()))
  })

  // Presenting: one screen on its own, with what a click shows or hides. The view it had is put back when it ends.
  const presentState = usePresent()
  const presenting = presentState && presentState.diagramId === diagramId ? presentState : null
  const presentParts = (): PresentPart[] =>
    diagram.nodes.flatMap((n) => {
      const e = getModel().elements[n.elementId]
      return e?.type === 'wire' ? [{ id: e.id, parentId: e.parentId, kind: e.properties.kind, hidden: e.properties.hidden, events: e.properties.events }] : []
    })
  const visible = useMemo(() => (presenting ? visibleIds(presentParts(), presenting.screenId, presenting.shown) : null), [presenting, diagram.nodes]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownNodes = useMemo(() => (visible ? nodes.map((n) => ({ ...n, hidden: !visible.has(n.id), selected: false })) : nodes), [nodes, visible])
  const viewBefore = useRef<{ x: number; y: number; zoom: number } | null>(null)
  useEffect(() => {
    if (!presenting) return
    viewBefore.current ??= getViewport()
    const timer = setTimeout(() => {
      const node = getInternalNode(presenting.screenId)
      const rect = node && rectOf(node)
      if (rect) fitBounds(rect, { padding: 0.02, duration: 0 })
    }, 50)
    return () => clearTimeout(timer)
  }, [presenting?.screenId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (presenting) return
    if (viewBefore.current) setViewport(viewBefore.current)
    viewBefore.current = null
  }, [!!presenting]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!presenting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      endPresent()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [!!presenting]) // eslint-disable-line react-hooks/exhaustive-deps
  // A click does what the part says: go to a screen, or show or hide a part. A screen on another diagram opens that diagram.
  const clicked = (id: string) => {
    const event = clickEvent(presentParts(), id)
    if (!event?.target) return
    const target = getModel().elements[event.target]
    if (target?.type !== 'wire') return
    if (event.do === 'navigate') {
      const holder = Object.values(getModel().diagrams).find((d) => d.nodes.some((n) => n.elementId === target.id))
      if (!holder) return
      goToScreen(holder.id, target.id)
      if (holder.id !== diagramId) onOpenDiagram(holder.id)
    } else if (event.do === 'open' || event.do === 'show') setShown(target.id, true)
    else if (event.do === 'close' || event.do === 'hide') setShown(target.id, false)
  }

  // Fits the whole screen a part is on into view: the part's top parent, or the part itself when it is a screen.
  const zoomToScreen = (id: string) => {
    let screen = id
    while (getModel().elements[screen]?.parentId) screen = getModel().elements[screen]!.parentId!
    const node = getInternalNode(screen)
    const rect = node && rectOf(node)
    if (rect) fitBounds(rect, { padding: '5%', duration: 250 })
    setTimeout(() => rememberView(diagramId, getViewport()), 300)
  }

  // F2 renames the selected element, and Ctrl+C and Ctrl+V copy and paste.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSettingsOpen()) return // The page over the diagram has the keys.
      // Tab on the canvas stays on the canvas. It goes to the next box instead of out to the buttons around it.
      const inCanvas = (e.target as HTMLElement).closest('.react-flow') && !(e.target as HTMLElement).closest('[contenteditable]')
      if (e.key === 'Tab' && inCanvas) {
        e.preventDefault()
        const chosen = nodes.find((n) => n.selected) ?? nodes.find((n) => n.type !== 'suggested')
        if (!chosen) return
        if (chosen.selected) tabTo(chosen.id, e.shiftKey ? -1 : 1)
        else editBox(chosen.id)
        return
      }
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      // Escape puts away what is picked, unless a menu is open, which it closes instead.
      if (e.key === 'Escape') {
        if (drags.active > 0) return // A handle that is being dragged takes it.
        // A box that is being dragged goes back where it was, and a line that is being drawn is dropped.
        if (dragStarts.current.size > 0 && !cancelled.current) {
          cancelled.current = true
          setNodes((prev) => prev.map((n) => (dragStarts.current.has(n.id) ? { ...n, position: dragStarts.current.get(n.id)! } : n)))
          return
        }
        if (connectingRef.current) {
          connection.cancelled = true
          return
        }
        if (document.querySelector('[role="menu"]')) return
        setNodes((prev) => prev.map((n) => (n.selected ? { ...n, selected: false } : n)))
        setEdges((prev) => prev.map((x) => (x.selected ? { ...x, selected: false } : x)))
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v' && clipboard.ids.length > 0) {
        e.preventDefault()
        e.stopImmediatePropagation()
        pasteReferenced()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'g' && (inCanvas || document.activeElement === document.body)) {
        const ids = selectedIds()
        const state = groupState(ids)
        if (e.shiftKey ? state.canUngroup : state.canGroup) {
          e.preventDefault()
          e.stopImmediatePropagation()
          if (e.shiftKey) ungroupNodes(diagramId, ids)
          else groupNodes(diagramId, ids)
        }
        return
      }
      const command = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey ? e.key.toLowerCase() : ''
      if (command === 'c' || command === 'v') {
        if (command === 'c' ? copySelected() : clipboard.ids.length > 0) {
          e.preventDefault()
          e.stopImmediatePropagation()
          if (command === 'v') pasteCopied()
        }
        return
      }
      // Cut, duplicate and select all work on what is on this diagram, whenever the canvas is in use.
      if (command === 'x' || command === 'd' || command === 'a') {
        if (!inCanvas && document.activeElement !== document.body) return
        e.preventDefault()
        // React Flow keeps track of the keys that are down, and must not be left thinking one of these still is.
        e.stopImmediatePropagation()
        if (command === 'x') cutSelected()
        else if (command === 'd') duplicateSelected()
        else selectAll()
        return
      }
      // The arrow keys move what is picked, before React Flow can do it a different way.
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      if (arrows[e.key] && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const [x, y] = arrows[e.key]
        const step = e.shiftKey ? GRID : STEP
        if (nudgeSelected(x * step, y * step)) {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }
      const chosen = nodes.filter((n) => n.selected)
      // F2 edits the picked element, and Enter also edits a picked note.
      const enterOnNote = e.key === 'Enter' && chosen.length === 1 && (elements[chosen[0].id]?.type === 'note' || elements[chosen[0].id]?.type === 'wire') && (inCanvas || document.activeElement === document.body)
      if (e.key !== 'F2' && !enterOnNote) return
      if (chosen.length !== 1) return
      e.preventDefault()
      setRenameId(chosen[0].id)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [nodes])

  // A new element is selected and ready for its name to be typed.
  // A pattern is picked as a whole and is not opened for typing.
  const pickAdded = (id?: string) => {
    if (!id) return
    pendingSelect.current = id
    onSelect(id)
  }
  const justAdded = (id: string) => {
    pendingSelect.current = id
    setRenameId(id)
    onSelect(id)
  }

  // A group that was dragged together is saved as one step. Lines keep the sides they had, except those that
  // would now go through another box or lie on top of another line.
  // Where a box that is dragged from a start is. With snapping off it is a whole number of steps from the start, and with Shift
  // held it is kept to the direction it first moved in.
  const dragPlace = (start: { x: number; y: number }, position: { x: number; y: number }) => {
    let place = snap ? position : followed(start, position)
    if (!held.shift) {
      axis.current = null
      return place
    }
    const far = AXIS_LOCK_PX / getZoom() // The same distance on the screen at every zoom.
    if (axis.current === null && (Math.abs(place.x - start.x) >= far || Math.abs(place.y - start.y) >= far)) axis.current = Math.abs(place.x - start.x) >= Math.abs(place.y - start.y) ? 'x' : 'y'
    if (axis.current === 'x') place = { x: place.x, y: start.y }
    else if (axis.current === 'y') place = { x: start.x, y: place.y }
    else place = start
    return place
  }
  // The parts inside a part that is dragged go with it, whatever else is dragged.
  const carriedBy = (dragged: Node[]) => {
    const parents = Object.fromEntries(Object.values(getModel().elements).filter((e) => e.type === 'wire').map((e) => [e.id, e.parentId]))
    const going = new Set(dragged.map((n) => n.id))
    return [...new Set(dragged.flatMap((n) => descendants(parents, n.id)))].filter((id) => !going.has(id) && getNodes().some((n) => n.id === id))
  }

  // A dragged box lines up with the edges and middles of the others when it is near them, and the lines that line up are shown.
  const guided = (id: string, at: { x: number; y: number }) => {
    const mine = getInternalNode(id)?.measured
    if (!mine?.width || !mine.height) return at
    const found = alignGuides({ ...at, width: mine.width, height: mine.height }, lineUpWith.current, GUIDE_NEAR / getZoom())
    setGuides(found.guides)
    setGaps(found.gaps)
    return { x: found.x, y: found.y }
  }

  // Where a dragged box is shown and saved. One box on its own lines up with the others, unless Shift holds it to a direction.
  const dragTo = (id: string, start: { x: number; y: number }, position: { x: number; y: number }) => {
    const to = dragPlace(start, position)
    return dragCount.current === 1 && !held.shift ? guided(id, to) : to
  }

  const saveMoves = (dragged: Node[], key?: string) => {
    // A box lands where the drag took it, by the same rules as while it was dragged.
    const moves = dragged.map((n) => {
      const start = dragStarts.current.get(n.id)
      return { elementId: n.id, ...(start ? dragTo(n.id, start, n.position) : n.position) }
    })
    commitMoves(moves, key)
  }

  // Saves boxes at new places as one step. The lines on them keep clear of the boxes, as they do when a box is dragged.
  const commitMoves = (moves: { elementId: string; x: number; y: number }[], key?: string, keepParents = false) => {
    const before: Record<string, Rect> = {}
    const after: Record<string, Rect> = {}
    for (const node of getModel().diagrams[diagramId].nodes) {
      const size = getInternalNode(node.elementId)?.measured
      if (!size?.width || !size.height) continue
      before[node.elementId] = { x: node.x, y: node.y, width: size.width, height: size.height, ...(getModel().elements[node.elementId]?.type === 'use_case' && { ellipse: true }) }
      const move = moves.find((m) => m.elementId === node.elementId)
      after[node.elementId] = { ...before[node.elementId], ...(move && { x: move.x, y: move.y }) }
    }
    const drawn = Object.values(getModel().relationships).filter((r) => before[r.from] && before[r.to]).map(drawnAs)
    const frames = new Set(Object.keys(before).filter((id) => getModel().elements[id]?.type === 'system_boundary'))
    const ends: ReturnType<typeof keepEnds> & Record<string, { bends?: { x: number; y: number }[] }> = keepEnds(before, after, new Set(moves.map((m) => m.elementId)), drawn, frames)
    // The bends of a line go with its boxes when both of them moved the same way. When only one moved, they stay where they were put.
    for (const r of drawn) {
      const [a, b] = [r.from, r.to].map((id) => ({ x: (after[id]?.x ?? 0) - (before[id]?.x ?? 0), y: (after[id]?.y ?? 0) - (before[id]?.y ?? 0) }))
      if (r.bends?.length && (a.x !== 0 || a.y !== 0) && a.x === b.x && a.y === b.y) ends[r.id] = { ...ends[r.id], bends: r.bends.map((p) => ({ x: p.x + a.x, y: p.y + a.y })) }
    }
    moveNodes(diagramId, moves, ends, key, keepParents)
  }

  // A new line starts out on the arrow or cross it was drawn from and the cross it was dropped on. When a box is moved,
  // its ends let go of them and choose crosses that face the other box.
  const onConnect = (c: Connection) =>
    !connection.cancelled &&
    c.source !== c.target && // A line that comes back to the box it left is made when it is let go, which is where it is known how far it was dragged.
    addRelationship(diagramId, c.source, c.target, { drawnFrom: anchorFromHandle(c.sourceHandle) ?? undefined, drawnTo: anchorFromHandle(c.targetHandle) ?? undefined })

  // A line dropped on a box, not on one of its dots, joins to that box and meets the side that faces the other box.
  // With Ctrl held the dots are ignored: the line ends exactly where it was dropped on the box's edge.
  const dropFree = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    setConnecting(false)
    if (connection.cancelled || !state.fromNode || !('clientX' in event)) return
    if (comesBack(event, state)) return
    if (!ctrlRef.current && state.toNode) return // Dropped on a dot, so the line was already made, or the rules refused it.
    const under = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.classList.contains('react-flow__node'))
    const toId = under?.getAttribute('data-id')
    const toNode = toId ? getInternalNode(toId) : undefined
    const rect = toNode && rectOf(toNode)
    if (!toId || !rect || toId === state.fromNode.id) return
    const dropPoint = screenToFlowPosition({ x: event.clientX, y: event.clientY })
    addRelationship(diagramId, state.fromNode.id, toId, { drawnFrom: anchorFromHandle(state.fromHandle?.id) ?? undefined, ...(ctrlRef.current && { toAnchor: anchorAt(rect, dropPoint, true) }) })
  }

  // A line that is dragged out of a class and let go on the same class, on one of its crosses or on the box, comes back to it. It has to be
  // dragged a little way first, so a press that slips is not a line. It starts on the cross it was dragged from, and ends on the cross it is
  // dropped on, or the cross nearest where it is dropped on the box, or at the usual place when that is the same cross.
  const comesBack = (event: MouseEvent, state: FinalConnectionState) => {
    const fromId = state.fromNode!.id
    const under = document.elementsFromPoint(event.clientX, event.clientY).find((el) => el.classList.contains('react-flow__node'))?.getAttribute('data-id')
    // The arrows outside a box start lines, and are not crosses to end one on.
    const onOwnDot = !!state.toHandle && state.toNode?.id === fromId && state.toHandle.id !== state.fromHandle?.id && !state.toHandle.id?.startsWith('arrow-')
    if (!onOwnDot && !(state.toNode == null && under === fromId)) return false
    const start = connectFrom.current
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) < FAR_ENOUGH) return true // Not far enough: nothing is made.
    if (allowedRelationshipTypes(elements[fromId].type, elements[fromId].type, true).length === 0) return true
    const rect = rectOf(getInternalNode(fromId)!)
    const drawnFrom = anchorFromHandle(state.fromHandle?.id) ?? undefined
    let toAnchor = onOwnDot ? anchorFromHandle(state.toHandle!.id) : null
    if (!toAnchor && rect) {
      toAnchor = anchorAt(rect, screenToFlowPosition({ x: event.clientX, y: event.clientY }), ctrlRef.current)
    }
    const same = toAnchor && drawnFrom && toAnchor.side === drawnFrom.side && toAnchor.offset === drawnFrom.offset
    addRelationship(diagramId, fromId, fromId, { drawnFrom, ...(toAnchor && !same ? (ctrlRef.current && !onOwnDot ? { toAnchor } : { drawnTo: toAnchor }) : {}) })
    return true
  }

  // Only connections the rules allow can be drawn, and none snap to an anchor while Ctrl is held. A line from a class to itself is not
  // drawn between a cross and itself.
  const isValidConnection = (c: Connection | Edge) =>
    !ctrlRef.current &&
    !(c.source === c.target && c.sourceHandle === c.targetHandle) &&
    allowedRelationshipTypes(elements[c.source].type, elements[c.target].type, c.source === c.target).length > 0

  // Align and Distribute work on the boxes that are picked, by their size as drawn, and are one undo step each.
  const pickedBoxes = nodes.filter((n) => n.selected && n.type !== 'suggested').length
  const pickedIds = nodes.filter((n) => n.selected && n.type !== 'suggested').map((n) => n.id)
  // A group that is picked whole is shown with a dashed frame round its boxes.
  const groupFrames = groupable
    ? groupsOf(diagram.nodes, pickedIds).flatMap((group) => {
        const members = diagram.nodes.filter((n) => n.groupId === group).map((n) => n.elementId)
        const boxes = nodes.filter((n) => members.includes(n.id))
        if (boxes.length === 0 || !members.every((id) => pickedIds.includes(id))) return []
        const left = Math.min(...boxes.map((n) => n.position.x)) - GROUP_PAD
        const top = Math.min(...boxes.map((n) => n.position.y)) - GROUP_PAD
        const right = Math.max(...boxes.map((n) => n.position.x + (n.measured?.width ?? 0))) + GROUP_PAD
        const bottom = Math.max(...boxes.map((n) => n.position.y + (n.measured?.height ?? 0))) + GROUP_PAD
        return [{ id: group, x: left, y: top, width: right - left, height: bottom - top }]
      })
    : []
  const arrange = (moves: (boxes: Box[], others: Box[]) => Move[]) => {
    // On a wireframe a part that is picked with the part it is inside goes with it, and no part changes the part it is in.
    const wireframe = diagram.type === 'wireframe'
    const holders = (id: string) => {
      const found: string[] = []
      for (let up = (elements[id] as { parentId?: string | null }).parentId; up; up = (elements[up] as { parentId?: string | null }).parentId) found.push(up)
      return found
    }
    const inside = (id: string) => holders(id).some((up) => pickedIds.includes(up))
    // The parts that hold a picked part are not in its way, and neither are the parts inside it.
    const around = (id: string) => inside(id) || pickedIds.some((up) => holders(up).includes(id))
    const drawn = (picked: boolean) => nodes.flatMap((n): Box[] => (!!n.selected === picked && n.type !== 'suggested' && elements[n.id]?.type !== 'system_boundary' && !(wireframe && (picked ? inside(n.id) : around(n.id))) && n.measured?.width && n.measured.height ? [{ id: n.id, x: n.position.x, y: n.position.y, width: n.measured.width, height: n.measured.height }] : []))
    commitMoves(moves(drawn(true), drawn(false)).map((m) => ({ elementId: m.id, x: m.x, y: m.y })), undefined, wireframe)
  }
  const alignItem = (label: string, how: Alignment): ContextItem => ({ label, onSelect: () => arrange((boxes) => align(boxes, how)) })
  const alignItems: ContextItem[] = [alignItem('Left', 'left'), alignItem('Centre', 'centre'), alignItem('Right', 'right'), 'separator', alignItem('Top', 'top'), alignItem('Middle', 'middle'), alignItem('Bottom', 'bottom')]
  const distributeItems: ContextItem[] = [
    { label: 'Horizontally', onSelect: () => arrange((boxes, others) => distribute(boxes, 'horizontal', others)) },
    { label: 'Vertically', onSelect: () => arrange((boxes, others) => distribute(boxes, 'vertical', others)) },
    'separator',
    { label: 'Both', onSelect: () => arrange((boxes, others) => distributeBoth(boxes, others)) },
  ]

  // Arrange puts the boxes in order by their lines: all of them, or only the picked ones when several are picked. The others stay where they are.
  // Lines let go of the places they were put on at the boxes that moved. If the layout cannot be worked out, nothing changes.
  // On an architecture or class diagram, arranging the whole diagram also tidies the lines for the new layout, as one undo step.
  const arrangeable = nodes.filter((n) => n.type !== 'suggested')
  const [direction, setDirection] = useArrangeDirection(diagram.type)
  const [tidying, setTidying] = useState(false)
  const tidiable = diagram.type === 'architecture' || diagram.type === 'class'

  // The boxes as drawn, with the sizes they have been measured at.
  const drawnBoxes = () => Object.fromEntries(arrangeable.filter((n) => n.measured?.width && n.measured?.height).map((n) => [n.id, { x: n.position.x, y: n.position.y, width: n.measured!.width!, height: n.measured!.height! }]))

  // The numbers and roles at the two ends of a line, with the room the end shape takes.
  const endTexts = (d: DrawnLine): TidyLine['texts'] => {
    const look = lineOf(d)
    const size = 10 + look.width * 2
    const from = d.fromMultiplicity || d.fromRole ? { size: look.start === 'none' ? 0 : size, multiplicity: d.fromMultiplicity, role: d.fromRole } : undefined
    const to = d.toMultiplicity || d.toRole ? { size: look.end === 'none' ? 0 : size, multiplicity: d.toMultiplicity, role: d.toRole } : undefined
    return from || to ? { from, to } : undefined
  }

  // The lines Tidy works on. A line has the ends it would have after the changes in `patch`, which are the ends Arrange lets go of.
  const tidyLinesFor = (boxes: ReturnType<typeof drawnBoxes>, patch: Record<string, LineLook> = {}): TidyLine[] =>
    Object.values(relationships).filter((r) => r.from !== r.to && boxes[r.from] && boxes[r.to]).map((r) => {
      const d = { ...drawnAs(r), ...patch[r.id] }
      const text = d.label || LINE_LABELS[d.type]
      return {
        id: d.id, fromId: d.from, toId: d.to, from: boxes[d.from], to: boxes[d.to], fromAnchor: d.fromAnchor ?? d.drawnFrom, toAnchor: d.toAnchor ?? d.drawnTo,
        manual: d.elbowAt !== undefined || d.elbowOut !== undefined || !!d.bends?.length, plain: d.elbow === false, at: d.elbowAt, out: d.elbowOut, bends: d.bends,
        kept: d.labelAt !== undefined, label: text ? labelSize(text, d.labelWidth) : undefined,
        texts: endTexts(d),
      }
    })

  // Tidy runs in turns so the screen stays usable, and what it found is dropped if the diagram changed meanwhile.
  const tidyThen = async (boxes: ReturnType<typeof drawnBoxes>, patch: Record<string, LineLook>, apply: (ends: Awaited<ReturnType<typeof tidyEnds>>) => void) => {
    setTidying(true)
    try {
      const before = getModel()
      const ends = await tidyEnds(tidyLinesFor(boxes, patch), boxes)
      const now = getModel()
      if (now.relationships !== before.relationships || now.lines !== before.lines || now.diagrams[diagramId] !== before.diagrams[diagramId]) return showToast('The diagram changed. Nothing was changed.')
      apply(ends)
    } finally {
      setTidying(false)
    }
  }

  const arrangeDiagram = (chosen?: Direction) => {
    // The boxes of a wireframe are held in parts, so it is arranged part by part from the menu of a part, never as a whole.
    if (diagram.type === 'wireframe') return
    if (chosen) setDirection(chosen)
    const used = pickedBoxes >= 2 ? arrangeable.filter((n) => n.selected) : arrangeable
    const sizeOf = (n: Node) => ({ id: n.id, type: elements[n.id].type, x: n.position.x, y: n.position.y, width: n.measured?.width ?? Number.NaN, height: n.measured?.height ?? Number.NaN })
    const stay = pickedBoxes >= 2 ? arrangeable.filter((n) => !n.selected).map(sizeOf) : []
    const looks = Object.fromEntries(Object.values(lines).filter((l) => l.diagramId === diagramId).map((l) => [l.relationshipId, l]))
    // The numbers and roles at the ends of a line need room between its boxes, as well as its name.
    const endsRoom = (l: Pick<DrawnLine, 'fromMultiplicity' | 'fromRole' | 'toMultiplicity' | 'toRole'>) => {
      const widest = (...texts: (string | undefined)[]) => Math.max(0, ...texts.map((t) => (t ? endTextSize(t).width : 0)))
      const tallest = (...texts: (string | undefined)[]) => (texts.some(Boolean) ? endTextSize('').height : 0)
      const width = widest(l.fromMultiplicity, l.fromRole) + widest(l.toMultiplicity, l.toRole)
      return width ? { width, height: tallest(l.fromMultiplicity, l.fromRole) + tallest(l.toMultiplicity, l.toRole) } : undefined
    }
    const links = Object.values(relationships).map((r) => ({ ...r, ends: endsRoom(r) }))
    let plan = planArrange(diagram.type, used.map(sizeOf), links, chosen ?? direction, stay)
    if (!plan) return showToast('Could not arrange the diagram. Nothing was changed.')
    // Only the boxes that are really put somewhere else let go of the line ends that were drawn on them.
    const releasedFor = (placed: Placed[]) => {
      const moved = placed.filter((p) => {
        const now = used.find((n) => n.id === p.id)
        return !now || now.position.x !== p.x || now.position.y !== p.y || (p.width !== undefined && now.measured?.width !== p.width) || (p.height !== undefined && now.measured?.height !== p.height)
      })
      return releaseEnds(Object.values(relationships), looks, new Set(moved.map((p) => p.id)))
    }
    let released = releasedFor(plan)
    // On a use case diagram the boxes are lined up in columns, unless that leaves any kind of line problem worse than without.
    if (diagram.type === 'usecase' && pickedBoxes < 2) {
      const plain = planArrange(diagram.type, used.map(sizeOf), links, chosen ?? direction, stay, false)
      const problems = (placed: Placed[]) => {
        const boxes = drawnBoxes()
        for (const id of Object.keys(boxes)) if (elements[id]?.type === 'system_boundary') delete boxes[id]
        for (const p of placed) if (boxes[p.id]) boxes[p.id] = { ...boxes[p.id], x: p.x, y: p.y, ...(p.width === undefined ? {} : { width: p.width }), ...(p.height === undefined ? {} : { height: p.height }) }
        return howBad(tidyLinesFor(boxes, released), boxes)
      }
      if (plain) {
        const [lined, unlined] = [problems(plan), problems(plain)]
        if (Object.keys(lined).some((k) => lined[k as keyof typeof lined] > unlined[k as keyof typeof unlined])) {
          plan = plain
          released = releasedFor(plan)
        }
      }
    }
    if (!tidiable || pickedBoxes >= 2) return arrangeNodes(diagramId, plan, released)
    const boxes = drawnBoxes()
    for (const p of plan) if (boxes[p.id]) boxes[p.id] = { ...boxes[p.id], x: p.x, y: p.y, ...(p.width === undefined ? {} : { width: p.width }), ...(p.height === undefined ? {} : { height: p.height }) }
    return tidyThen(boxes, released, (ends) => arrangeNodes(diagramId, plan, released, ends))
  }

  // Tidy lines only gives the lines that the app routes the ends that cross least, and moves no box. Lines with ends, bends or names placed by hand stay as they are.
  const tidyLines = () => {
    const boxes = drawnBoxes()
    return tidyThen(boxes, {}, (ends) => (Object.keys(ends).length === 0 ? showToast('Nothing to tidy.') : placeEnds(diagramId, ends)))
  }

  const directionItems: ContextItem[] = grouped(
    [
      { label: 'Top to bottom', checked: direction === 'TB', onSelect: () => arrangeDiagram('TB') },
      { label: 'Left to right', checked: direction === 'LR', onSelect: () => arrangeDiagram('LR') },
    ],
    tidiable ? [{ label: 'Tidy lines only', onSelect: tidyLines }] : [],
  )

  // Match size gives the picked boxes the widest width or tallest height among them, and Reset size lets them fit their content again.
  // An actor is a fixed figure, so it has no size to match or reset.
  const sizable = nodes.filter((n) => n.selected && n.type !== 'suggested' && elements[n.id]?.type !== 'actor')
  const matchBy = (how: 'width' | 'height' | 'both') => {
    const boxes = sizable.flatMap((n): Box[] => (n.measured?.width && n.measured.height ? [{ id: n.id, x: n.position.x, y: n.position.y, width: n.measured.width, height: n.measured.height }] : []))
    sizeNodes(diagramId, matchSize(boxes, how).map(({ id, ...size }) => ({ elementId: id, ...size })))
  }
  const sizeItems: ContextItem[] = [
    { label: 'Match width', disabled: sizable.length < 2, onSelect: () => matchBy('width') },
    { label: 'Match height', disabled: sizable.length < 2, onSelect: () => matchBy('height') },
    { label: 'Match width and height', disabled: sizable.length < 2, onSelect: () => matchBy('both') },
    'separator',
    { label: 'Reset size', onSelect: () => sizeNodes(diagramId, sizable.map((n) => ({ elementId: n.id, width: null, height: null }))) },
  ]

  // What can be added: new elements, then the ones that exist but are not on this diagram. With a point they
  // go there, snapped to the grid when snapping is on, and without one they step down from the others.
  const snapped = (at?: { x: number; y: number }) =>
    at && snap ? { x: place(at.x, true), y: place(at.y, true) } : at
  // A part of a wireframe added without a point goes near the middle of what is on screen, so it is in view however much is already on the diagram.
  const inView = () => {
    const box = frame.current?.getBoundingClientRect()
    if (!box) return undefined
    const step = (diagram.nodes.length % 8) * 20
    return screenToFlowPosition({ x: box.left + box.width / 2 - 100 + step, y: box.top + box.height / 2 - 40 + step })
  }
  const addItems = (at?: { x: number; y: number }): ContextItem[] => {
    const place = snapped(at ?? (diagram.type === 'wireframe' ? inView() : undefined))
    // A screen is large, so it is centred on the point instead of starting there, and the view is moved out to show all of it when it does not fit.
    const screenPlace = at ? snapped({ x: at.x - WIRE.screen.width / 2, y: at.y - WIRE.screen.height / 2 }) : place
    const addScreen = () => {
      const id = addPart(diagramId, 'screen', screenPlace)
      justAdded(id)
      const box = frame.current?.getBoundingClientRect()
      if (box && (WIRE.screen.width * getZoom() > box.width || WIRE.screen.height * getZoom() > box.height)) setTimeout(() => zoomToScreen(id), 50)
    }
    const create: ContextItem[] =
      diagram.type === 'wireframe'
        ? [
            ...WIRE_CATEGORIES.map((category) => ({
              label: category,
              items: WIRE_KINDS.filter((k) => WIRE[k].category === category).map((k) => ({ label: WIRE[k].label, onSelect: k === 'screen' ? addScreen : () => justAdded(addPart(diagramId, k, place)) })),
            })),
            { label: 'Pattern', items: Object.entries(WIRE_PATTERNS).map(([key, p]) => ({ label: p.label, onSelect: () => pickAdded(addPattern(diagramId, key, place)[0]) })) },
          ]
        : diagram.type === 'class'
        ? [
            { label: 'Add class', onSelect: () => justAdded(addClass(diagramId, place)) },
            ...STEREOTYPES.map((s) => ({ label: `Add ${s} class`, onSelect: () => justAdded(addClass(diagramId, place, s)) })),
          ]
        : diagram.type === 'usecase'
          ? USE_CASE_TYPES.map((t) => ({ label: `Add ${USE_CASE_LABELS[t].toLowerCase()}`, onSelect: () => justAdded(addElement(diagramId, t, place)) }))
          : ARCH_TYPES.map((t) => ({ label: `Add ${TYPE_LABELS[t].toLowerCase()}`, onSelect: () => justAdded(addElement(diagramId, t, place)) }))
    const notes: ContextItem[] = [
      { label: 'Add note', onSelect: () => justAdded(addNote(diagramId, place)) },
      { label: 'Add text', onSelect: () => justAdded(addNote(diagramId, place, 'text')) },
    ]
    const existing: ContextItem[] = hidden.map((e) => ({
      label: `Add ${e.name}`,
      detail: 'Existing',
      onSelect: () => {
        pendingSelect.current = e.id
        placeElement(diagramId, e.id, place)
        onSelect(e.id)
      },
    }))
    return existing.length ? [...create, 'separator', ...notes, 'separator', ...existing] : [...create, 'separator', ...notes]
  }

  usePaletteSource((screen) => addItems(screen && screenToFlowPosition(screen)))

  // The canvas menu also pastes at the click point when something was copied.
  const paneItems = (at: { x: number; y: number }): ContextItem[] => [
    ...addItems(at),
    ...(clipboard.ids.length
      ? (['separator', { label: 'Paste', shortcut: 'Ctrl+V', onSelect: () => pasteCopied(snapped(at)) }, { label: 'Paste as reference', shortcut: 'Ctrl+Shift+V', onSelect: () => pasteReferenced(snapped(at)) }] as ContextItem[])
      : []),
    ...(nodes.length ? (['separator', { label: 'Select all', shortcut: 'Ctrl+A', onSelect: selectAll }] as ContextItem[]) : []),
  ]

  // A line has its name and direction, its route, and the way to take it away.
  const lineItems = (id: string): ContextItem[] => {
    const look = lines[lineKey(diagramId, id)]
    const routed = !!look && (!!look.bends?.length || [look.elbowAt, look.elbowOut, look.fromAnchor, look.toAnchor, look.drawnFrom, look.drawnTo].some((v) => v !== undefined && v !== null))
    const named = !!look && (look.labelAt !== undefined || look.labelWidth !== undefined)
    return grouped(
      [
        { label: 'Edit name', onSelect: () => editLineName(id) },
        { label: 'Reverse direction', disabled: !canReverse(id), onSelect: () => reverseRelationship(id) },
      ],
      [
        { label: 'Reset route', disabled: !routed, onSelect: () => resetRoute(diagramId, id) },
        { label: 'Reset name place', disabled: !named, onSelect: () => updateLine(diagramId, id, { labelAt: undefined, labelWidth: undefined }) },
      ],
      [{ label: 'Delete', shortcut: 'Delete', danger: true, onSelect: () => removeElementsFromDiagram(diagramId, [], [id]) }],
    )
  }

  const menuItems = (id: string): ContextItem[] => {
    const linked = Object.values(tasks).filter((t) => t.elementIds.includes(id))
    const el = elements[id]
    const copyItems: ContextItem[] = [
      { label: 'Cut', shortcut: 'Ctrl+X', onSelect: () => { keep(aboutId(id), true); removeElementsFromDiagram(diagramId, clipboard.ids) } },
      { label: 'Copy', shortcut: 'Ctrl+C', onSelect: () => keep(aboutId(id), false) },
      { label: 'Duplicate', shortcut: 'Ctrl+D', onSelect: () => { pastedSelect.current = new Set(pasteElements(diagramId, aboutId(id), diagramId, GRID)) } },
      ...(groupState(aboutId(id)).whole ? [{ label: 'Ungroup', shortcut: 'Ctrl+Shift+G', onSelect: () => groupPicked(aboutId(id)) }] : groupState(aboutId(id)).canGroup ? [{ label: 'Group', shortcut: 'Ctrl+G', onSelect: () => groupPicked(aboutId(id)) }] : []),
    ]
    // A note belongs to this diagram alone, so it has no usage, no tasks and no delete from the model. Taking it off deletes it.
    if (el?.type === 'note') {
      return grouped(
        [{ label: 'Edit', shortcut: 'F2', onSelect: () => setRenameId(id) }, ...copyItems],
        [
          {
            label: 'Turn into',
            items: [
              { label: 'Note', checked: el.properties.style === 'note', onSelect: () => setNoteStyle(id, 'note') },
              { label: 'Text', checked: el.properties.style === 'text', onSelect: () => setNoteStyle(id, 'text') },
            ],
          },
        ],
        [{ label: 'Delete', shortcut: 'Delete', danger: true, onSelect: () => removeFromDiagram(diagramId, id) }],
      )
    }
    // A part of a wireframe is only on its diagram too. What it is turned into is chosen in the panel.
    if (el?.type === 'wire') {
      return grouped(
        [{ label: 'Edit', shortcut: 'F2', onSelect: () => setRenameId(id) }, ...copyItems],
        [
          { label: 'Bring to front', onSelect: () => orderPart(diagramId, id, 'front') },
          { label: 'Send to back', onSelect: () => orderPart(diagramId, id, 'back') },
          ...(WIRE[el.properties.kind].container ? [{ label: 'Arrange parts', onSelect: () => arrangeParts(diagramId, id) }] : []),
        ],
        [{ label: 'Zoom to screen', onSelect: () => zoomToScreen(id) }],
        [{ label: 'Delete', shortcut: 'Delete', danger: true, onSelect: () => removeFromDiagram(diagramId, id) }],
      )
    }
    // A class can be turned into a boundary, control or entity class, and can leave out its attributes or operations.
    const classItems: ContextItem[] =
      el?.type === 'class'
        ? [
            {
              label: 'Turn into',
              items: [
                ...[...STEREOTYPES, ...(el.properties.stereotype && !(STEREOTYPES as readonly string[]).includes(el.properties.stereotype) ? [el.properties.stereotype] : [])].map((s) => ({ label: s[0].toUpperCase() + s.slice(1), checked: el.properties.stereotype === s, onSelect: () => setStereotype(id, s) })),
                { label: 'None', checked: !el.properties.stereotype, onSelect: () => setStereotype(id) },
              ],
            },
            { label: el.properties.hideAttributes ? 'Add attributes' : 'Remove attributes', onSelect: () => setCompartment(id, 'attributes', !!el.properties.hideAttributes) },
            { label: el.properties.hideOperations ? 'Add operations' : 'Remove operations', onSelect: () => setCompartment(id, 'operations', !!el.properties.hideOperations) },
          ]
        : []
    // Editing first, then what is particular to the kind of element, then where it is used, and last what takes it away.
    return grouped(
      [
        { label: 'Rename', shortcut: 'F2', onSelect: () => setRenameId(id) },
        ...copyItems,
      ],
      classItems,
      [...createFromItems(el, onOpenDiagram), usageItem(getModel(), id, diagramId, onShowElement, onOpenTask)],
      [
        { label: 'Remove from diagram', shortcut: 'Delete', onSelect: () => removeFromDiagram(diagramId, id) },
        { label: 'Delete from model', danger: true, detail: describeUsage({ diagrams, tasks, relationships }, id), onSelect: () => askAndDeleteElement(id) },
      ],
      linked.map((t): ContextItem => ({ label: t.title, detail: 'Open task', onSelect: () => onOpenTask(t.id) })),
    )
  }

  return (
    <section className={`diagram${several ? ' several' : ''}`} data-picked={picked.length} data-diagram-id={diagramId}>
      <Toolbar>
        <button
          className="toolbar-button"
          aria-label="Add"
          aria-haspopup="menu"
          onClick={(e) => setAddMenu(below(e.currentTarget))}
        >
          <PlusIcon />
          <ChevronDownIcon />
        </button>
        {suggestions.length > 0 && (
          <button className="button" onClick={() => acceptSuggestions(diagramId, suggestions.map((c) => c.key), Object.fromEntries(suggestions.map((c, i) => [c.key, spots[i]])))}>
            Accept all
          </button>
        )}
        <button className="icon-button" aria-label="Undo" data-shortcut={`${mod}Z`} disabled={!canUndo} onClick={undo}><UndoIcon /></button>
        <button className="icon-button" aria-label="Redo" data-shortcut={`${mod}Y`} disabled={!canRedo} onClick={redo}><RedoIcon /></button>
        <span className="toolbar-divider" role="separator" aria-orientation="vertical" />
        <button className="toolbar-button" aria-label="Align" aria-haspopup="menu" disabled={pickedBoxes < 2} onClick={(e) => setArrangeMenu({ ...below(e.currentTarget), kind: 'align' })}>
          <AlignIcon />
          <ChevronDownIcon />
        </button>
        <button className="toolbar-button" aria-label="Distribute" aria-haspopup="menu" disabled={pickedBoxes < 3} onClick={(e) => setArrangeMenu({ ...below(e.currentTarget), kind: 'distribute' })}>
          <DistributeIcon />
          <ChevronDownIcon />
        </button>
        <button className="toolbar-button" aria-label="Size" aria-haspopup="menu" disabled={sizable.length < 1} onClick={(e) => setArrangeMenu({ ...below(e.currentTarget), kind: 'size' })}>
          <SizeIcon />
          <ChevronDownIcon />
        </button>
        {diagram.type !== 'wireframe' && (
          <>
            <button className="toolbar-button" aria-label={pickedBoxes === 0 ? 'Arrange Diagram' : 'Arrange Selection'} disabled={pickedBoxes === 1 || arrangeable.length < 2 || tidying} onClick={() => arrangeDiagram()}>
              {pickedBoxes === 0 ? <ArrangeIcon /> : <ArrangeSelectionIcon />}
            </button>
            {diagram.type !== 'usecase' && (
              <button className="icon-button" aria-label="Arrange direction" aria-haspopup="menu" disabled={pickedBoxes === 1 || arrangeable.length < 2 || tidying} onClick={(e) => setArrangeMenu({ ...below(e.currentTarget), kind: 'direction' })}>
                <ChevronDownIcon />
              </button>
            )}
          </>
        )}
        {groupable && <span className="toolbar-divider" role="separator" aria-orientation="vertical" />}
        {groupable && (
          <button className="icon-button" aria-label={groupState(pickedIds).whole ? 'Ungroup' : 'Group'} data-shortcut={groupState(pickedIds).whole ? `${mod}Shift+G` : `${mod}G`} disabled={!groupState(pickedIds).whole && !groupState(pickedIds).canGroup} onClick={() => groupPicked(pickedIds)}>
            {groupState(pickedIds).whole ? <UngroupIcon /> : <GroupIcon />}
          </button>
        )}
        <PanelToggle />
      </Toolbar>
      <ConnectingContext.Provider value={setConnecting}>
      <ReactFlow
        ref={frame}
        proOptions={{ hideAttribution: true }}
        nodes={shownNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        className={connecting ? 'connecting' : undefined}
        onNodesChange={(changes) => {
          // A dragged box moves a whole step at a time from where it started when snapping is off, and keeps to one direction
          // while Shift is held.
          for (const change of changes.getByType('position')) {
            const start = dragStarts.current.get(change.id)
            if (!start || !change.position) continue
            changes.remove(change)
            if (cancelled.current) continue
            const at = dragTo(change.id, start, change.position)
            changes.add({ ...change, position: at })
            for (const id of carried.current) {
              const from = dragStarts.current.get(id)!
              changes.add({ type: 'position', id, position: { x: from.x + at.x - start.x, y: from.y + at.y - start.y }, dragging: true })
            }
          }
          // A box in a group is picked and let go with the rest of its group.
          const chosen = changes.getByType('select')
          for (const change of chosen) {
            for (const id of groupMates(diagram.nodes, [change.id])) {
              if (!chosen.some((c) => c.id === id)) changes.add({ type: 'select', id, selected: change.selected })
            }
          }
          onNodesChange(changes)
        }}
        onSelectionChange={({ nodes: boxes, edges: lines }) =>
          setPicked(diagramId, [...boxes.map((n): Picked => ({ kind: 'element', id: n.id })), ...lines.map((e): Picked => ({ kind: 'relationship', id: e.id }))])
        }
        onNodeDragStart={(_, __, dragged) => {
          cancelled.current = false
          dragStarts.current = new Map(dragged.map((n) => [n.id, { ...n.position }]))
          dragCount.current = dragged.length
          carried.current = diagram.type === 'wireframe' ? carriedBy(dragged) : []
          for (const id of carried.current) dragStarts.current.set(id, { ...getNodes().find((n) => n.id === id)!.position })
          lineUpWith.current = getNodes().flatMap((n) => {
            const size = getInternalNode(n.id)?.measured
            return dragStarts.current.has(n.id) || !size?.width || !size.height ? [] : [{ x: n.position.x, y: n.position.y, width: size.width, height: size.height }]
          })
        }}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={(_, __, dragged) => {
          if (!cancelled.current) saveMoves([...dragged, ...getNodes().filter((n) => carried.current.includes(n.id))])
          dragStarts.current = new Map()
          carried.current = []
          setGuides({ x: [], y: [] })
          setGaps([])
          cancelled.current = false
          axis.current = null
        }}
        onSelectionDragStop={(_, dragged) => saveMoves(dragged)}
        onNodeClick={(_, n) => {
          if (presenting) return clicked(n.id)
          tabTrail.current = []
          onSelect(n.id)
        }}
        onPaneClick={() => {
          tabTrail.current = []
          onSelect(null)
        }}
        onPaneContextMenu={(e) => {
          e.preventDefault()
          const event = e as React.MouseEvent
          setPaneMenu({ x: event.clientX, y: event.clientY, at: screenToFlowPosition({ x: event.clientX, y: event.clientY }) })
        }}
        onNodeContextMenu={(e, n) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY, id: n.id })
        }}
        onEdgeContextMenu={(e, edge) => {
          e.preventDefault()
          // The line is picked first, as it is by a click.
          setNodes((prev) => prev.map((n) => (n.selected ? { ...n, selected: false } : n)))
          setEdges((prev) => prev.map((x) => (!!x.selected === (x.id === edge.id) ? x : { ...x, selected: x.id === edge.id })))
          setLineMenu({ x: e.clientX, y: e.clientY, id: edge.id })
        }}
        onEdgeDoubleClick={(_, edge) => editLineName(edge.id)}
        deleteKeyCode={['Backspace', 'Delete']}
        // A box that is deleted takes its lines with it on the screen, but they stay in the model, as when it is taken off from the menu. Only
        // the lines that were picked are deleted. It is one step, so one Undo brings back all of it.
        onDelete={({ nodes: boxes, edges: lines }) => removeElementsFromDiagram(diagramId, boxes.map((n) => n.id), lines.filter((e) => e.selected).map((e) => e.id))}
        onConnect={onConnect}
        onConnectStart={(event, { nodeId }) => {
          connectFrom.current = 'clientX' in event ? { x: event.clientX, y: event.clientY } : null
          document.querySelector(`.react-flow__node[data-id="${nodeId}"]`)?.setAttribute('data-connect-source', '')
          connection.cancelled = false
          connectingRef.current = true
          setConnecting(true)
        }}
        onConnectEnd={(event, state) => {
          document.querySelector('[data-connect-source]')?.removeAttribute('data-connect-source')
          connectingRef.current = false
          dropFree(event, state)
        }}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={28}
        connectionLineComponent={ConnectionLine}
        isValidConnection={isValidConnection}
        selectionOnDrag={!space && !presenting}
        nodesDraggable={!space && !presenting}
        nodesConnectable={!presenting}
        elementsSelectable={!presenting}
        zoomOnScroll={!presenting}
        elevateNodesOnSelect={diagram.type !== 'wireframe'} // A picked screen stays under its own parts, which are drawn after it.
        panOnDrag={presenting ? false : space ? true : [1, 2]}
        panActivationKeyCode={PAN_KEYS}
        selectionKeyCode={null}
        multiSelectionKeyCode="Shift"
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
        snapToGrid={snap}
        snapGrid={[STEP, STEP]}
        minZoom={0.2}
        fitView={startedWithNodes && !savedView}
        defaultViewport={savedView}
        onMoveEnd={(_, view) => rememberView(diagramId, view)}
        fitViewOptions={{ maxZoom: 1, padding: '14%' }}
      >
        <Sheet page={page} grid={grid} />
        <ViewportPortal>
          {guides.x.map((x) => <div key={`x${x}`} className="guide-line vertical" style={{ transform: `translate(${x}px, -5000px)` }} />)}
          {guides.y.map((y) => <div key={`y${y}`} className="guide-line horizontal" style={{ transform: `translate(-5000px, ${y}px)` }} />)}
          {groupFrames.map((f) => <div key={f.id} className="group-frame" style={{ transform: `translate(${f.x}px, ${f.y}px)`, width: f.width, height: f.height }} />)}
          {gaps.map((g, i) => <div key={`g${i}`} className={`gap-mark ${g.height === 0 ? 'level' : 'upright'}`} style={{ transform: `translate(${g.x}px, ${g.y}px)`, width: g.width || undefined, height: g.height || undefined }} />)}
        </ViewportPortal>
        <ZoomReporter />
      </ReactFlow>
      </ConnectingContext.Provider>
      {arrangeMenu && <ContextMenu x={arrangeMenu.x} y={arrangeMenu.y} items={arrangeMenu.kind === 'align' ? alignItems : arrangeMenu.kind === 'distribute' ? distributeItems : arrangeMenu.kind === 'direction' ? directionItems : sizeItems} onClose={() => setArrangeMenu(null)} />}
      {addMenu && <ContextMenu x={addMenu.x} y={addMenu.y} items={addItems()} onClose={() => setAddMenu(null)} />}
      {paneMenu && <ContextMenu x={paneMenu.x} y={paneMenu.y} items={paneItems(paneMenu.at)} onClose={() => setPaneMenu(null)} />}
      {lineMenu && <ContextMenu x={lineMenu.x} y={lineMenu.y} items={lineItems(lineMenu.id)} onClose={() => setLineMenu(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.id)} onClose={() => setMenu(null)} />}
    </section>
  )
}

// The canvas hooks only work inside this wrapper.
export default function DiagramView(props: ViewProps) {
  return (
    <ReactFlowProvider>
      <Diagram {...props} />
    </ReactFlowProvider>
  )
}
