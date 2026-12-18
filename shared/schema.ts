import { z } from 'zod'
import { DEVICE_NAMES, LAYOUT_ALIGNS, LAYOUT_DIRECTIONS, LAYOUT_SIZES, WIRE_ACTIONS, WIRE_EVENTS, WIRE_KINDS } from './wireKinds'


/* =========================
   Element properties
   ========================= */

export const VISIBILITIES = ['public', 'private', 'protected', 'package'] as const
export const STEREOTYPES = ['boundary', 'control', 'entity'] as const

const Visibility = z.enum(VISIBILITIES)

export const Attribute = z.object({ id: z.string(), name: z.string(), type: z.string(), visibility: Visibility.optional() })
export const Operation = z.object({ id: z.string(), name: z.string(), params: z.string(), type: z.string(), visibility: Visibility.optional() })

// Projects saved before operations existed have none, so they start with an empty list.
export const ClassProps = z.object({
  attributes: z.array(Attribute),
  operations: z.array(Operation).default([]),
  // Any text. Boundary, control and entity are offered as presets.
  stereotype: z.string().optional(),
  // A class does not have to show both lists.
  hideAttributes: z.boolean().optional(),
  hideOperations: z.boolean().optional(),
  // The actor or use case this class was made from, when it was accepted as a suggestion.
  derivedFrom: z.string().optional(),
})
export const ArchProps = z.object({ technology: z.string() })
// Actors, use cases and system boundaries have nothing but a name.
export const UseCaseProps = z.object({})
// A note is a piece of text on one diagram, with a border, or without one as a text box. The text can have line breaks.
export const NOTE_STYLES = ['note', 'text'] as const
export const NoteProps = z.object({ text: z.string(), style: z.enum(NOTE_STYLES) })

// A part of a wireframe. It belongs to one wireframe like a note does, with the part it is inside as its parent. What a part may have depends on its
// kind (WIRE in wireKinds.ts). A target and a reference are ids of other elements, which may be gone, and are then taken to point at nothing.
export const WireEvent = z.object({ on: z.enum(WIRE_EVENTS), do: z.enum(WIRE_ACTIONS), target: z.string().optional(), note: z.string().optional() })
export const WireLayout = z.object({
  direction: z.enum(LAYOUT_DIRECTIONS),
  gap: z.number().optional(),
  padding: z.number().optional(),
  align: z.enum(LAYOUT_ALIGNS).optional(),
  width: z.enum(LAYOUT_SIZES).optional(),
  height: z.enum(LAYOUT_SIZES).optional(),
})
export const WireProps = z.object({
  kind: z.enum(WIRE_KINDS),
  text: z.string(),
  items: z.array(z.string()).optional(),
  required: z.boolean().optional(),
  disabled: z.boolean().optional(),
  checked: z.boolean().optional(),
  validation: z.string().optional(),
  device: z.enum(DEVICE_NAMES).optional(),
  layout: WireLayout.optional(),
  events: z.array(WireEvent).optional(),
  ref: z.string().optional(),
  note: z.string().optional(),
  locked: z.boolean().optional(),
  // A part that holds others grows to hold what is put in it, unless its size is fixed.
  fixed: z.boolean().optional(),
  hidden: z.boolean().optional(),
})


/* =========================
   Model
   ========================= */

export const ARCH_TYPES = ['system', 'container', 'component', 'external_system', 'datastore', 'screen'] as const
export const USE_CASE_TYPES = ['actor', 'use_case', 'system_boundary'] as const
export const DIAGRAM_TYPES = ['class', 'architecture', 'usecase', 'sequence', 'wireframe'] as const
export const RELATIONSHIP_TYPES = ['association', 'aggregation', 'composition', 'generalisation', 'realisation', 'dependency', 'uses', 'realised_by', 'include', 'extend'] as const

// What can be at either end of a line.
export const LINE_ENDS = ['none', 'arrow', 'open', 'triangle', 'diamond', 'filledDiamond'] as const

const elementBase = { id: z.string(), name: z.string(), description: z.string(), parentId: z.string().nullable() }

// The properties must match the type, so a class never carries building-block data.
export const Element = z.union([
  z.object({ ...elementBase, type: z.literal('class'), properties: ClassProps }),
  z.object({ ...elementBase, type: z.enum(ARCH_TYPES), properties: ArchProps }),
  z.object({ ...elementBase, type: z.enum(USE_CASE_TYPES), properties: UseCaseProps }),
  z.object({ ...elementBase, type: z.literal('note'), properties: NoteProps }),
  z.object({ ...elementBase, type: z.literal('wire'), properties: WireProps }),
])

// Where a line meets a node when the user placed it themselves: a side, and how far along it (0 to 1).
// A line with no anchor chooses the side that faces the other node.
export const Anchor = z.object({ side: z.enum(['top', 'right', 'bottom', 'left']), offset: z.number().min(0).max(1) })

// What a relationship means: its kind and its two ends. How it is drawn is a DiagramLine, one for each diagram that shows it.
export const Relationship = z.object({
  id: z.string(),
  type: z.enum(RELATIONSHIP_TYPES),
  from: z.string(),
  to: z.string(),
  // Text on the line: in the middle, and near each end. Kept in the properties of the relationship.
  label: z.string().optional(),
  fromRole: z.string().optional(),
  toRole: z.string().optional(),
  fromMultiplicity: z.string().optional(),
  toMultiplicity: z.string().optional(),
})

// How a line looks on one diagram, so the same relationship can be drawn differently in each. A line with nothing set is
// drawn the automatic way, and looks the way its kind says.
export const LineLook = z.object({
  fromAnchor: Anchor.nullable().optional(),
  toAnchor: Anchor.nullable().optional(),
  // The crosses the line was drawn between. They are where the line starts out, and are let go of when a box is moved.
  drawnFrom: Anchor.nullable().optional(),
  drawnTo: Anchor.nullable().optional(),
  // How the line looks, when the user changed it from what its kind gives.
  dashed: z.boolean().optional(),
  width: z.number().min(0.5).optional(),
  startEnd: z.enum(LINE_ENDS).optional(),
  endEnd: z.enum(LINE_ENDS).optional(),
  elbow: z.boolean().optional(),
  // Where an elbow line bends, as how far along it is from the first box (0) to the second (1). It starts in the middle.
  elbowAt: z.number().min(0).max(1).optional(),
  // How far out the outer part of a line is when both its ends are on the same side, beyond the end that is further out.
  elbowOut: z.number().min(0).optional(),
  // Where the name on the line was put, as a share of the way along it, and how wide it was made.
  labelAt: z.number().min(0).max(1).optional(),
  labelWidth: z.number().min(40).max(400).optional(),
  // Places on the grid that the line goes through, in order from the first box. A line with none is routed by itself.
  bends: z.array(z.object({ x: z.number().finite(), y: z.number().finite() })).max(20).optional(),
})
export const DiagramLine = LineLook.extend({ diagramId: z.string(), relationshipId: z.string() })

// A box with no size fits its content. Once it is resized by hand it keeps the size it was given.
// The boxes of one diagram that have the same groupId are picked and moved together.
export const DiagramNode = z.object({ elementId: z.string(), x: z.number(), y: z.number(), width: z.number().optional(), height: z.number().optional(), groupId: z.string().optional() })
// A message on a sequence diagram: a call from one lifeline to another, or a return. A call to a class is a call to one of its
// operations, which is the operationId. The messages are in the order they happen.
export const Message = z.object({
  id: z.string(),
  // The lifeline an end is joined to, or nothing when it is not. An end that is joined to nothing has a place across of its own.
  from: z.string(),
  to: z.string(),
  fromX: z.number().optional(),
  toX: z.number().optional(),
  // A call waits for the answer, an asynchronous message does not, and a return is the answer.
  kind: z.enum(['call', 'async', 'return']),
  text: z.string(),
  operationId: z.string().optional(),
  // How far down it is drawn, once it was placed or moved. Without one, a message goes in its row, in the order it was added.
  y: z.number().optional(),
  // How wide its words are made by hand. Without one, they wrap to fit between the two lifelines.
  labelWidth: z.number().min(40).max(400).optional(),
})

// A bar on a lifeline that shows it is busy, from top to bottom. It is a part of the diagram of its own, so it can be moved,
// resized and removed.
export const Bar = z.object({ id: z.string(), lifeline: z.string(), x: z.number().optional(), width: z.number().optional(), top: z.number(), bottom: z.number() })

// A fragment on a sequence diagram: a box drawn over the lifelines and messages, with a keyword in its corner and a condition. It is only a
// shape on the picture, like a bar, and is not tied to the messages inside it. An alt has a second part under the line at elseAt.
export const FRAGMENT_KINDS = ['alt', 'loop', 'opt'] as const
export const Fragment = z.object({
  id: z.string(),
  kind: z.enum(FRAGMENT_KINDS),
  left: z.number(),
  right: z.number(),
  top: z.number(),
  bottom: z.number(),
  condition: z.string(),
  elseAt: z.number().optional(),
  elseCondition: z.string().optional(),
})

// A diagram can follow another one, and suggest what to put on it. The suggestions that were dismissed are remembered.
export const Diagram = z.object({
  id: z.string(),
  type: z.enum(DIAGRAM_TYPES),
  name: z.string(),
  sourceId: z.string().optional(),
  dismissed: z.array(z.string()).optional(),
  messages: z.array(Message).optional(),
  bars: z.array(Bar).optional(),
  fragments: z.array(Fragment).optional(),
  nodes: z.array(DiagramNode),
})

export const STATUSES = ['backlog', 'ready', 'in_progress', 'review', 'done'] as const

// A task links to the elements it is about, so the links live on the task.
export const Task = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  status: z.enum(STATUSES),
  position: z.number(),
  elementIds: z.array(z.string()),
})

export type Status = (typeof STATUSES)[number]
export type Task = z.infer<typeof Task>
export type ArchType = (typeof ARCH_TYPES)[number]
export type UseCaseType = (typeof USE_CASE_TYPES)[number]
export type DiagramType = (typeof DIAGRAM_TYPES)[number]
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number]
export type LineEnd = (typeof LINE_ENDS)[number]
export type ElementType = Element['type']
export type Attribute = z.infer<typeof Attribute>
export type Operation = z.infer<typeof Operation>
export type Visibility = (typeof VISIBILITIES)[number]
export type Stereotype = (typeof STEREOTYPES)[number]
export type ClassProps = z.infer<typeof ClassProps>
export type NoteStyle = (typeof NOTE_STYLES)[number]
export type WireProps = z.infer<typeof WireProps>
export type WireEvent = z.infer<typeof WireEvent>
export type Element = z.infer<typeof Element>
export type Anchor = z.infer<typeof Anchor>
export type Relationship = z.infer<typeof Relationship>
export type LineLook = z.infer<typeof LineLook>
export type DiagramLine = z.infer<typeof DiagramLine>
export type DiagramNode = z.infer<typeof DiagramNode>
export type Message = z.infer<typeof Message>
export type Bar = z.infer<typeof Bar>
export type Fragment = z.infer<typeof Fragment>
export type FragmentKind = (typeof FRAGMENT_KINDS)[number]
export type Diagram = z.infer<typeof Diagram>

export type Snapshot = {
  file: string
  untitled: boolean
  elements: Element[]
  relationships: Relationship[]
  diagrams: Diagram[]
  lines?: DiagramLine[] // How each diagram draws its relationships.
  tasks: Task[]
}


/* =========================
   Write operations
   ========================= */

// Each UI change is sent to storage as one of these.
export type Op =
  | { t: 'element'; element: Element }
  | { t: 'elementDelete'; id: string }
  | { t: 'relationship'; relationship: Relationship }
  | { t: 'relationshipDelete'; id: string }
  | { t: 'diagram'; diagram: Omit<Diagram, 'nodes'> }
  | { t: 'task'; task: Task }
  | { t: 'taskDelete'; id: string }
  | { t: 'diagramDelete'; id: string }
  | { t: 'node'; diagramId: string; node: DiagramNode }
  | { t: 'nodeDelete'; diagramId: string; elementId: string }
  | { t: 'line'; line: DiagramLine }
  | { t: 'lineDelete'; diagramId: string; relationshipId: string }

// A note belongs to the one diagram it is on. It is not a part of the model: no usage, no task, no line and no export.
export const isNote = (element: { type: string }) => element.type === 'note'
// A note and a part of a wireframe belong to the one diagram they are on. They are not a part of the model: no usage, no task, no line.
export const isOwned = (element: { type: string }) => element.type === 'note' || element.type === 'wire'

// Which family an element type is in.
export const isArchType = (type: ElementType): type is ArchType => (ARCH_TYPES as readonly string[]).includes(type)
export const isUseCaseType = (type: ElementType): type is UseCaseType => (USE_CASE_TYPES as readonly string[]).includes(type)
