import { useEffect, useRef, useState } from 'react'
import { Handle, NodeResizer, Position } from '@xyflow/react'
import type { NodeProps } from '@xyflow/react'
import { isUseCaseType } from '../../shared/schema'
import type { ArchType, Stereotype, UseCaseType } from '../../shared/schema'
import { CheckIcon, CloseIcon } from '../components/icons'
import { addMember, removeMember, setNoteText, setTechnology, updateElement, updateMember, useModel } from '../core/model'
import type { ListName } from '../core/model'
import { ovalInset, SIDES, SLOTS } from './anchors'
import { formatMember, parseMember } from './attributeText'


/* =========================
   Anchor dots
   ========================= */

const POSITION = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left }

// Four arrows outside the box, one on each side, shown when pointing at it or when it is selected.
// Dragging one starts a line, which can be dropped on another box.
const ARROWS = [
  { side: 'top', turn: 0, place: { top: -34, left: 'calc(50% - 12px)' } },
  { side: 'right', turn: 90, place: { right: -34, top: 'calc(50% - 12px)' } },
  { side: 'bottom', turn: 180, place: { bottom: -34, left: 'calc(50% - 12px)' } },
  { side: 'left', turn: 270, place: { left: -34, top: 'calc(50% - 12px)' } },
] as const

// Small dots along each edge, shown when pointing at the node. Dragging from one starts a line,
// and a line dropped near one snaps to it. Every dot can start or end a line.
function Anchors({ oval = false }: { oval?: boolean }) {
  return (
    <>
      {ARROWS.map(({ side, turn, place }) => (
        <Handle key={`arrow-${side}`} id={`arrow-${side}`} type="source" position={POSITION[side]} className="arrow" style={{ ...place, transform: 'none' }}>
          <svg viewBox="0 0 24 24" width={22} height={22} style={{ transform: `rotate(${turn}deg)` }} aria-hidden="true">
            <path d="M12 3l9 10h-6v8H9v-8H3z" />
          </svg>
        </Handle>
      ))}
      {SIDES.flatMap((side) =>
        SLOTS.map((slot) => (
          <Handle
            key={`${side}-${slot}`}
            id={`${side}-${slot}`}
            type="source"
            position={POSITION[side]}
            className="anchor"
            style={{
              ...(side === 'top' || side === 'bottom' ? { left: `${slot * 100}%` } : { top: `${slot * 100}%` }),
              // On an oval the marks are moved in to its curve, where the lines end.
              ...(oval && { [side]: `${ovalInset(slot) * 100}%` }),
            }}
          />
        )),
      )}
    </>
  )
}


// True while the pointer is over the box or the arrows around it. It lingers a moment, so the pointer
// can cross the small gap between the box and an arrow.
function useHover() {
  const [hovering, setHovering] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    hovering,
    onMouseEnter: () => {
      clearTimeout(timer.current)
      setHovering(true)
    },
    onMouseLeave: () => {
      timer.current = window.setTimeout(() => setHovering(false), 100)
    },
  }
}


/* =========================
   Inline text box
   ========================= */

type InputProps = {
  label: string
  value: string
  placeholder?: string
  onSave: (text: string) => void
  onDone: () => void
  onEnter?: (text: string) => void // Replaces the default of finishing, for lists where Enter starts the next line.
  onTab?: (direction: 1 | -1, text: string) => void
  onEmptyBackspace?: () => void
}

// The text is edited in place, with only a caret. It saves on Enter, Tab or when it loses focus, and cancels on
// Escape. All the text is selected when it opens.
export function InlineInput({ label, value, placeholder, onSave, onDone, onEnter, onTab, onEmptyBackspace }: InputProps) {
  const settled = useRef(false)
  const inputRef = useRef<HTMLSpanElement>(null)

  // A new node is hidden until React Flow has measured it, and a hidden box cannot take focus.
  // So focusing is tried again on the next frames until it works.
  useEffect(() => {
    let frame = 0
    let tries = 0
    const input = inputRef.current
    if (input) input.textContent = value
    const focus = () => {
      if (!input) return
      input.focus()
      // Setting the text clears the selection, also in a box that already has the focus, so the text is picked here too.
      if (document.activeElement === input) window.getSelection()?.selectAllChildren(input)
      else if (tries++ < 30) frame = requestAnimationFrame(focus)
    }
    focus()
    return () => cancelAnimationFrame(frame)
    // The text is only set when the box opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Only the first way out counts, so leaving by Tab does not also save on blur.
  const finish = (text: string, save: boolean) => {
    if (settled.current) return
    settled.current = true
    if (save) onSave(text)
  }

  return (
    <span
      ref={inputRef}
      className="node-input nodrag"
      role="textbox"
      aria-label={label}
      data-placeholder={placeholder}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onFocus={(e) => window.getSelection()?.selectAllChildren(e.currentTarget)}
      onPaste={(e) => {
        // Pasted text stays on one line.
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text').replace(/\s+/g, ' '))
      }}
      onBlur={(e) => {
        // Leaving by Enter, Escape or Tab has already finished, and Tab may have opened the next box.
        if (settled.current) return
        finish(e.currentTarget.textContent ?? '', true)
        onDone()
      }}
      onKeyDown={(e) => {
        const text = e.currentTarget.textContent ?? ''
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(text, true)
          if (onEnter) onEnter(text)
          else onDone()
        } else if (e.key === 'Escape') {
          finish(text, false)
          onDone()
        } else if (e.key === 'Tab' && onTab) {
          e.preventDefault()
          finish(text, true)
          onTab(e.shiftKey ? -1 : 1, text)
        } else if (e.key === 'Backspace' && text === '' && onEmptyBackspace) {
          e.preventDefault()
          finish(text, false)
          onEmptyBackspace()
        }
      }}
    />
  )
}

// Clicking a node that was already selected starts editing the part that was clicked, like renaming a file.
// A drag does not count, and neither does the first click on a node that was not selected.
export function useEditOnClick(selected: boolean, start: (click: React.MouseEvent) => void) {
  const press = useRef({ x: 0, y: 0, wasSelected: false })

  return {
    onPointerDown: (e: React.PointerEvent) => {
      press.current = { x: e.clientX, y: e.clientY, wasSelected: selected }
    },
    onClick: (e: React.MouseEvent) => {
      const { x, y, wasSelected } = press.current
      if (wasSelected && e.detail === 1 && Math.hypot(e.clientX - x, e.clientY - y) < 4) start(e)
    },
  }
}

// A name is saved only when something other than blank was typed.
const saveName = (id: string, current: string, text: string) => {
  const name = text.trim()
  if (name && name !== current) updateElement(id, { name })
}

// The diagram can ask a node to start renaming, for example from the right-click menu or when it is created.
export type NodeData = { elementId: string; width?: number; height?: number; renaming?: boolean; onEditDone?: () => void; onResize?: (box: { x: number; y: number; width: number; height: number }) => void; onTabOut?: (direction: 1 | -1) => void }

// The height a box needs for its content: its parts one under the other, plus its padding and border.
function naturalHeight(box: HTMLElement) {
  const style = getComputedStyle(box)
  const parts = [...box.children].filter((child) => getComputedStyle(child).position !== 'absolute')
  const inside = parts.reduce((total, part) => total + (part as HTMLElement).offsetHeight, 0)
  return Math.ceil(inside + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + (box.offsetHeight - box.clientHeight))
}

// The handles to drag a selected box bigger or smaller, like the edges and corners of a window.
// A box cannot be made smaller than it starts out, and it grows by itself when its content needs more room.
// An actor is made bigger or smaller with its shape kept, from three quarters of its size to three times it.
export const ACTOR_SIZE = { width: 54, height: 64, least: 0.75, most: 3 }

// The box an actor is given when a handle is let go: whole numbers, in the shape of an actor, with the corner that was not dragged where it was. The size of an
// actor is kept as it is, and not put on the grid, which would round the width and the height on their own and spoil the shape.
function actorBox(box: { x: number; y: number; width: number; height: number }, from: { x: number; y: number; width: number; height: number } | null) {
  const width = Math.round(box.width)
  const height = Math.round((width * ACTOR_SIZE.height) / ACTOR_SIZE.width)
  const left = from && box.x !== from.x
  const top = from && box.y !== from.y
  return { x: from ? (left ? from.x + from.width - width : from.x) : box.x, y: from ? (top ? from.y + from.height - height : from.y) : box.y, width, height }
}

export function Resizer({ visible, onResize, content, proportional = false, least }: { visible: boolean; onResize?: NodeData['onResize']; content: React.RefObject<HTMLElement | null>; proportional?: boolean; least?: { width: number; height: number } }) {
  // The least height is what the content needs, measured when a handle is first pressed.
  const [minHeight, setMinHeight] = useState(40)
  const start = useRef<{ x: number; y: number; width: number; height: number } | null>(null)
  return (
    <NodeResizer
      isVisible={visible}
      minWidth={least ? least.width : proportional ? Math.round(ACTOR_SIZE.width * ACTOR_SIZE.least) : 160}
      minHeight={least ? least.height : proportional ? Math.round(ACTOR_SIZE.height * ACTOR_SIZE.least) : minHeight}
      maxWidth={proportional ? ACTOR_SIZE.width * ACTOR_SIZE.most : undefined}
      maxHeight={proportional ? ACTOR_SIZE.height * ACTOR_SIZE.most : undefined}
      keepAspectRatio={proportional}
      onResizeStart={(_, box) => {
        start.current = box
        if (content.current) setMinHeight(naturalHeight(content.current))
      }}
      onResizeEnd={(_, box) => onResize?.(proportional ? actorBox(box, start.current) : box)}
      handleClassName="resize-handle"
      lineClassName="resize-line"
    />
  )
}


/* =========================
   Class node
   ========================= */

// What is being edited: 'name', or a row of one list. A row is 'attributes:id' or 'operations:id', and
// 'attributes:new' or 'operations:new' is a blank row being typed at the end of the list.
const LISTS: ListName[] = ['attributes', 'operations']

const LABELS = { attributes: 'Edit attribute', operations: 'Edit operation' }
const PLACEHOLDERS = { attributes: 'name: type', operations: 'name(): type' }

// Click a selected class, or double-click it, to edit the part you point at, even if that part is empty. Typing a line and pressing
// Enter starts the next one, and Enter on a blank line finishes. Tab moves down through the name, the
// attributes and the operations, and Backspace on a blank line removes it.
export function ClassNode({ data, selected }: NodeProps) {
  const { elements } = useModel()
  const { elementId, renaming, onEditDone, onResize, onTabOut } = data as NodeData
  const el = elements[elementId]
  const [editing, setEditing] = useState<string | null>(null)
  const [draftKey, setDraftKey] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const { hovering, ...hover } = useHover()

  const target = (e: React.MouseEvent) => (e.target as HTMLElement).closest('[data-edit]')?.getAttribute('data-edit')
  const editOnClick = useEditOnClick(selected, (e) => {
    const next = target(e)
    if (next) setEditing(next)
  })
  const editOnDoubleClick = (e: React.MouseEvent) => {
    const next = target(e)
    if (next) setEditing(next)
  }

  // The node list updates a moment later, so the element can be missing for one frame.
  if (!el || el.type !== 'class') return null

  const { attributes, operations, stereotype, hideAttributes, hideOperations } = el.properties
  const members = { attributes, operations }

  // A class can leave out its attributes or its operations.
  const shown = LISTS.filter((list) => !(list === 'attributes' ? hideAttributes : hideOperations))
  const order = ['name', ...shown.flatMap((list) => [...members[list].map((m) => `${list}:${m.id}`), `${list}:new`])]

  const stop = () => {
    setEditing(null)
    onEditDone?.()
  }
  const go = (next: string) => {
    onEditDone?.()
    setEditing(next)
    if (next.endsWith(':new')) setDraftKey((k) => k + 1) // A fresh, empty box each time.
  }
  const neighbour = (current: string, direction: 1 | -1) => order[order.indexOf(current) + direction] ?? null
  // Tab never leaves the diagram. After the last field it goes on to the next box, and before the first one, back.
  const tab = (current: string, direction: 1 | -1) => {
    const next = neighbour(current, direction)
    if (next) go(next)
    else {
      stop()
      onTabOut?.(direction)
    }
  }

  // One list of rows, with a blank row at the end while one is being typed.
  const rows = (list: ListName) => (
    <ul key={list} className={`class-members class-${list}`} data-edit={`${list}:new`}>
      {members[list].map((m) => {
        const key = `${list}:${m.id}`
        return (
          <li key={m.id} data-edit={key}>
            {editing === key ? (
              <InlineInput
                label={LABELS[list]}
                value={formatMember(list, m)}
                // A row with its text cleared is removed.
                onSave={(text) => (text.trim() ? updateMember(el.id, list, m.id, parseMember(list, text, m)) : removeMember(el.id, list, m.id))}
                onDone={stop}
                onEnter={() => go(`${list}:new`)}
                onTab={(direction) => tab(key, direction)}
                onEmptyBackspace={() => {
                  removeMember(el.id, list, m.id)
                  go(neighbour(key, -1) ?? 'name')
                }}
              />
            ) : (
              formatMember(list, m)
            )}
          </li>
        )
      })}
      {editing === `${list}:new` && (
        <li>
          <InlineInput
            key={draftKey}
            label={LABELS[list]}
            value=""
            placeholder={PLACEHOLDERS[list]}
            // A new row only exists once something is typed, so giving up leaves nothing behind.
            onSave={(text) => {
              const typed = parseMember(list, text, { name: '', type: 'string' })
              if (typed.name) addMember(el.id, list, typed)
            }}
            onDone={stop}
            onEnter={(text) => (text.trim() ? go(`${list}:new`) : stop())}
            onTab={(direction, text) => (direction === 1 && text.trim() ? go(`${list}:new`) : tab(`${list}:new`, direction))}
            onEmptyBackspace={() => go(neighbour(`${list}:new`, -1) ?? 'name')}
          />
        </li>
      )}
    </ul>
  )

  return (
    <div ref={box} data-tip={el.description || undefined} aria-description={el.description || undefined} className={`class-node${selected ? ' selected' : ''}${hovering ? ' hovering' : ''}`} onDoubleClick={editOnDoubleClick} {...editOnClick} {...hover}>
      <Anchors />
      <Resizer visible={selected} onResize={onResize} content={box} />
      <div className="class-head">
        {stereotype && <span className="class-stereotype">«{stereotype}»</span>}
        <div className="class-name" data-edit="name">
          {editing === 'name' || renaming ? (
            <InlineInput
              label="Edit name"
              value={el.name}
              onSave={(text) => saveName(el.id, el.name, text)}
              onDone={stop}
              onTab={(direction) => tab('name', direction)}
            />
          ) : (
            el.name
          )}
        </div>
      </div>
      {shown.map((list) => rows(list))}
    </div>
  )
}


/* =========================
   Architecture node
   ========================= */

export const TYPE_LABELS: Record<ArchType, string> = {
  system: 'System',
  container: 'Container',
  component: 'Component',
  external_system: 'External system',
  datastore: 'Datastore',
  screen: 'Screen',
}

// Double-click, or click a selected name, to edit it. Tab moves from the name to the technology line.
export function ArchNode({ data, selected }: NodeProps) {
  const { elements } = useModel()
  const { elementId, renaming, onEditDone, onResize, onTabOut } = data as NodeData
  const el = elements[elementId]
  const [editing, setEditing] = useState<'name' | 'technology' | null>(null)
  const renameOnClick = useEditOnClick(selected, () => setEditing('name'))
  const box = useRef<HTMLDivElement>(null)
  const { hovering, ...hover } = useHover()

  if (!el || el.type === 'class' || el.type === 'note' || el.type === 'wire' || isUseCaseType(el.type)) return null

  const stop = () => {
    setEditing(null)
    onEditDone?.()
  }
  const go = (next: 'name' | 'technology') => {
    onEditDone?.()
    setEditing(next)
  }

  return (
    <div ref={box} data-tip={el.description || undefined} aria-description={el.description || undefined} className={`arch-node${el.type === 'datastore' || el.type === 'external_system' ? ` ${el.type}` : ''}${selected ? ' selected' : ''}${hovering ? ' hovering' : ''}`} {...hover}>
      <Anchors />
      <Resizer visible={selected} onResize={onResize} content={box} />
      {el.type === 'datastore' && <span className="datastore-lid" aria-hidden="true" />}
      <div className="arch-type">{TYPE_LABELS[el.type]}</div>
      <div className="arch-name" onDoubleClick={() => setEditing('name')} {...renameOnClick}>
        {editing === 'name' || renaming ? (
          <InlineInput
            label="Edit name"
            value={el.name}
            onSave={(text) => saveName(el.id, el.name, text)}
            onDone={stop}
            onTab={(direction) => {
              if (direction === 1) go('technology')
              else {
                stop()
                onTabOut?.(-1)
              }
            }}
          />
        ) : (
          el.name
        )}
      </div>
      {/* This line always takes its space, so selecting the node does not change its size. */}
      <div className="arch-technology" onDoubleClick={() => setEditing('technology')}>
        {editing === 'technology' ? (
          <InlineInput
            label="Edit technology"
            value={el.properties.technology}
            placeholder="Technology"
            onSave={(text) => setTechnology(el.id, text.trim())}
            onDone={stop}
            onTab={(direction) => {
              if (direction === -1) go('name')
              else {
                stop()
                onTabOut?.(1)
              }
            }}
          />
        ) : (
          el.properties.technology || <span className="node-placeholder">Technology</span>
        )}
      </div>
    </div>
  )
}


/* =========================
   Use case nodes
   ========================= */

export const USE_CASE_LABELS: Record<UseCaseType, string> = { actor: 'Actor', use_case: 'Use case', system_boundary: 'System boundary' }

// A person or system outside the one being drawn, as a stick figure with its name under it. The picture fills the box of the actor, so it grows with it, and its arms reach nearly to the sides of the box, so the lines that end there start close to it.
function ActorFigure() {
  return (
    <svg className="actor-figure" viewBox="0 0 54 64" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="27" cy="10" r="7" />
      <path d="M27 17v21M7 26h40M27 38L11 61M27 38l16 23" />
    </svg>
  )
}

// An actor, a use case (an oval) or a system boundary (a frame to put use cases in). Double-click, or click a selected
// one, to rename it. Actors and use cases take lines, and a boundary does not. A boundary is picked up by its title bar
// or by its frame.
export function UseCaseNode({ data, selected }: NodeProps) {
  const { elements } = useModel()
  const { elementId, renaming, onEditDone, onResize, onTabOut } = data as NodeData
  const el = elements[elementId]
  const [editing, setEditing] = useState(false)
  const renameOnClick = useEditOnClick(selected, () => setEditing(true))
  const box = useRef<HTMLDivElement>(null)
  const { hovering, ...hover } = useHover()

  if (!el || !isUseCaseType(el.type)) return null

  const stop = () => {
    setEditing(false)
    onEditDone?.()
  }

  return (
    <div ref={box} data-tip={el.description || undefined} aria-description={el.description || undefined} className={`usecase-node ${el.type}${selected ? ' selected' : ''}${hovering ? ' hovering' : ''}`} {...hover}>
      {el.type !== 'system_boundary' && <Anchors oval={el.type === 'use_case'} />}
      <Resizer visible={selected} onResize={onResize} content={box} proportional={el.type === 'actor'} />
      {el.type === 'actor' && <><span className="actor-frame" aria-hidden="true" /><ActorFigure /></>}
      {el.type === 'system_boundary' && <div className="boundary-frame" />}
      <div className="usecase-name" onDoubleClick={() => setEditing(true)} {...renameOnClick}>
        {editing || renaming ? (
          <InlineInput
            label="Edit name"
            value={el.name}
            onSave={(text) => saveName(el.id, el.name, text)}
            onDone={stop}
            onTab={(direction) => {
              stop()
              onTabOut?.(direction)
            }}
          />
        ) : (
          el.name
        )}
      </div>
    </div>
  )
}


/* =========================
   Note node
   ========================= */

// Text with line breaks, edited in place. Enter starts a new line, Ctrl or Cmd with Enter saves, clicking away saves, and Escape gives
// up. Only the first way out counts, so leaving by Ctrl+Enter does not also save when the box loses focus.
export function NoteEditor({ value, onSave, onDone }: { value: string; onSave: (text: string) => void; onDone: () => void }) {
  const settled = useRef(false)
  const inputRef = useRef<HTMLDivElement>(null)

  // A new node is hidden until React Flow has measured it, and a hidden box cannot take focus, so focusing is tried again on the next frames.
  useEffect(() => {
    let frame = 0
    let tries = 0
    const input = inputRef.current
    if (input) input.textContent = value
    const caretAtEnd = () => {
      const caret = document.createRange()
      caret.selectNodeContents(input!)
      caret.collapse(false)
      window.getSelection()?.removeAllRanges()
      window.getSelection()?.addRange(caret)
    }
    const focus = () => {
      if (!input) return
      input.focus()
      if (document.activeElement !== input && tries++ < 30) frame = requestAnimationFrame(focus)
      else {
        caretAtEnd()
        // A double-click selects a word just as the box opens, so the caret is put at the end again on the next frame, unless typing has begun.
        frame = requestAnimationFrame(() => input.textContent === value && caretAtEnd())
      }
    }
    focus()
    return () => cancelAnimationFrame(frame)
    // The text is only set when the box opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = (text: string, save: boolean) => {
    if (settled.current) return
    settled.current = true
    if (save) onSave(text)
    onDone()
  }

  return (
    <div
      ref={inputRef}
      className="note-input nodrag nopan nowheel"
      role="textbox"
      aria-label="Edit text"
      aria-multiline="true"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onBlur={(e) => finish(e.currentTarget.textContent ?? '', true)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') finish(e.currentTarget.textContent ?? '', false)
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          finish(e.currentTarget.textContent ?? '', true)
        }
      }}
    />
  )
}

// A note has a border, and a text box has none. Double-click it, or click it when it is picked, to type in it. The text wraps at the
// width of the box, and the box grows downwards when the text needs more room. A note has no lines to other boxes, so no arrows.
export function NoteNode({ data, selected }: NodeProps) {
  const { elements } = useModel()
  const { elementId, renaming, onEditDone, onResize } = data as NodeData
  const el = elements[elementId]
  const [editing, setEditing] = useState(false)
  const editOnClick = useEditOnClick(selected, () => setEditing(true))
  const box = useRef<HTMLDivElement>(null)

  if (!el || el.type !== 'note') return null

  const { text, style } = el.properties
  const typing = editing || renaming
  const stop = () => {
    setEditing(false)
    onEditDone?.()
  }

  return (
    <div ref={box} className={`note-node ${style}${selected ? ' selected' : ''}${text || typing ? '' : ' empty'}`} onDoubleClick={() => setEditing(true)} {...editOnClick}>
      <Resizer visible={selected} onResize={onResize} content={box} />
      {style === 'note' && <div className="note-shape" aria-hidden="true" />}
      <div className="note-text">{typing ? <NoteEditor value={text} onSave={(next) => setNoteText(el.id, next)} onDone={stop} /> : text}</div>
    </div>
  )
}


/* =========================
   Suggested class
   ========================= */

type SuggestionData = { name: string; stereotype: Stereotype; onAccept: () => void; onDismiss: () => void }

// A class that another diagram suggests. It is drawn faint and dashed, and is not part of the model until it is accepted.
export function SuggestedNode({ data }: NodeProps) {
  const { name, stereotype, onAccept, onDismiss } = data as SuggestionData
  return (
    <div className="class-node suggested-node">
      <div className="class-head">
        <span className="class-stereotype">«{stereotype}»</span>
        <div className="class-name">{name}</div>
      </div>
      <div className="suggested-actions nodrag">
        <button className="icon-button" aria-label={`Accept ${name}`} onClick={onAccept}><CheckIcon /></button>
        <button className="icon-button" aria-label={`Dismiss ${name}`} onClick={onDismiss}><CloseIcon /></button>
      </div>
    </div>
  )
}
