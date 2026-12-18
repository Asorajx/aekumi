import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { allowedRelationshipTypes } from '../../shared/relationshipRules'
import { ChevronRightIcon } from '../components/icons'
import { DIAGRAM_KINDS } from '../../shared/diagramKinds'
import { NOTE_STYLES, STEREOTYPES } from '../../shared/schema'
import { DEVICE_LABELS, DEVICE_NAMES, DEVICES, hasField, LAYOUT_ALIGNS, LAYOUT_DIRECTIONS, TARGET_ACTIONS, WIRE, WIRE_ACTIONS, WIRE_EVENTS, WIRE_KINDS } from '../../shared/wireKinds'
import type { WireKind } from '../../shared/wireKinds'
import { diagramLines, projectLines } from '../../shared/templateStats'
import { isOwned } from '../../shared/schema'
import type { NoteStyle, WireEvent } from '../../shared/schema'
import { canReverse, reverseRelationship, setMessageKind, setMessageOperation, setDevice, setNoteStyle, setNoteText, setPart, setRelationshipType, setStereotype, setTechnology, updateElement, updateFragment, updateLine, updateMessage, updateRelationship, useModel } from '../core/model'
import type { RelationshipText } from '../core/model'
import { lineKey } from '../core/reducer'
import { usePicked } from '../core/selection'
import { hosts } from '../shell/dockHosts'
import { sourceOf } from '../core/templateImport'
import { diagramsWith, tasksWith } from '../core/usage'
import { formatOperation } from './attributeText'
import { KIND_LABELS } from './lineEnds'
import { lineOf } from './lineStyle'
import { drawnLine, type DrawnLine } from './lineStyle'
import { TYPE_LABELS, USE_CASE_LABELS } from './nodes'
import StatLine from './StatLine'
import { labelOf } from './sequence'


/* =========================
   Fields
   ========================= */

type FieldProps = {
  label: string
  value: string
  onChange?: (value: string) => void // Called as it is typed in.
  onCommit?: (value: string) => void // Called when it is left, or Enter is pressed.
  multiline?: boolean
  suggestions?: readonly string[] // Offered under the field while it is being typed in. Any other text can still be typed.
  listAll?: boolean // Every suggestion is shown when the field is entered, until something is typed.
}

// A text field that keeps what is being typed until it is left, so a field can be empty for a moment while it is typed in. Escape
// puts back what was there when it was entered, and Enter leaves it. A description has lines, so it is left with Ctrl+Enter.
function Field({ label, value, onChange, onCommit, multiline = false, suggestions, listAll = false }: FieldProps) {
  const [draft, setDraft] = useState(value)
  const [open, setOpen] = useState(false)
  const focused = useRef(false)
  const entered = useRef(value)

  // A change from elsewhere, such as Undo, shows at once, unless the field is being typed in.
  useEffect(() => {
    if (!focused.current) setDraft(value)
  }, [value])

  const type = (next: string) => {
    setDraft(next)
    onChange?.(next)
  }
  const leave = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      setDraft(entered.current)
      onChange?.(entered.current)
      e.currentTarget.blur()
    } else if (e.key === 'Enter' && (!multiline || e.ctrlKey)) {
      e.preventDefault()
      e.currentTarget.blur()
    }
  }
  const shared = {
    value: draft,
    onFocus: () => {
      focused.current = true
      setOpen(true)
      entered.current = value
    },
    onBlur: () => {
      focused.current = false
      setOpen(false)
      onCommit?.(draft)
      setDraft(value)
    },
    onKeyDown: leave,
  }

  const untouched = listAll && draft === entered.current
  const offered = open ? (suggestions ?? []).filter((s) => untouched || (s !== draft && s.toLowerCase().includes(draft.toLowerCase()))) : []
  const pick = (suggestion: string) => {
    type(suggestion)
    onCommit?.(suggestion)
    setOpen(false)
  }

  return (
    <label>
      {label}
      {multiline ? <textarea {...shared} rows={3} onChange={(e) => type(e.target.value)} /> : <input {...shared} onChange={(e) => type(e.target.value)} />}
      {offered.length > 0 && (
        <div className="field-suggestions" onMouseDown={(e) => e.preventDefault()}>
          {offered.map((suggestion) => <button key={suggestion} type="button" tabIndex={-1} className="panel-link" onClick={() => pick(suggestion)}>{suggestion}</button>)}
        </div>
      )}
    </label>
  )
}


/* =========================
   An element
   ========================= */

const KIND_NAME = (type: string) => (type === 'class' ? 'Class' : type in TYPE_LABELS ? TYPE_LABELS[type as keyof typeof TYPE_LABELS] : USE_CASE_LABELS[type as keyof typeof USE_CASE_LABELS])

type UseProps = { diagramId: string; onShowElement: (elementId: string, diagramId: string) => void; onOpenTask: (taskId: string) => void }

// Where an element is used: the diagrams it is on, and the tasks it is linked to. It opens and closes.
function Usages({ elementId, diagramId, onShowElement, onOpenTask }: UseProps & { elementId: string }) {
  const model = useModel()
  const diagrams = diagramsWith(model, elementId)
  const tasks = tasksWith(model, elementId)
  return (
    <details className="panel-usages" open>
      <summary className="section-label">
        Usages
        <ChevronRightIcon size={12} />
      </summary>
      {diagrams.length + tasks.length === 0 && <p className="panel-note">Not used</p>}
      {diagrams.map((d) => (
        <button key={d.id} className="panel-link" aria-current={d.id === diagramId || undefined} onClick={() => onShowElement(elementId, d.id)}>
          {d.name}
          <span className="panel-link-detail">{DIAGRAM_KINDS[model.diagrams[d.id].type].label}</span>
        </button>
      ))}
      {tasks.map((t) => (
        <button key={t.id} className="panel-link" onClick={() => onOpenTask(t.id)}>
          {t.title}
          <span className="panel-link-detail">Task</span>
        </button>
      ))}
    </details>
  )
}

// A note is only on its diagram, so it has no name, description or usages: only its text and style.
function NoteSection({ id }: { id: string }) {
  const { elements } = useModel()
  const el = elements[id]
  if (el?.type !== 'note') return null
  return (
    <>
      <div className="section-label">Note</div>
      <Field label="Text" value={el.properties.text} multiline onCommit={(text) => setNoteText(id, text)} />
      <label>
        Style
        <select value={el.properties.style} onChange={(e) => setNoteStyle(id, e.target.value as NoteStyle)}>
          {NOTE_STYLES.map((s) => <option key={s} value={s}>{s === 'note' ? 'Note' : 'Text'}</option>)}
        </select>
      </label>
    </>
  )
}

// What a part does when it is used: go to a screen, open or close a modal, show or hide a part, or what happens in words. A target is a part on
// any wireframe, and a screen can be gone to from another wireframe.
function Events({ id, events, onShowElement }: { id: string; events: WireEvent[]; onShowElement: UseProps['onShowElement'] }) {
  const { elements, diagrams } = useModel()
  const targets = (action: string) =>
    Object.values(diagrams).flatMap((d) =>
      d.nodes
        .map((n) => elements[n.elementId])
        .filter((e) => e?.type === 'wire' && e.id !== id && (action === 'navigate' ? e.properties.kind === 'screen' : action === 'open' || action === 'close' ? e.properties.kind === 'modal' : true))
        .map((e) => ({ id: e.id, label: `${d.name}: ${e.type === 'wire' ? e.properties.text || WIRE[e.properties.kind].label : ''}` })),
    )
  const set = (i: number, next: WireEvent) => setPart(id, { events: events.map((e, j) => (j === i ? next : e)) })
  return (
    <>
      <div className="section-label">Events</div>
      {events.map((event, i) => (
        <div key={i} className="panel-event">
          <select aria-label="Event" value={event.on} onChange={(e) => set(i, { ...event, on: e.target.value as WireEvent['on'] })}>
            {WIRE_EVENTS.map((on) => <option key={on} value={on}>{on[0].toUpperCase() + on.slice(1)}</option>)}
          </select>
          <select
            aria-label="Action"
            value={event.do}
            onChange={(e) => set(i, { on: event.on, do: e.target.value as WireEvent['do'], ...(e.target.value === 'note' ? { note: event.note } : {}) })}
          >
            {WIRE_ACTIONS.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
          </select>
          {TARGET_ACTIONS.includes(event.do) && (
            <select aria-label="Target" value={event.target ?? ''} onChange={(e) => set(i, { ...event, target: e.target.value || undefined })}>
              <option value="">None</option>
              {event.target && !elements[event.target] && <option value={event.target}>Missing</option>}
              {targets(event.do).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          )}
          {event.do === 'note' && <Field label="Note" value={event.note ?? ''} onCommit={(note) => set(i, { ...event, note: note || undefined })} />}
          {event.do === 'navigate' && event.target && elements[event.target] && (
            <button className="button" onClick={() => onShowElement(event.target!, Object.values(diagrams).find((d) => d.nodes.some((n) => n.elementId === event.target))!.id)}>Go to</button>
          )}
          <button className="button" onClick={() => setPart(id, { events: events.length > 1 ? events.filter((_, j) => j !== i) : undefined })}>Remove</button>
        </div>
      ))}
      <button className="button" onClick={() => setPart(id, { events: [...events, { on: 'click', do: 'navigate' }] })}>Add event</button>
    </>
  )
}

// A part of a wireframe is only on its diagram too. What it has depends on its kind, and changing the kind keeps what the new kind also has.
function PartSection({ id, diagramId, onShowElement }: { id: string; diagramId: string; onShowElement: UseProps['onShowElement'] }) {
  const { elements, diagrams } = useModel()
  const el = elements[id]
  if (el?.type !== 'wire') return null
  const p = el.properties
  const box = diagrams[diagramId]?.nodes.find((n) => n.elementId === id)
  const has = (f: Parameters<typeof hasField>[1]) => hasField(p.kind, f)
  const layout = p.layout
  const check = (label: string, key: 'required' | 'disabled' | 'checked' | 'locked' | 'fixed' | 'hidden') => (
    <label className="panel-check">
      <input type="checkbox" checked={!!p[key]} onChange={(e) => setPart(id, { [key]: e.target.checked || undefined })} />
      {label}
    </label>
  )
  // The kind changes what a part has, so what the new kind does not have is dropped, and the size and text of a new one are not imposed.
  const turnInto = (kind: WireKind) => {
    const keep = (f: Parameters<typeof hasField>[1]) => hasField(kind, f)
    setPart(id, {
      kind,
      items: keep('items') ? p.items ?? WIRE[kind].items : undefined,
      required: keep('required') ? p.required : undefined,
      disabled: keep('disabled') ? p.disabled : undefined,
      checked: keep('checked') ? p.checked : undefined,
      validation: keep('validation') ? p.validation : undefined,
      device: keep('device') ? p.device ?? 'desktop' : undefined,
      layout: keep('layout') ? p.layout : undefined,
    })
  }
  return (
    <>
      <div className="section-label">Part</div>
      <Field
        label="Type"
        value={WIRE[p.kind].label}
        suggestions={WIRE_KINDS.map((k) => WIRE[k].label)}
        listAll
        onCommit={(text) => {
          // Only a kind that exists is taken. Anything else puts the old one back.
          const kind = WIRE_KINDS.find((k) => k === text.trim().toLowerCase() || WIRE[k].label.toLowerCase() === text.trim().toLowerCase())
          if (kind && kind !== p.kind) turnInto(kind)
        }}
      />
      {has('text') && <Field label="Text" value={p.text} multiline onCommit={(text) => setPart(id, { text })} />}
      {has('items') && <Field label="Items" value={(p.items ?? []).join('\n')} multiline onCommit={(text) => setPart(id, { items: text.split('\n').map((s) => s.trim()).filter(Boolean) })} />}
      {has('device') && (
        <label>
          Device
          <select value={p.device ?? 'desktop'} onChange={(e) => setDevice(diagramId, id, e.target.value as typeof DEVICE_NAMES[number])}>
            {DEVICE_NAMES.map((d) => <option key={d} value={d}>{DEVICE_LABELS[d]}{d === 'custom' ? (p.device === 'custom' && box?.width ? ` · ${box.width} × ${box.height}` : '') : ` · ${DEVICES[d].width} × ${DEVICES[d].height}`}</option>)}
          </select>
        </label>
      )}
      {has('required') && check('Required', 'required')}
      {has('checked') && check('Checked', 'checked')}
      {has('disabled') && check('Disabled', 'disabled')}
      {has('validation') && <Field label="Validation" value={p.validation ?? ''} onCommit={(validation) => setPart(id, { validation: validation || undefined })} />}
      {has('layout') && (
        <>
          <label>
            Layout
            <select value={layout?.direction ?? ''} onChange={(e) => setPart(id, { layout: e.target.value ? { ...layout, direction: e.target.value as 'column' | 'row' } : undefined })}>
              <option value="">None</option>
              {LAYOUT_DIRECTIONS.map((d) => <option key={d} value={d}>{d[0].toUpperCase() + d.slice(1)}</option>)}
            </select>
          </label>
          {layout && (
            <>
              <label>
                Align
                <select value={layout.align ?? 'start'} onChange={(e) => setPart(id, { layout: { ...layout, align: e.target.value as typeof LAYOUT_ALIGNS[number] } })}>
                  {LAYOUT_ALIGNS.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
                </select>
              </label>
              <Field label="Gap" value={String(layout.gap ?? 20)} onCommit={(t) => Number.isFinite(Number(t)) && setPart(id, { layout: { ...layout, gap: Math.max(0, Number(t)) } })} />
              <Field label="Padding" value={String(layout.padding ?? 20)} onCommit={(t) => Number.isFinite(Number(t)) && setPart(id, { layout: { ...layout, padding: Math.max(0, Number(t)) } })} />
            </>
          )}
        </>
      )}
      <label>
        Model element
        <select value={p.ref ?? ''} onChange={(e) => setPart(id, { ref: e.target.value || undefined })}>
          <option value="">None</option>
          {p.ref && !elements[p.ref] && <option value={p.ref}>Missing</option>}
          {Object.values(elements).filter((e) => !isOwned(e)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      <Field label="Note" value={p.note ?? ''} multiline onCommit={(note) => setPart(id, { note: note || undefined })} />
      <Events id={id} events={p.events ?? []} onShowElement={onShowElement} />
      {check('Locked', 'locked')}
      {WIRE[p.kind].container && check('Fixed size', 'fixed')}
      {check('Hidden', 'hidden')}
    </>
  )
}

function ElementSection({ id, ...use }: UseProps & { id: string }) {
  const { elements } = useModel()
  const el = elements[id]
  if (!el) return null
  if (el.type === 'note') return <NoteSection id={id} />
  if (el.type === 'wire') return <PartSection id={id} diagramId={use.diagramId} onShowElement={use.onShowElement} />
  return (
    <>
      <div className="section-label">{KIND_NAME(el.type)}</div>
      <Field label="Name" value={el.name} onChange={(name) => name.trim() && updateElement(id, { name }, true)} />
      <Field label="Description" value={el.description} multiline onChange={(description) => updateElement(id, { description }, true)} />
      {el.type === 'class' && (
        <Field label="Stereotype" value={el.properties.stereotype ?? ''} suggestions={STEREOTYPES} onCommit={(text) => setStereotype(id, text)} />
      )}
      {'technology' in el.properties && <Field label="Technology" value={el.properties.technology} onChange={(text) => setTechnology(id, text)} />}
      <Usages elementId={id} {...use} />
    </>
  )
}


/* =========================
   A relationship
   ========================= */

function RelationshipSection({ id, diagramId }: { id: string; diagramId: string }) {
  const { relationships, elements, lines, diagrams } = useModel()
  const relationship = relationships[id]
  if (!relationship) return null
  const from = elements[relationship.from]
  const to = elements[relationship.to]
  const drawn: DrawnLine = drawnLine(diagrams[diagramId].type, relationship, lines[lineKey(diagramId, id)])
  const look = lineOf(drawn)
  const same = relationship.from === relationship.to
  const kinds = allowedRelationshipTypes(from.type, to.type, same)
  const text = (key: keyof RelationshipText, label: string) => <Field label={label} value={relationship[key] ?? ''} onChange={(value) => updateRelationship(id, { [key]: value })} />

  return (
    <>
      <div className="section-label">{KIND_LABELS[relationship.type]}</div>
      <label>
        Kind
        <select value={relationship.type} disabled={kinds.length < 2} onChange={(e) => setRelationshipType(id, e.target.value as typeof relationship.type)}>
          {kinds.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
        </select>
      </label>
      <p className="panel-ends">
        {from.name} → {to.name}
      </p>
      <button className="button" disabled={!canReverse(id)} onClick={() => reverseRelationship(id)}>Reverse direction</button>
      {text('label', 'Label')}
      {text('fromRole', 'Start role')}
      {text('fromMultiplicity', 'Start multiplicity')}
      {text('toRole', 'End role')}
      {text('toMultiplicity', 'End multiplicity')}
      <div className="section-label">Line</div>
      <label className="panel-check">
        <input type="checkbox" checked={look.dashed} onChange={(e) => updateLine(diagramId, id, { dashed: e.target.checked })} />
        Dashed
      </label>
      {!same && (
        <label className="panel-check">
          <input type="checkbox" checked={look.elbow} onChange={(e) => updateLine(diagramId, id, { elbow: e.target.checked })} />
          Right angles
        </label>
      )}
      <Field
        label="Width"
        value={String(look.width)}
        onCommit={(value) => Number(value) >= 0.5 && updateLine(diagramId, id, { width: Number(value) })}
      />
    </>
  )
}


/* =========================
   A fragment
   ========================= */

// The condition of a fragment, and for an alt the condition of its second part.
function FragmentSection({ id, diagramId }: { id: string; diagramId: string }) {
  const { diagrams } = useModel()
  const fragment = diagrams[diagramId]?.fragments?.find((f) => f.id === id)
  if (!fragment) return null
  return (
    <>
      <div className="section-label">{fragment.kind[0].toUpperCase() + fragment.kind.slice(1)} fragment</div>
      <Field label="Condition" value={fragment.condition} onChange={(condition) => updateFragment(diagramId, id, { condition }, true)} />
      {fragment.kind === 'alt' && <Field label="Else condition" value={fragment.elseCondition ?? ''} onChange={(elseCondition) => updateFragment(diagramId, id, { elseCondition }, true)} />}
    </>
  )
}


/* =========================
   A message
   ========================= */

const MESSAGE_KINDS = [['call', 'Call'], ['async', 'Asynchronous'], ['return', 'Return']] as const

// The words of a message, its kind, the operation it calls, and the lifelines it joins.
function MessageSection({ id, diagramId }: { id: string; diagramId: string }) {
  const { diagrams, elements } = useModel()
  const message = diagrams[diagramId]?.messages?.find((m) => m.id === id)
  if (!message) return null
  const receiver = elements[message.to]
  const operations = receiver?.type === 'class' ? receiver.properties.operations : []
  const name = (elementId: string) => elements[elementId]?.name ?? 'None'

  // A call to an operation keeps its name when the field is left empty, as on the diagram.
  const saveText = (text: string) => {
    const value = text.trim()
    if (value || !message.operationId) updateMessage(diagramId, id, value)
  }

  return (
    <>
      <div className="section-label">Message</div>
      <Field label="Text" value={labelOf(message, operations)} onCommit={saveText} />
      <label>
        Kind
        <select value={message.kind} onChange={(e) => setMessageKind(diagramId, id, e.target.value as typeof message.kind)}>
          {MESSAGE_KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
      {message.kind !== 'return' && receiver?.type === 'class' && (
        <label>
          Operation
          <select value={message.operationId ?? ''} onChange={(e) => setMessageOperation(diagramId, id, e.target.value)}>
            {!message.operationId && <option value="" disabled>Choose</option>}
            {operations.map((o) => <option key={o.id} value={o.id}>{formatOperation({ ...o, visibility: undefined })}</option>)}
          </select>
        </label>
      )}
      <p className="panel-ends">
        {name(message.from)} → {name(message.to)}
      </p>
    </>
  )
}


/* =========================
   The diagram and the project
   ========================= */

// With nothing picked, the panel is about the diagram, and the project it is in: what each is, and how much is in it.
function DiagramSection({ diagramId }: { diagramId: string }) {
  const model = useModel()
  const source = sourceOf(model)
  const diagram = model.diagrams[diagramId]
  if (!diagram) return null
  return (
    <>
      <div className="section-label">Diagram</div>
      <div className="panel-stats">
        <div className="panel-title">
          <p className="panel-ends">{diagram.name}</p>
          <span className="panel-link-detail">{DIAGRAM_KINDS[diagram.type].label}</span>
        </div>
        {diagramLines(source, diagramId).map((line) => <StatLine key={line} text={line} />)}
      </div>
      <div className="section-label">Project</div>
      <div className="panel-stats">
        {projectLines(source).map((line) => <StatLine key={line} text={line} />)}
      </div>
    </>
  )
}


/* =========================
   Properties panel
   ========================= */

// What is picked on the diagram as forms: one element or one line, or what kind of thing a message or a bar is, and with nothing picked the diagram and
// the project. It is drawn into the element of its panel, which the dock puts where the panel is.
export default function PropertiesPanel({ diagramId, onShowElement, onOpenTask }: UseProps) {
  const picked = usePicked(diagramId)
  const { elements, relationships, diagrams } = useModel()
  const one = picked.length === 1 ? picked[0] : null
  const known = one && (one.kind === 'element' ? elements[one.id] : one.kind === 'relationship' ? relationships[one.id] : one.kind === 'fragment' ? diagrams[diagramId]?.fragments?.some((f) => f.id === one.id) : true)

  return createPortal(
    <div className="properties in-dock">
      {picked.length > 1 ? (
        <p className="panel-note">{`${picked.length} items selected`}</p>
      ) : !one || !known ? (
        <DiagramSection diagramId={diagramId} />
      ) : one.kind === 'element' ? (
        <ElementSection key={one.id} id={one.id} diagramId={diagramId} onShowElement={onShowElement} onOpenTask={onOpenTask} />
      ) : one.kind === 'relationship' ? (
        <RelationshipSection key={one.id} id={one.id} diagramId={diagramId} />
      ) : one.kind === 'fragment' ? (
        <FragmentSection key={one.id} id={one.id} diagramId={diagramId} />
      ) : one.kind === 'message' ? (
        <MessageSection key={one.id} id={one.id} diagramId={diagramId} />
      ) : (
        <div className="section-label">Activation bar</div>
      )}
    </div>,
    hosts.properties,
  )
}
