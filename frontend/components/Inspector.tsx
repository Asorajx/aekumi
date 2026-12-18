import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { ChevronRightIcon, LockIcon } from './icons'


/* =========================
   Section
   ========================= */

// Which sections the person has opened or closed. It is kept while the app is open, so a section stays as it was left when something else is picked.
const remembered = new Map<string, boolean>()

// Opens a section from outside, as adding something to it does. It shows the next time the panel is drawn, which a change to the model causes.
export const openSection = (id: string) => remembered.set(id, true)

type SectionProps = {
  id: string
  title: string
  summary?: string // Shown beside the title while the section is closed, so what is inside can still be seen.
  empty?: boolean // The summary says there is nothing inside, so it is lighter.
  action?: { label: string; icon: ReactNode; onClick: () => void } // A button at the end of the heading that does its own thing and does not open or close the section.
  defaultOpen?: boolean
  children: ReactNode
}

// A heading that opens and closes the fields under it. All of the heading is the button, and its arrow turns.
export function Section({ id, title, summary, empty = false, action, defaultOpen = true, children }: SectionProps) {
  return (
    <details className="inspector-section" open={remembered.get(id) ?? defaultOpen}>
      <summary className="inspector-heading" onClick={(e) => remembered.set(id, !e.currentTarget.parentElement!.hasAttribute('open'))}>
        <ChevronRightIcon size={12} />
        <span className="inspector-title">{title}</span>
        {summary && <span className={`inspector-summary${empty ? ' empty' : ''}`} data-tip={summary} data-tip-clipped>{summary}</span>}
        {action && (
          <button
            type="button"
            className="icon-button inspector-action"
            aria-label={action.label}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              action.onClick()
            }}
          >
            {action.icon}
          </button>
        )}
      </summary>
      <div className="inspector-body">{children}</div>
    </details>
  )
}


/* =========================
   Kind
   ========================= */

// What the picked thing is, for a panel that has no picture of it.
export function Kind({ children }: { children: ReactNode }) {
  return <div className="inspector-kind">{children}</div>
}


/* =========================
   Identity
   ========================= */

// What the picked thing is: a picture on the left, and the fields that name it stacked beside it.
export function Identity({ picture, children }: { picture: ReactNode; children: ReactNode }) {
  return (
    <div className="inspector-identity">
      {picture}
      <div className="inspector-identity-fields">{children}</div>
    </div>
  )
}


/* =========================
   Row
   ========================= */

// A field with its name beside it, so a form takes one line for each field.
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="inspector-row">
      <span className="inspector-name">{label}</span>
      {children}
    </div>
  )
}


/* =========================
   Labelled
   ========================= */

// A field with its name above it, for fields that sit side by side.
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="inspector-labelled">
      <span className="inspector-name">{label}</span>
      {children}
    </div>
  )
}


/* =========================
   Number field
   ========================= */

type NumberFieldProps = {
  label: string // What it is called for assistive technology and the tooltip.
  prefix: ReactNode // A letter or an icon shown inside the field before the number.
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  locked?: string // Why it cannot be typed in. It still shows its value, with a lock and the reason when it is hovered or focused.
}

// A whole number. What is typed is kept until the field is left or Enter is pressed, and anything that is not a whole number in range puts the old one back.
// Escape puts back what was there when the field was entered, and the arrow keys step by one, or ten with Shift.
export function NumberField({ label, prefix, value, onCommit, min = 0, max = 100000, locked }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value))
  const focused = useRef(false)
  const entered = useRef(value)
  const cancelled = useRef(false)

  // A change from elsewhere, such as dragging the edge of a box, shows at once, unless the field is being typed in.
  useEffect(() => {
    if (!focused.current) setDraft(String(value))
  }, [value])

  const take = (text: string) => {
    const n = Number(text)
    return text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : undefined
  }
  const leave = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancelled.current = true
      setDraft(String(entered.current))
      e.currentTarget.blur()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.currentTarget.blur()
    } else if (!locked && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const next = Math.min(max, Math.max(min, (take(draft) ?? value) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)))
      setDraft(String(next))
      onCommit(next)
    }
  }

  return (
    <label className={`inspector-number${locked ? ' locked' : ''}`} data-tip={locked ? `${label}: ${locked}` : label}>
      <span className="inspector-affix" aria-hidden="true">{locked ? <LockIcon size={12} /> : prefix}</span>
      <input
        inputMode="numeric"
        aria-label={locked ? `${label}, ${locked}` : label}
        readOnly={!!locked}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          focused.current = true
          cancelled.current = false
          entered.current = value
          e.currentTarget.select()
        }}
        onBlur={() => {
          focused.current = false
          const n = cancelled.current ? undefined : take(draft)
          if (n !== undefined && n !== value) onCommit(n)
          setDraft(String(n ?? value))
        }}
        onKeyDown={leave}
      />
    </label>
  )
}


/* =========================
   Choice groups
   ========================= */

type Option<T extends string> = { value: T; label: string; icon: ReactNode }

// Moves to the next or the previous choice with the arrow keys, and focuses it.
function useArrows<T extends string>(options: Option<T>[], onChange: (value: T) => void) {
  const group = useRef<HTMLDivElement>(null)
  const move = (e: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = options[(at + step + options.length) % options.length]
    onChange(next.value)
    group.current?.querySelectorAll('button')[options.indexOf(next)]?.focus()
  }
  return { group, move }
}

type GroupProps<T extends string> = { label: string; value: T; options: Option<T>[]; onChange: (value: T) => void }

// One choice out of a few, as buttons with pictures. Each button is described by its name when it is hovered or focused, and the arrow keys move between them.
export function IconGroup<T extends string>({ label, value, options, onChange, turned = false }: GroupProps<T> & { turned?: boolean }) {
  const { group, move } = useArrows(options, onChange)
  return (
    <div ref={group} className={`segmented icons${turned ? ' turned' : ''}`} role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-label={o.label} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={(e) => move(e, i)}>
          {o.icon}
        </button>
      ))}
    </div>
  )
}

// One choice out of a few, as large buttons with a picture and a name, for a choice that changes how everything else in the section works. The one that
// is chosen has the colour of the accent, so it can be seen at once.
export function ChoiceGroup<T extends string>({ label, value, options, onChange }: GroupProps<T>) {
  const { group, move } = useArrows(options, onChange)
  return (
    <div ref={group} className="inspector-choice" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={(e) => move(e, i)}>
          {o.icon}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}
