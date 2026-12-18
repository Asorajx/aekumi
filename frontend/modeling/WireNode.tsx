import { useRef, useState } from 'react'
import type { NodeProps } from '@xyflow/react'
import { DEVICE_LABELS, deviceOf, WIRE } from '../../shared/wireKinds'
import type { WireKind } from '../../shared/wireKinds'
import { setPart, useModel } from '../core/model'
import { NoteEditor, Resizer, useEditOnClick } from './nodes'
import type { NodeData } from './nodes'


/* =========================
   Wireframe part
   ========================= */

// Every part is drawn with plain boxes, text and small SVG shapes, so an exported picture of a wireframe has everything in it. The parts inside a
// part are boxes of their own on the diagram, so a part only draws itself.

const Chevron = () => (
  <svg className="wire-glyph" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg>
)

function Glyph({ kind, checked }: { kind: WireKind; checked: boolean }) {
  if (kind === 'checkbox') return <svg className="wire-glyph" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="2" />{checked && <path d="M4 8l3 3 5-6" />}</svg>
  if (kind === 'radio') return <svg className="wire-glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" />{checked && <circle cx="8" cy="8" r="3" className="fill" />}</svg>
  return <svg className="wire-glyph switch" viewBox="0 0 28 16" aria-hidden="true"><rect x="1.5" y="1.5" width="25" height="13" rx="6.5" className={checked ? 'fill' : undefined} /><circle cx={checked ? 20 : 8} cy="8" r="4" className={checked ? 'knob' : 'fill'} /></svg>
}

// What a part shows besides its text, by kind.
function Body({ kind, items, checked }: { kind: WireKind; items: string[]; checked: boolean }) {
  switch (kind) {
    case 'image':
      return <svg className="wire-fill" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true"><path d="M0 0L100 100M100 0L0 100" vectorEffect="non-scaling-stroke" /></svg>
    case 'chart':
      return <svg className="wire-fill" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true"><path d="M15 90V55M35 90V35M55 90V65M75 90V20M95 90V45" vectorEffect="non-scaling-stroke" /></svg>
    case 'dropdown':
      return <Chevron />
    case 'checkbox':
    case 'radio':
    case 'switch':
      return <Glyph kind={kind} checked={checked} />
    case 'list':
    case 'menu':
      return <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    case 'navbar':
    case 'tabs':
      return <ul className="row">{items.map((item, i) => <li key={i} className={i === 0 ? 'current' : undefined}>{item}</li>)}</ul>
    case 'stepper':
      return <ul className="row">{items.map((item, i) => <li key={i} className={i === 0 ? 'current' : undefined}><b>{i + 1}</b>{item}</li>)}</ul>
    case 'table':
      return (
        <div className="wire-table">
          <div>{items.map((item, i) => <span key={i}>{item}</span>)}</div>
          <div>{items.map((_, i) => <span key={i} />)}</div>
          <div>{items.map((_, i) => <span key={i} />)}</div>
        </div>
      )
    default:
      return null
  }
}

// Double-click a part, or click it when it is picked, to type its text. A part without text has nothing to type.
export function WireNode({ data, selected }: NodeProps) {
  const { elements } = useModel()
  const { elementId, width, height, renaming, onEditDone, onResize } = data as NodeData
  const el = elements[elementId]
  const [editing, setEditing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const textual = el?.type === 'wire' && WIRE[el.properties.kind].fields.includes('text')
  const editOnClick = useEditOnClick(selected, () => textual && setEditing(true))

  if (!el || el.type !== 'wire') return null

  const p = el.properties
  const typing = textual && (editing || renaming)
  const stop = () => {
    setEditing(false)
    onEditDone?.()
  }
  const classes = ['wire-node', p.kind, selected && 'selected', p.disabled && 'disabled', p.hidden && 'hidden', p.locked && 'locked', WIRE[p.kind].container && 'container'].filter(Boolean).join(' ')
  const label = typing ? <NoteEditor value={p.text} onSave={(text) => setPart(el.id, { text })} onDone={stop} /> : p.text

  return (
    <div ref={box} className={classes} data-kind={p.kind} onDoubleClick={() => textual && setEditing(true)} {...editOnClick}>
      <Resizer visible={selected && !p.locked} onResize={onResize} content={box} least={{ width: 20, height: 10 }} />
      <Body kind={p.kind} items={p.items ?? []} checked={!!p.checked} />
      {p.events && p.events.length > 0 && <svg className="wire-events" viewBox="0 0 12 12" aria-label="Has events"><path d="M2 6h8M6 2l4 4-4 4" /></svg>}
      {p.kind === 'screen' && (
        <div className="wire-screen-bar">
          <div className="wire-text">{label}</div>
          <span className="wire-device">{DEVICE_LABELS[deviceOf(width ?? WIRE.screen.width, height ?? WIRE.screen.height)]}</span>
        </div>
      )}
      {p.kind !== 'screen' && (label || typing) && <div className="wire-text">{label}{p.required && !typing ? <span className="wire-required"> *</span> : null}</div>}
    </div>
  )
}
