import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { allowedRelationshipTypes } from '../../shared/relationshipRules'
import { AlignCenterIcon, AlignEndIcon, AlignStartIcon, AlignStretchIcon, CloseIcon, ColumnLayoutIcon, FreeLayoutIcon, GapIcon, PaddingIcon, PlusIcon, RowLayoutIcon } from '../components/icons'
import { ChoiceGroup, IconGroup, Identity, Kind, Labelled, NumberField, openSection, Row, Section } from '../components/Inspector'
import { DIAGRAM_KINDS } from '../../shared/diagramKinds'
import { NOTE_STYLES, STEREOTYPES } from '../../shared/schema'
import { DEVICE_LABELS, DEVICE_NAMES, DEVICES, deviceOf, hasField, TARGET_ACTIONS, WIRE, WIRE_ACTIONS, WIRE_EVENTS, WIRE_KINDS } from '../../shared/wireKinds'
import type { WireKind } from '../../shared/wireKinds'
import { controlledSizes } from '../../shared/wireLayout'
import { diagramLines, projectLines } from '../../shared/templateStats'
import { isOwned } from '../../shared/schema'
import type { NoteStyle, WireEvent } from '../../shared/schema'
import { canReverse, resizeNode, reverseRelationship, setMessageKind, setMessageOperation, setDevice, setNoteStyle, setNoteText, setPart, setRelationshipType, setStereotype, setTechnology, updateElement, updateFragment, updateLine, updateMessage, updateRelationship, useModel } from '../core/model'
import type { RelationshipText } from '../core/model'
import { lineKey } from '../core/reducer'
import { usePicked } from '../core/selection'
import { hosts } from '../shell/dockHosts'
import { Preview } from '../shell/Palette'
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
  bare?: boolean // The name is only for assistive technology, because the field is in a row that shows it, or has a picture beside it.
  suggestions?: readonly string[] // Offered under the field while it is being typed in. Any other text can still be typed.
  listAll?: boolean // Every suggestion is shown when the field is entered, until something is typed.
  placeholder?: string
}

// A text field that keeps what is being typed until it is left, so a field can be empty for a moment while it is typed in. Escape
// puts back what was there when it was entered, and Enter leaves it. A description has lines, so it is left with Ctrl+Enter.
function Field({ label, value, onChange, onCommit, multiline = false, bare = false, suggestions, listAll = false, placeholder }: FieldProps) {
  const [draft, setDraft] = useState(value)
  const [open, setOpen] = useState(false)
  const focused = useRef(false)
  const entered = useRef(value)
  const cancelled = useRef(false)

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
      cancelled.current = true
      setDraft(entered.current)
      onChange?.(entered.current)
      e.currentTarget.blur()
    } else if (e.key === 'Enter' && (!multiline || e.ctrlKey)) {
      e.preventDefault()
      e.currentTarget.blur()
    }
  }
  const shared = {
    'aria-label': bare ? label : undefined,
    placeholder,
    value: draft,
    onFocus: () => {
      focused.current = true
      cancelled.current = false
      setOpen(true)
      entered.current = value
    },
    onBlur: () => {
      focused.current = false
      setOpen(false)
      if (!cancelled.current) onCommit?.(draft)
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
      {!bare && label}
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
    <Section id="usages" title="Usages" summary={diagrams.length + tasks.length === 0 ? 'None' : String(diagrams.length + tasks.length)} empty={diagrams.length + tasks.length === 0}>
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
      {diagrams.length + tasks.length === 0 && <p className="panel-note">Not used</p>}
    </Section>
  )
}

// A note is only on its diagram, so it has no name, description or usages: only its text and style.
function NoteSection({ id }: { id: string }) {
  const { elements } = useModel()
  const el = elements[id]
  if (el?.type !== 'note') return null
  return (
    <div className="inspector">
      <Kind>Note</Kind>
      <Field label="Text" value={el.properties.text} multiline onCommit={(text) => setNoteText(id, text)} />
      <Row label="Style">
        <select aria-label="Style" value={el.properties.style} onChange={(e) => setNoteStyle(id, e.target.value as NoteStyle)}>
          {NOTE_STYLES.map((s) => <option key={s} value={s}>{s === 'note' ? 'Note' : 'Text'}</option>)}
        </select>
      </Row>
    </div>
  )
}

// What a part does when it is used: go to a screen, open or close a modal, show or hide a part, or what happens in words. A target is a part on
// any wireframe, and a screen can be gone to from another wireframe.
const sentence = (word: string) => word[0].toUpperCase() + word.slice(1)

function Events({ id, events, onShowElement }: { id: string; events: WireEvent[]; onShowElement: UseProps['onShowElement'] }) {
  const { elements, diagrams } = useModel()
  // The event being edited. Others show as one line each, so many events do not make the panel long.
  const [editing, setEditing] = useState<number | null>(null)
  const targets = (action: string) =>
    Object.values(diagrams).flatMap((d) =>
      d.nodes
        .map((n) => elements[n.elementId])
        .filter((e) => e?.type === 'wire' && e.id !== id && (action === 'navigate' ? e.properties.kind === 'screen' : action === 'open' || action === 'close' ? e.properties.kind === 'modal' : true))
        .map((e) => ({ id: e.id, label: `${d.name}: ${e.type === 'wire' ? e.properties.text || WIRE[e.properties.kind].label : ''}` })),
    )
  const set = (i: number, next: WireEvent) => setPart(id, { events: events.map((e, j) => (j === i ? next : e)) })
  const nameOf = (target: string) => {
    const t = elements[target]
    return t?.type === 'wire' ? t.properties.text || WIRE[t.properties.kind].label : 'Missing'
  }
  const line = (event: WireEvent) => `${sentence(event.on)} → ${sentence(event.do)}`
  const add = () => {
    openSection('wire-events')
    setEditing(events.length)
    setPart(id, { events: [...events, { on: 'click', do: 'navigate' }] })
  }
  return (
    <Section
      id="wire-events"
      title="Events"
      summary={events.length === 0 ? 'None' : events.length === 1 ? line(events[0]) : `${events.length} events`}
      empty={events.length === 0}
      action={{ label: 'Add event', icon: <PlusIcon size={16} />, onClick: add }}
      defaultOpen={events.length > 0}
    >
      {events.map((event, i) => {
        const open = editing === i
        const target = TARGET_ACTIONS.includes(event.do) ? (event.target ? nameOf(event.target) : 'No target') : event.do === 'note' ? event.note : undefined
        return (
          <div key={i} className={`inspector-event${open ? ' open' : ''}`}>
            <button type="button" className="inspector-event-head" aria-expanded={open} onClick={() => setEditing(open ? null : i)}>
              <span className="inspector-event-line">{line(event)}</span>
              {target && <span className="inspector-event-target" data-tip={target} data-tip-clipped>{target}</span>}
            </button>
            <button type="button" className="icon-button inspector-event-remove" aria-label="Remove event" onClick={() => setPart(id, { events: events.length > 1 ? events.filter((_, j) => j !== i) : undefined })}>
              <CloseIcon size={12} />
            </button>
            {open && (
              <div className="inspector-event-edit">
                <select aria-label="Event" value={event.on} onChange={(e) => set(i, { ...event, on: e.target.value as WireEvent['on'] })}>
                  {WIRE_EVENTS.map((on) => <option key={on} value={on}>{sentence(on)}</option>)}
                </select>
                <select
                  aria-label="Action"
                  value={event.do}
                  onChange={(e) => set(i, { on: event.on, do: e.target.value as WireEvent['do'], ...(e.target.value === 'note' ? { note: event.note } : {}) })}
                >
                  {WIRE_ACTIONS.map((a) => <option key={a} value={a}>{sentence(a)}</option>)}
                </select>
                {TARGET_ACTIONS.includes(event.do) && (
                  <select aria-label="Target" value={event.target ?? ''} onChange={(e) => set(i, { ...event, target: e.target.value || undefined })}>
                    <option value="">None</option>
                    {event.target && !elements[event.target] && <option value={event.target}>Missing</option>}
                    {targets(event.do).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                )}
                {event.do === 'note' && <Field bare label="Note" value={event.note ?? ''} onCommit={(note) => set(i, { ...event, note: note || undefined })} />}
                {event.do === 'navigate' && event.target && elements[event.target] && (
                  <button className="button" onClick={() => onShowElement(event.target!, Object.values(diagrams).find((d) => d.nodes.some((n) => n.elementId === event.target))!.id)}>Go to</button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </Section>
  )
}

// The kinds of part whose text is a few lines, as in a paragraph. For every other kind it is one line.
const PARAGRAPHS: WireKind[] = ['text', 'alert']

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
  const screen = p.kind === 'screen'
  const size = { width: box?.width ?? WIRE[p.kind].width, height: box?.height ?? WIRE[p.kind].height }
  // The device is the one the size is, so what is shown always agrees with the box, even in a project saved with a name that no longer fits it.
  const device = deviceOf(size.width, size.height)
  // Typing a size is the same as dragging the edge of the box, so the device follows it.
  const resize = (next: Partial<typeof size>) => box && resizeNode(diagramId, id, { x: box.x, y: box.y, ...size, ...next }, true)
  // A size that the layout of the part it is in sets is shown, but not typed, because arranging would put it back.
  const parent = el.parentId ? elements[el.parentId] : undefined
  const controlled = controlledSizes(p, parent?.type === 'wire' ? parent.properties : undefined)
  const why = { stretch: 'Set by the layout of the part it is in', fill: 'Set to fill the part it is in' }
  const column = layout?.direction !== 'row'
  const aligns = [
    { value: 'start' as const, label: column ? 'Align left' : 'Align top', icon: <AlignStartIcon /> },
    { value: 'center' as const, label: column ? 'Align centre' : 'Align middle', icon: <AlignCenterIcon /> },
    { value: 'end' as const, label: column ? 'Align right' : 'Align bottom', icon: <AlignEndIcon /> },
    { value: 'stretch' as const, label: 'Stretch', icon: <AlignStretchIcon /> },
  ]
  const modes = [
    { value: 'free' as const, label: 'Free', icon: <FreeLayoutIcon size={20} /> },
    { value: 'row' as const, label: 'Row', icon: <RowLayoutIcon size={20} /> },
    { value: 'column' as const, label: 'Column', icon: <ColumnLayoutIcon size={20} /> },
  ]
  const refs = Object.values(elements).filter((e) => !isOwned(e)).map((e) => ({ id: e.id, label: `${e.name} · ${KIND_NAME(e.type)}` }))
  const refLabel = p.ref ? refs.find((r) => r.id === p.ref)?.label ?? 'Missing' : ''
  return (
    <div className="inspector">
      <Identity picture={<Preview name={WIRE[p.kind].label} />}>
        <Field
          bare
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
        {has('text') && !PARAGRAPHS.includes(p.kind) && <Field bare label={screen ? 'Name' : 'Text'} placeholder={screen ? 'Name' : 'Text'} value={p.text} onCommit={(text) => setPart(id, { text })} />}
      </Identity>
      {has('text') && PARAGRAPHS.includes(p.kind) && <Field label="Text" value={p.text} multiline onCommit={(text) => setPart(id, { text })} />}
      {has('items') && <Field label="Items" value={(p.items ?? []).join('\n')} multiline onCommit={(text) => setPart(id, { items: text.split('\n').map((s) => s.trim()).filter(Boolean) })} />}
      {has('validation') && <Row label="Validation"><Field bare label="Validation" value={p.validation ?? ''} onCommit={(validation) => setPart(id, { validation: validation || undefined })} /></Row>}
      {(has('required') || has('checked') || has('disabled')) && (
        <div className="inspector-checks">
          {has('required') && check('Required', 'required')}
          {has('checked') && check('Checked', 'checked')}
          {has('disabled') && check('Disabled', 'disabled')}
        </div>
      )}
      {box && (
        <Section id="wire-size" title="Size" summary={`${size.width} × ${size.height}`}>
          {has('device') && (
            <select aria-label="Device" value={device} onChange={(e) => setDevice(diagramId, id, e.target.value as typeof DEVICE_NAMES[number])}>
              {DEVICE_NAMES.map((d) => <option key={d} value={d}>{DEVICE_LABELS[d]}{d === 'custom' ? '' : ` · ${DEVICES[d].width} × ${DEVICES[d].height}`}</option>)}
            </select>
          )}
          <div className="inspector-pair">
            <NumberField label="Width" prefix="W" value={size.width} min={20} max={10000} locked={controlled.width && why[controlled.width]} onCommit={(width) => resize({ width })} />
            <NumberField label="Height" prefix="H" value={size.height} min={10} max={10000} locked={controlled.height && why[controlled.height]} onCommit={(height) => resize({ height })} />
          </div>
        </Section>
      )}
      {has('layout') && (
        <Section id="wire-layout" title="Layout" summary={layout ? `${column ? 'Column' : 'Row'}` : 'Free'}>
          <ChoiceGroup label="Layout" value={layout ? layout.direction : 'free'} options={modes} onChange={(mode) => setPart(id, { layout: mode === 'free' ? undefined : { ...layout, direction: mode } })} />
          {layout && (
            <>
              <Row label="Align">
                <IconGroup label="Align" turned={!column} value={layout.align ?? 'start'} options={aligns} onChange={(align) => setPart(id, { layout: { ...layout, align } })} />
              </Row>
              <div className="inspector-pair">
                <Labelled label="Gap"><NumberField label="Gap" prefix={<GapIcon size={12} />} value={layout.gap ?? 20} onCommit={(gap) => setPart(id, { layout: { ...layout, gap } })} /></Labelled>
                <Labelled label="Padding"><NumberField label="Padding" prefix={<PaddingIcon size={12} />} value={layout.padding ?? 20} onCommit={(padding) => setPart(id, { layout: { ...layout, padding } })} /></Labelled>
              </div>
            </>
          )}
          {WIRE[p.kind].container && !screen && check('Fixed size', 'fixed')}
        </Section>
      )}
      <Section id="wire-model" title="Model element" summary={refLabel || 'None'} empty={!refLabel} defaultOpen={!!p.ref}>
        <Field
          bare
          label="Model element"
          placeholder="Search model elements"
          value={refLabel}
          suggestions={refs.map((r) => r.label)}
          listAll
          onCommit={(text) => {
            // Only an element that exists is taken, and empty text takes the link away.
            if (text.trim() === '') setPart(id, { ref: undefined })
            else {
              const found = refs.find((r) => r.label.toLowerCase() === text.trim().toLowerCase())
              if (found) setPart(id, { ref: found.id })
            }
          }}
        />
      </Section>
      <Events id={id} events={p.events ?? []} onShowElement={onShowElement} />
      <Section id="wire-note" title="Note" summary={p.note ? p.note.split('\n')[0] : 'None'} empty={!p.note} defaultOpen={!!p.note}>
        <Field bare label="Note" placeholder="Add a note" value={p.note ?? ''} multiline onCommit={(note) => setPart(id, { note: note || undefined })} />
      </Section>
      <div className="inspector-checks">
        {check('Locked', 'locked')}
        {check('Hidden', 'hidden')}
      </div>
    </div>
  )
}

function ElementSection({ id, ...use }: UseProps & { id: string }) {
  const { elements } = useModel()
  const el = elements[id]
  if (!el) return null
  if (el.type === 'note') return <NoteSection id={id} />
  if (el.type === 'wire') return <PartSection id={id} diagramId={use.diagramId} onShowElement={use.onShowElement} />
  return (
    <div className="inspector">
      <Kind>{KIND_NAME(el.type)}</Kind>
      <Row label="Name"><Field bare label="Name" value={el.name} onChange={(name) => name.trim() && updateElement(id, { name }, true)} /></Row>
      {el.type === 'class' && (
        <Row label="Stereotype"><Field bare label="Stereotype" value={el.properties.stereotype ?? ''} suggestions={STEREOTYPES} onCommit={(text) => setStereotype(id, text)} /></Row>
      )}
      {'technology' in el.properties && <Row label="Technology"><Field bare label="Technology" value={el.properties.technology} onChange={(text) => setTechnology(id, text)} /></Row>}
      <Section id="description" title="Description" summary={el.description ? el.description.split('\n')[0] : 'None'} empty={!el.description}>
        <Field bare label="Description" placeholder="Add a description" value={el.description} multiline onChange={(description) => updateElement(id, { description }, true)} />
      </Section>
      <Usages elementId={id} {...use} />
    </div>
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
  // The visible name is short because the section says which end it is, and the name for assistive technology says all of it.
  const text = (key: keyof RelationshipText, label: string, shown: string) => (
    <Row label={shown}><Field bare label={label} value={relationship[key] ?? ''} onChange={(value) => updateRelationship(id, { [key]: value })} /></Row>
  )

  return (
    <div className="inspector">
      <Kind>{KIND_LABELS[relationship.type]}</Kind>
      <Row label="Kind">
        <select aria-label="Kind" value={relationship.type} disabled={kinds.length < 2} onChange={(e) => setRelationshipType(id, e.target.value as typeof relationship.type)}>
          {kinds.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
        </select>
      </Row>
      <div className="inspector-ends">
        <p className="panel-ends">
          {from.name} → {to.name}
        </p>
        <button type="button" className="button" disabled={!canReverse(id)} onClick={() => reverseRelationship(id)}>Reverse direction</button>
      </div>
      {text('label', 'Label', 'Label')}
      <Section id="line-start" title="Start" summary={[from.name, relationship.fromRole, relationship.fromMultiplicity].filter(Boolean).join(' · ')}>
        {text('fromRole', 'Start role', 'Role')}
        {text('fromMultiplicity', 'Start multiplicity', 'Multiplicity')}
      </Section>
      <Section id="line-end" title="End" summary={[to.name, relationship.toRole, relationship.toMultiplicity].filter(Boolean).join(' · ')}>
        {text('toRole', 'End role', 'Role')}
        {text('toMultiplicity', 'End multiplicity', 'Multiplicity')}
      </Section>
      <Section id="line-look" title="Line">
        <div className="inspector-checks">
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
        </div>
        <Row label="Width">
          <Field bare label="Width" value={String(look.width)} onCommit={(value) => Number(value) >= 0.5 && updateLine(diagramId, id, { width: Number(value) })} />
        </Row>
      </Section>
    </div>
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
    <div className="inspector">
      <Kind>{fragment.kind[0].toUpperCase() + fragment.kind.slice(1)} fragment</Kind>
      <Row label="Condition"><Field bare label="Condition" value={fragment.condition} onChange={(condition) => updateFragment(diagramId, id, { condition }, true)} /></Row>
      {fragment.kind === 'alt' && <Row label="Else"><Field bare label="Else condition" value={fragment.elseCondition ?? ''} onChange={(elseCondition) => updateFragment(diagramId, id, { elseCondition }, true)} /></Row>}
    </div>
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
    <div className="inspector">
      <Kind>Message</Kind>
      <Row label="Text"><Field bare label="Text" value={labelOf(message, operations)} onCommit={saveText} /></Row>
      <Row label="Kind">
        <select aria-label="Kind" value={message.kind} onChange={(e) => setMessageKind(diagramId, id, e.target.value as typeof message.kind)}>
          {MESSAGE_KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </Row>
      {message.kind !== 'return' && receiver?.type === 'class' && (
        <Row label="Operation">
          <select aria-label="Operation" value={message.operationId ?? ''} onChange={(e) => setMessageOperation(diagramId, id, e.target.value)}>
            {!message.operationId && <option value="" disabled>Choose</option>}
            {operations.map((o) => <option key={o.id} value={o.id}>{formatOperation({ ...o, visibility: undefined })}</option>)}
          </select>
        </Row>
      )}
      <p className="panel-ends">
        {name(message.from)} → {name(message.to)}
      </p>
    </div>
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
    <div className="inspector">
      <Section id="about-diagram" title="Diagram">
        <div className="panel-stats">
          <div className="panel-title">
            <p className="panel-ends">{diagram.name}</p>
            <span className="panel-link-detail">{DIAGRAM_KINDS[diagram.type].label}</span>
          </div>
          {diagramLines(source, diagramId).map((line) => <StatLine key={line} text={line} />)}
        </div>
      </Section>
      <Section id="about-project" title="Project">
        <div className="panel-stats">
          {projectLines(source).map((line) => <StatLine key={line} text={line} />)}
        </div>
      </Section>
    </div>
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
        <div className="inspector"><Kind>Activation bar</Kind></div>
      )}
    </div>,
    hosts.properties,
  )
}
