import { useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Position, useInternalNode } from '@xyflow/react'
import type { EdgeProps, InternalNode } from '@xyflow/react'
import { allowedRelationshipTypes } from '../../shared/relationshipRules'
import type { Anchor, LineEnd } from '../../shared/schema'
import { labelSize, wrapLabel } from '../../shared/layout'
import { updateRelationship, useModel } from '../core/model'
import { endpoints, nearestOnEdge, pointOn } from './anchors'
import type { Point, Rect } from './anchors'
import { elbowAxis, elbowSegments, OUTER, outerBend, outerSide, pathCorners } from './elbow'
import { LOOP_FROM, LOOP_TO, loopLabelAt, loopLabelPlace, loopRoute } from './loop'
import ElbowHandle from './ElbowHandle'
import BendHandles from './BendHandles'
import { routeThrough } from './bends'
import { alongRoute, clearShare, endTextPlaces } from './labelPlace'
import LineLabel from './LineLabel'
import { editLineName, nameToKeep, useEditingLine } from './lineName'
import { InlineInput } from './nodes'
import EndHandle from './EndHandle'
import type { Drag } from './ElbowHandle'
import { END_SHAPES, LINE_LABELS } from './lineEnds'
import { roundedPath, trimEnds } from './linePath'
import LineToolbar from './LineToolbar'
import { useSeveralPicked } from './picking'
import { lineOf } from './lineStyle'
import type { DrawnLine } from './lineStyle'


/* =========================
   Anchored line
   ========================= */

const POSITION = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left }
const OPPOSITE = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' } as const

// The measured box of a node, in diagram coordinates. Null until the node has been measured.
export function rectOf(node: InternalNode): Rect | null {
  const { width, height } = node.measured
  if (!width || !height) return null
  return { x: node.internals.positionAbsolute.x, y: node.internals.positionAbsolute.y, width, height, ...(node.type === 'usecase' && { ellipse: true }) }
}

// The spread holds the side and place worked out for an end that was not placed by hand: level with the other end, or apart from other lines.
// It also holds the place of the bend when the usual one would lie on another line.
// The line is the relationship as this diagram draws it, and the diagram it is in.
type EdgeData = { diagramId: string; line: DrawnLine; fromAnchor: Anchor | null; toAnchor: Anchor | null; spread?: { from?: Anchor; to?: Anchor; at?: number; out?: number }; labelPlace?: Point }

// The shape at one end of a line. It is drawn in the colour of the line, and it grows with the line's width. The line
// stops partway into it, so a thick line never shows beside the narrow tip. The reach is how far the line stopped short.
export function EndMarker({ id, shape, size, reach }: { id: string; shape: Exclude<LineEnd, 'none'>; size: number; reach: number }) {
  const { path, fill } = END_SHAPES[shape]
  return (
    <marker id={id} viewBox="0 0 12 12" refX={12 - (reach * 12) / size} refY={6} markerUnits="userSpaceOnUse" markerWidth={size} markerHeight={size} orient="auto-start-reverse">
      <path d={path} fill={fill === 'line' ? 'currentColor' : fill === 'page' ? 'var(--surface)' : 'none'} stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </marker>
  )
}

// Draws a line between two nodes. An end with no anchor of its own meets the side that faces the other
// node, so the line follows along the edges as the nodes are moved around. A selected line has a toolbar.
export default function AnchoredEdge({ id, source, target, data, selected: picked }: EdgeProps) {
  // With several things picked, no line shows its toolbar or handles.
  const several = useSeveralPicked((data as EdgeData).diagramId)
  const typing = useEditingLine(id)
  const selected = picked && !several
  const { elements } = useModel()
  const [dragged, setDragged] = useState<Drag | null>(null) // What the handle has changed while it is dragged.
  const fromNode = useInternalNode(source)
  const toNode = useInternalNode(target)
  const { spread, labelPlace, diagramId, line: relationship, ...kept } = data as EdgeData
  if (!relationship || !fromNode || !toNode) return null

  const from = rectOf(fromNode)
  const to = rectOf(toNode)
  if (!from || !to) return null

  const fromAnchor = dragged?.fromAnchor ?? kept.fromAnchor
  const toAnchor = dragged?.toAnchor ?? kept.toAnchor
  const moving = dragged?.moving
  // A line from a box to itself goes out of one cross and back in at another, round the outside. An end that is being dragged goes to
  // the cross nearest the pointer, and stays where it was while the pointer is over something it cannot go to.
  const loop =
    source === target
      ? loopRoute(from, moving?.end === 'from' && !moving.refused ? nearestOnEdge(from, moving.point) : (fromAnchor ?? LOOP_FROM), moving?.end === 'to' && !moving.refused ? nearestOnEdge(from, moving.point) : (toAnchor ?? LOOP_TO))
      : null
  // A line with bends goes through them. An end that was not placed by hand faces the bend next to it.
  const bends = loop ? [] : (dragged?.bends ?? relationship.bends ?? [])
  const spot = (p: Point): Rect => ({ x: p.x, y: p.y, width: 0, height: 0 })
  const found = bends.length ? { from: endpoints(from, spot(bends[0]), fromAnchor, null).from, to: endpoints(spot(bends[bends.length - 1]), to, null, toAnchor).to } : endpoints(from, to, fromAnchor, toAnchor)
  // An end that has a cross of its own keeps it. The others share the crosses on their side with other lines.
  const ends = bends.length
    ? found
    : {
        from: fromAnchor || !spread?.from ? found.from : spread.from,
        to: toAnchor || !spread?.to ? found.to : spread.to,
      }
  // An end that is being dragged follows the pointer, and meets its class from the side that faces the other end.
  const sides = {
    from: moving?.end === 'from' ? (moving.side ?? OPPOSITE[ends.to.side]) : ends.from.side,
    to: moving?.end === 'to' ? (moving.side ?? OPPOSITE[ends.from.side]) : ends.to.side,
  }
  const start = loop ? loop[0] : moving?.end === 'from' ? moving.point : pointOn(from, ends.from)
  const end = loop ? loop[loop.length - 1] : moving?.end === 'to' ? moving.point : pointOn(to, ends.to)

  const look = lineOf(relationship)
  // While the end is over something it cannot be moved to, the line shows it, in red.
  const refused = !!moving?.refused
  const outer = look.elbow && !loop && !bends.length ? outerSide(sides.from, sides.to) : null
  const offset = dragged?.out ?? relationship.elbowOut ?? spread?.out ?? OUTER
  const axis = look.elbow && !loop && !bends.length ? (elbowAxis(sides.from, sides.to) ?? outer?.axis ?? null) : null
  const bent = bends.length ? routeThrough(start, sides.from, bends, end, sides.to, look.elbow) : null
  const middle = bent ? alongRoute(bent, 0.5) : null
  const [path, middleX, middleY] = loop
    ? ['', loopLabelAt(loop).x, loopLabelAt(loop).y]
    : bent
    ? ['', middle!.x, middle!.y]
    : look.elbow
    ? getSmoothStepPath({
        sourceX: start.x,
        sourceY: start.y,
        sourcePosition: POSITION[sides.from],
        targetX: end.x,
        targetY: end.y,
        targetPosition: POSITION[sides.to],
        borderRadius: 3,
        offset,
        stepPosition: dragged?.fraction ?? relationship.elbowAt ?? spread?.at ?? 0.5,
      })
    : [`M${start.x},${start.y}L${end.x},${end.y}`, (start.x + end.x) / 2, (start.y + end.y) / 2]

  // The parts of the line that can be grabbed. A line with one corner has a part at each box, and no moving part.
  const bend = outer ? outerBend(outer.axis, outer.sign, start, end, offset) : axis === 'x' ? middleX : middleY
  const corners = loop ? loop.slice(1, -1) : bent ? bent.slice(1, -1) : look.elbow ? pathCorners(path) : []
  const segments = loop ? [] : axis
    ? elbowSegments(axis, start, end, bend)
    : corners.length === 1
      ? [
          { part: 'from' as const, a: start, b: corners[0] },
          { part: 'to' as const, a: corners[0], b: end },
        ]
      : []

  // The toolbar sits above the highest point of the line, so it never covers a part that can be dragged.
  const top = Math.min(start.y, end.y, ...corners.map((c) => c.y))

  // The ends grow a little with the width of the line.
  const size = 10 + look.width * 2

  // The role and the multiplicity at each end are a little way along the line from it, on either side of it: the multiplicity on one
  // side, and the role on the other. Each text is placed by its edge, so it clears the end shape and the line, whatever its length.
  const endTexts = [
    ...endTextPlaces(start, corners[0] ?? end, look.start === 'none' ? 0 : size, relationship.fromMultiplicity, relationship.fromRole, [start, ...corners, end]).map((t) => ({ ...t, key: `start-${t.key}` })),
    ...endTextPlaces(end, corners[corners.length - 1] ?? start, look.end === 'none' ? 0 : size, relationship.toMultiplicity, relationship.toRole, [start, ...corners, end]).map((t) => ({ ...t, key: `end-${t.key}` })),
  ]
  // The line stops halfway into a filled or hollow shape, where the shape is wider than the line. An open arrow has
  // no inside, so its line goes to the tip.
  const reaches = (shape: LineEnd) => (shape === 'none' || shape === 'open' ? 0 : size / 2)
  const trimmed = trimEnds([start, ...corners, end], reaches(look.start), reaches(look.end))
  // The name of a loop is beside the line, clear of the numbers at its ends. The name of any other line is on its middle.
  const labelText = relationship.label || LINE_LABELS[relationship.type] || ''
  const named = loop ? loopLabelPlace(loop, from, endTexts, { x: labelSize(labelText).width / 2, y: labelSize(labelText).height / 2 }) : (!moving && !dragged && labelPlace) || { x: middleX, y: middleY }
  // A name that was put somewhere stays that share of the way along the line, however the line runs now.
  const route = [start, ...corners, end]
  const nameAt = !loop && relationship.labelAt !== undefined ? alongRoute(route, clearShare(route, relationship.labelAt, labelSize(labelText, relationship.labelWidth))) : named
  const startId = `${id}-start`
  const endId = `${id}-end`

  return (
    <>
      <defs style={refused ? { color: 'var(--danger)' } : undefined}>
        {look.start !== 'none' && <EndMarker id={startId} shape={look.start} size={size} reach={trimmed.start} />}
        {look.end !== 'none' && <EndMarker id={endId} shape={look.end} size={size} reach={trimmed.end} />}
      </defs>
      <BaseEdge
        id={id}
        path={roundedPath(trimmed.points, 3)}
        markerStart={look.start === 'none' ? undefined : `url(#${startId})`}
        markerEnd={look.end === 'none' ? undefined : `url(#${endId})`}
        style={{ strokeWidth: look.width, strokeDasharray: refused ? '4 3' : look.dashed ? '8 5' : undefined, color: refused ? 'var(--danger)' : undefined }}
        interactionWidth={14}
      />
      {(relationship.label || LINE_LABELS[relationship.type] || endTexts.length > 0) && (
        <EdgeLabelRenderer>
          {labelText && !typing && (loop ? (
            <div className="line-label nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${named.x}px, ${named.y}px)` }}>
              {wrapLabel(labelText)}
            </div>
          ) : (
            <LineLabel diagramId={diagramId} id={id} text={labelText} at={nameAt} route={route} width={relationship.labelWidth} selected={!!selected} />
          ))}
          {endTexts.map((t) => (
            <div key={t.key} className="line-label line-end-text nodrag nopan" data-end={t.key} style={{ transform: `translate(-50%, -50%) translate(${t.x}px, ${t.y}px)` }}>
              {t.text}
            </div>
          ))}
        </EdgeLabelRenderer>
      )}
      {typing && (
        <EdgeLabelRenderer>
          <div className="line-label line-name line-name-edit nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${(loop ? named : nameAt).x}px, ${(loop ? named : nameAt).y}px)` }}>
            <InlineInput
              label="Edit name"
              value={labelText}
              onSave={(text) => {
                const kept = nameToKeep(text, relationship.label ?? '', LINE_LABELS[relationship.type] ?? '')
                if (kept !== null) updateRelationship(relationship.id, { label: kept })
              }}
              onDone={() => editLineName(null)}
            />
          </div>
        </EdgeLabelRenderer>
      )}
      {moving?.refused && (
        <EdgeLabelRenderer>
          <div className="refusal-tip nodrag nopan" style={{ transform: `translate(-50%, 0) translate(${moving.point.x}px, ${moving.point.y + 18}px)` }}>
            {moving.refused}
          </div>
        </EdgeLabelRenderer>
      )}
      {selected && (
        <EdgeLabelRenderer>
          {!moving && !loop && <BendHandles diagramId={diagramId} id={id} route={[start, ...corners, end]} bends={bends} onDrag={(list) => setDragged(list ? { bends: list } : null)} />}
          {!moving && segments.length > 0 && (
            <ElbowHandle
              diagramId={diagramId}
              id={id}
              axis={axis ?? undefined}
              segments={segments}
              start={start}
              end={end}
              outer={outer?.sign}
              fromBox={from}
              toBox={to}
              fromSide={sides.from}
              toSide={sides.to}
              onDrag={setDragged}
            />
          )}
          <EndHandle diagramId={diagramId} id={id} end="from" at={start} onDrag={setDragged} blocked={loop ? { elementId: source, anchor: toAnchor ?? LOOP_TO } : undefined} />
          <EndHandle diagramId={diagramId} id={id} end="to" at={end} onDrag={setDragged} blocked={loop ? { elementId: source, anchor: fromAnchor ?? LOOP_FROM } : undefined} />
          <LineToolbar
            diagramId={diagramId}
            id={id}
            relationship={relationship}
            look={look}
            kinds={allowedRelationshipTypes(elements[relationship.from].type, elements[relationship.to].type, relationship.from === relationship.to)}
            x={middleX}
            y={top}
          />
        </EdgeLabelRenderer>
      )}
    </>
  )
}
