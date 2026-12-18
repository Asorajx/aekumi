import { Fragment, useState } from 'react'
import { WIRE_CATEGORIES } from '../../shared/wireKinds'
import { GridIcon, ListIcon, SearchIcon } from '../components/icons'
import { usePaletteView } from '../core/viewSettings'
import { addFromPalette, PALETTE_TYPE, usePalette } from '../modeling/palette'


/* =========================
   Previews
   ========================= */

// A small drawing of what an item adds, in the lines of the app. It is chosen by the name of the item, so a new kind of item without a drawing of its own
// still has a plain box.
const KINDS: [RegExp, string][] = [
  [/^boundary class$/, 'boundary-class'], [/^control class$/, 'control-class'], [/^entity class$/, 'entity-class'], [/class$/, 'class'],
  [/^actor$/, 'actor'], [/^use case$/, 'usecase'], [/boundary$/, 'boundary'], [/^system$/, 'system'], [/^container$/, 'container'],
  [/^component$/, 'component'], [/^external system$/, 'external'], [/^datastore$/, 'datastore'], [/^screen$/, 'screen'],
  [/^heading$/, 'heading'], [/^link$/, 'link'], [/^button$/, 'button'], [/^input$/, 'input'], [/^textarea$/, 'textarea'], [/^dropdown$/, 'dropdown'], [/^checkbox$/, 'checkbox'], [/^radio$/, 'radio'], [/^switch$/, 'switch'], [/^image$/, 'image'], [/^avatar$/, 'avatar'], [/^navbar$/, 'navbar'], [/^divider$/, 'divider'], [/^note$/, 'note'], [/^text$/, 'text'], [/^activation bar$/, 'bar'], [/^(alt|loop|opt)$/, 'fragment'], [/^(card|modal)$/, 'card'], [/^text$/, 'wiretext'], [/^(list|menu)$/, 'list'], [/^table$/, 'table'], [/^(tabs|stepper)$/, 'tabs'], [/^alert$/, 'alert'], [/^badge$/, 'badge'], [/^progress$/, 'progress'], [/^chart$/, 'chart'],
  [/^login form$/, 'login'], [/^contact form$/, 'contact'], [/^page header$/, 'header'], [/^table with actions$/, 'table-actions'],
]

// The faint fill of the heading of a box, as the boxes of a diagram have.
const HEAD = { fill: 'currentColor', fillOpacity: 0.12, stroke: 'none' }

export function Preview({ name }: { name: string }) {
  const kind = KINDS.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? 'box'
  return (
    <svg className="palette-preview" viewBox="0 0 64 40" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind.endsWith('class') && <><rect x="12" y="4" width="40" height="32" rx="2" /><path d="M12 15h40M12 26h40" /><path d="M12 6.5A2.5 2.5 0 0 1 14.5 4h35A2.5 2.5 0 0 1 52 6.5V15H12z" {...HEAD} /><path d="M20 9.5h14M17 20h18M17 31h18" strokeWidth={1} /></>}
      {kind === 'boundary-class' && <><circle cx="45" cy="9.5" r="2.5" /><path d="M40 9.5h2.5" /></>}
      {kind === 'control-class' && <><circle cx="45" cy="9.5" r="2.5" /><path d="M44 6l2-1.5M44 6l2 1.5" strokeWidth={1} /></>}
      {kind === 'entity-class' && <><circle cx="45" cy="8.5" r="2.5" /><path d="M42 12.5h6" /></>}
      {kind === 'actor' && <><circle cx="32" cy="9" r="4" /><path d="M32 13v13M23 18h18M32 26l-7 10M32 26l7 10" /></>}
      {kind === 'usecase' && <ellipse cx="32" cy="20" rx="22" ry="12" />}
      {kind === 'boundary' && <><rect x="8" y="5" width="48" height="30" rx="2" strokeDasharray="4 3" /><path d="M14 11h14" /></>}
      {kind === 'system' && <><rect x="8" y="5" width="48" height="30" rx="3" /><path d="M8 14h48" /><path d="M8 8a3 3 0 0 1 3-3h42a3 3 0 0 1 3 3v6H8z" {...HEAD} /></>}
      {kind === 'container' && <><rect x="8" y="6" width="48" height="28" rx="3" /><rect x="16" y="14" width="32" height="14" rx="2" /></>}
      {kind === 'component' && <><rect x="12" y="6" width="44" height="28" rx="2" /><rect x="7" y="12" width="10" height="5" rx="1" /><rect x="7" y="23" width="10" height="5" rx="1" /></>}
      {kind === 'external' && <><rect x="8" y="6" width="48" height="28" rx="3" strokeDasharray="4 3" /><path d="M18 20h28" /></>}
      {kind === 'datastore' && <><path d="M14 10v20c0 3 8 5 18 5s18-2 18-5V10" /><ellipse cx="32" cy="10" rx="18" ry="5" /></>}
      {kind === 'screen' && <><rect x="8" y="6" width="48" height="28" rx="2" /><path d="M8 13h48" /><path d="M8 8.5A2.5 2.5 0 0 1 10.5 6h43A2.5 2.5 0 0 1 56 8.5V13H8z" {...HEAD} /></>}
      {kind === 'note' && <><path d="M14 5h28l8 8v22H14z" /><path d="M42 5v8h8M20 21h24M20 27h18" strokeWidth={1} /></>}
      {kind === 'text' && <path d="M22 32l10-24 10 24M26 24h12" />}
      {kind === 'bar' && <><path d="M32 3v34" strokeDasharray="3 3" /><rect x="28" y="12" width="8" height="18" /></>}
      {kind === 'fragment' && <><rect x="6" y="6" width="52" height="28" /><path d="M6 14h14l4-4" /></>}
      {kind === 'button' && <><rect x="12" y="11" width="40" height="18" rx="9" /><path d="M24 20h16" strokeWidth={1} /></>}
      {kind === 'input' && <><rect x="8" y="12" width="48" height="16" rx="2" /><path d="M14 20h12" strokeWidth={1} /></>}
      {kind === 'image' && <><rect x="10" y="6" width="44" height="28" rx="2" /><path d="M10 28l12-10 9 8 7-6 16 10" strokeWidth={1} /><circle cx="42" cy="14" r="2.5" /></>}
      {kind === 'heading' && <path d="M12 12h40M12 22h26M12 30h32" strokeWidth={kind === 'heading' ? 2.5 : 1.5} />}
      {kind === 'link' && <path d="M14 20h36M14 26h36" strokeWidth={1} />}
      {kind === 'textarea' && <><rect x="8" y="6" width="48" height="28" rx="2" /><path d="M14 13h20M14 19h14" strokeWidth={1} /></>}
      {kind === 'dropdown' && <><rect x="8" y="12" width="48" height="16" rx="2" /><path d="M44 18l4 4 4-4" strokeWidth={1} /></>}
      {kind === 'checkbox' && <><rect x="14" y="13" width="14" height="14" rx="2" /><path d="M17 20l3 3 5-6M34 20h14" strokeWidth={1} /></>}
      {kind === 'radio' && <><circle cx="21" cy="20" r="7" /><circle cx="21" cy="20" r="3" fill="currentColor" /><path d="M34 20h14" strokeWidth={1} /></>}
      {kind === 'switch' && <><rect x="10" y="12" width="26" height="16" rx="8" /><circle cx="28" cy="20" r="4" fill="currentColor" /><path d="M42 20h12" strokeWidth={1} /></>}
      {kind === 'avatar' && <><circle cx="32" cy="20" r="14" /><circle cx="32" cy="16" r="4" strokeWidth={1} /><path d="M24 29a8 6 0 0 1 16 0" strokeWidth={1} /></>}
      {kind === 'navbar' && <><rect x="4" y="9" width="56" height="16" rx="1" /><path d="M10 17h12M32 17h8M44 17h8" strokeWidth={1} /></>}
      {kind === 'divider' && <path d="M6 20h52" />}
      {kind === 'card' && <><rect x="12" y="5" width="40" height="30" rx="3" /><path d="M18 13h16M18 20h28M18 26h20" strokeWidth={1} /></>}
      {kind === 'wiretext' && <path d="M12 14h40M12 21h40M12 28h24" strokeWidth={1} />}
      {kind === 'list' && <><path d="M14 11h4M14 20h4M14 29h4" strokeWidth={2.5} /><path d="M24 11h24M24 20h24M24 29h24" strokeWidth={1} /></>}
      {kind === 'table' && <><rect x="8" y="6" width="48" height="28" rx="1" /><path d="M8 15h48M8 24h48M26 6v28M42 6v28" strokeWidth={1} /></>}
      {kind === 'tabs' && <><path d="M8 28h48" /><path d="M10 28V16h14v12M30 20h8M44 20h8" strokeWidth={1} /></>}
      {kind === 'alert' && <><rect x="8" y="10" width="48" height="20" rx="3" /><path d="M16 20h26" strokeWidth={1} /><circle cx="49" cy="20" r="2" /></>}
      {kind === 'badge' && <><rect x="16" y="13" width="32" height="14" rx="7" /><path d="M24 20h16" strokeWidth={1} /></>}
      {kind === 'progress' && <><rect x="8" y="16" width="48" height="8" rx="4" /><path d="M8 20h28" strokeWidth={4} /></>}
      {kind === 'chart' && <><path d="M10 6v28h44" /><path d="M18 30V20M26 30V12M34 30V22M42 30V16" strokeWidth={3} /></>}
      {kind === 'login' && <><rect x="14" y="3" width="36" height="34" rx="2" /><rect x="19" y="9" width="26" height="6" rx="1" strokeWidth={1} /><rect x="19" y="18" width="26" height="6" rx="1" strokeWidth={1} /><rect x="25" y="28" width="14" height="5" rx="2.5" strokeWidth={1} /></>}
      {kind === 'contact' && <><rect x="14" y="3" width="36" height="34" rx="2" /><rect x="19" y="7" width="26" height="5" rx="1" strokeWidth={1} /><rect x="19" y="14" width="26" height="11" rx="1" strokeWidth={1} /><rect x="25" y="28" width="14" height="5" rx="2.5" strokeWidth={1} /></>}
      {kind === 'header' && <><rect x="4" y="6" width="56" height="10" rx="1" /><path d="M8 11h10M36 11h6M46 11h8" strokeWidth={1} /><path d="M8 24h28" strokeWidth={2.5} /><path d="M8 31h40" strokeWidth={1} /></>}
      {kind === 'table-actions' && <><rect x="40" y="4" width="16" height="6" rx="3" strokeWidth={1} /><rect x="8" y="13" width="48" height="23" rx="1" /><path d="M8 20h48M8 28h48M26 13v23M42 13v23" strokeWidth={1} /></>}
      {kind === 'box' && <rect x="10" y="8" width="44" height="24" rx="3" />}
    </svg>
  )
}


/* =========================
   Palette
   ========================= */

type Entry = { label: string; detail?: string; disabled?: boolean }

// The label of an Add item without the word Add, as a name.
const name = (label: string) => label.replace(/^Add /, '').replace(/^./, (c) => c.toUpperCase())

// The headings, in the order they are shown.
const CATEGORIES = ['Elements', ...WIRE_CATEGORIES, 'Patterns', 'Fragments', 'Annotations', 'Existing elements'] as const

const categoryOf = (item: Entry, group?: string): (typeof CATEGORIES)[number] =>
  item.detail === 'Existing' ? 'Existing elements' : (WIRE_CATEGORIES as readonly string[]).includes(group ?? '') ? (group as (typeof CATEGORIES)[number]) : group === 'Fragment' ? 'Fragments' : group === 'Pattern' ? 'Patterns' : /^(note|text)$/i.test(name(item.label)) ? 'Annotations' : 'Elements'

// The buttons that choose the grid or the list, at the end of the heading of the Palette.
export function PaletteViews() {
  const [view, setView] = usePaletteView()
  return (
    <span className="palette-views" role="group" aria-label="View">
      <button className="icon-button" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><GridIcon /></button>
      <button className="icon-button" aria-label="List view" aria-pressed={view === 'list'} onClick={() => setView('list')}><ListIcon /></button>
    </span>
  )
}

// The things that can be added to the diagram on screen, as drawings in a grid or as a list, as chosen. A click adds one as the Add menu does, and it
// can be dragged to the place it should go. Both views are the same items, so they add the same way.
export default function Palette() {
  const items = usePalette()
  const [view] = usePaletteView()
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase()

  // The items in one line, each with its place in it, which is how one is found when it is clicked or dropped, and with its heading.
  const entries: { item: Entry; at: number; category: (typeof CATEGORIES)[number] }[] = []
  for (const item of items) {
    if (item === 'separator') continue
    if ('items' in item) item.items.forEach((child) => entries.push({ item: child, at: entries.length, category: categoryOf(child, item.label) }))
    else entries.push({ item, at: entries.length, category: categoryOf(item) })
  }
  const shown = (category: string) => entries.filter((e) => e.category === category && (!words || name(e.item.label).toLowerCase().includes(words)))
  const headings = CATEGORIES.filter((c) => shown(c).length)

  return (
    <div className="palette">
      <label className="sidebar-search">
        <SearchIcon />
        <input type="search" aria-label="Search palette" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} />
      </label>
      {headings.map((heading) => (
        <Fragment key={heading}>
          <div className="section-label">
            {heading}
          </div>
          <div className={`palette-${view}`}>
            {shown(heading).map(({ item, at }) => (
              <button
                key={at}
                className="palette-item"
                disabled={item.disabled}
                draggable={!item.disabled}
                data-tip={item.detail ? `${name(item.label)}: ${item.detail}` : undefined}
                onDragStart={(e) => { e.dataTransfer.setData(PALETTE_TYPE, String(at)); e.dataTransfer.effectAllowed = 'copy' }}
                onClick={() => addFromPalette(at)}
              >
                <Preview name={name(item.label)} />
                <span>{name(item.label)}</span>
              </button>
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  )
}
