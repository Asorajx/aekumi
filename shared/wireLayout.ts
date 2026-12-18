import { onGrid, STEP } from './grid'
import { sizeOf, WIRE } from './wireKinds'
import type { Device, WireKind } from './wireKinds'


/* =========================
   Laying out parts
   ========================= */

// Works out where the parts of a wireframe go when a template does not say. A part with a place of its own keeps it, and the parts without one are
// put after the ones that have one, one under the other (or side by side), with a gap between, inside the padding of what holds them. A part grows to
// hold what is in it, so nothing sticks out, except a screen, which keeps the size of its device. Everything is on the grid. Sizes that are given are
// always kept. A modal is not in the flow: it is laid over the part it is in, in the middle, and does not make that part bigger.

export type LayoutIn = {
  kind: WireKind
  text?: string
  items?: string[]
  device?: Device
  layout?: { direction: 'column' | 'row'; gap?: number; padding?: number; align?: 'start' | 'center' | 'end' | 'stretch'; width?: 'fill' | 'hug'; height?: 'fill' | 'hug' }
  // Where it is, relative to what holds it, when it is given. A part that is there already has all four.
  x?: number
  y?: number
  width?: number
  height?: number
  // The size a part that is there has now, when it may grow to hold what is put in it. It never gets smaller than this.
  least?: { width: number; height: number }
  parts: LayoutIn[]
}
export type LayoutOut = { x: number; y: number; width: number; height: number; parts: LayoutOut[] }

export const LAYOUT_GAP = 20
export const LAYOUT_PADDING = 20
export const SCREEN_GAP = 100
const HEADER = 30 // The room a container keeps at its top for its text.
const CHARACTER = 7.5
const ITEM_HEIGHT = 26 // The room an entry of a list takes.

const up = (n: number) => Math.ceil(n / STEP) * STEP
const HEADED: readonly WireKind[] = ['screen', 'card', 'modal', 'container']

// The size a part has when it is not given: the one its kind starts with, a screen's from its device, and wider for a long text.
export function natural(p: LayoutIn): { width: number; height: number } {
  if (p.kind === 'screen') return sizeOf(p.device ?? 'desktop')
  const meta = WIRE[p.kind]
  const wide = ['button', 'link', 'badge', 'heading', 'text', 'checkbox', 'radio', 'switch', 'alert'].includes(p.kind)
  const longest = Math.max(0, ...(p.text ?? '').split('\n').map((l) => l.length))
  // A list or a menu is as high as it needs to be for its entries.
  const listed = p.kind === 'list' || p.kind === 'menu'
  return { width: wide ? Math.max(meta.width, up(longest * CHARACTER + 50)) : meta.width, height: listed ? Math.max(meta.height, up((p.items?.length ?? 0) * ITEM_HEIGHT + 30)) : meta.height }
}

const direction = (p: Pick<LayoutIn, 'kind' | 'layout'>) => p.layout?.direction ?? (p.kind === 'navbar' || p.kind === 'tabs' ? 'row' : 'column')

// The sizes of a part that the layout sets when the part it is in is arranged, so a size that is typed would be replaced. A column that stretches
// sets the width of what is in it, a row that stretches sets the height, and a part that asks to fill takes the width of what holds it.
export type ControlledSize = 'stretch' | 'fill'
export function controlledSizes(own: Pick<LayoutIn, 'layout'>, parent: Pick<LayoutIn, 'kind' | 'layout'> | undefined): { width?: ControlledSize; height?: ControlledSize } {
  if (!parent) return {}
  const stretch = parent.layout?.align === 'stretch'
  const row = direction(parent) === 'row'
  return {
    ...(own.layout?.width === 'fill' ? { width: 'fill' as const } : !row && stretch ? { width: 'stretch' as const } : {}),
    ...(row && stretch ? { height: 'stretch' as const } : {}),
  }
}

// Lays out one part and what is in it, with the width it is given by what holds it when its own width is not given. Places are relative to its parent.
function place(p: LayoutIn, given: number | undefined): LayoutOut {
  const size = natural(p)
  const width = p.width !== undefined ? p.width : given !== undefined ? given : (p.least?.width ?? size.width)
  const row = direction(p) === 'row'
  const padding = p.layout?.padding ?? (p.parts.length === 0 ? 0 : row ? LAYOUT_PADDING / 2 : LAYOUT_PADDING)
  const gap = p.layout?.gap ?? LAYOUT_GAP
  const top = padding + (HEADED.includes(p.kind) && p.text ? HEADER : 0)
  const align = p.layout?.align ?? (row ? 'center' : 'start')
  const inner = width - 2 * padding

  // The children that have a place keep it, and what they take up is where the others start.
  const out = p.parts.map((c): LayoutOut => (c.x !== undefined && c.y !== undefined ? place(c, undefined) : place(c, !row && (align === 'stretch' || c.layout?.width === 'fill') ? inner : undefined)))
  const fixed = p.parts.map((c) => c.x !== undefined && c.y !== undefined)
  const overlay = p.parts.map((c, i) => c.kind === 'modal' && !fixed[i])
  let along = Math.max(row ? padding : top, ...p.parts.flatMap((_, i) => (fixed[i] ? [(row ? p.parts[i].x! + out[i].width : p.parts[i].y! + out[i].height) + gap] : [])))
  let across = 0
  p.parts.forEach((c, i) => {
    out[i].x = fixed[i] ? c.x! : 0
    out[i].y = fixed[i] ? c.y! : 0
  })
  p.parts.forEach((_, i) => {
    if (fixed[i] || overlay[i]) return
    const o = out[i]
    if (row) {
      o.x = along
      along += o.width + gap
      across = Math.max(across, o.height)
    } else {
      o.y = along
      along += o.height + gap
      o.x = align === 'center' ? Math.floor((inner - o.width) / 2 / STEP) * STEP + padding : align === 'end' ? inner - o.width + padding : padding
    }
  })
  if (row) {
    const room = (p.height ?? natural(p).height) - top - padding
    const high = Math.max(across, room)
    p.parts.forEach((_, i) => {
      if (fixed[i] || overlay[i]) return
      const o = out[i]
      o.y = top + (align === 'center' ? Math.floor((high - o.height) / 2 / STEP) * STEP : align === 'end' ? high - o.height : 0)
      if (align === 'stretch') o.height = high
    })
  }

  // The size it needs to hold its children, with the padding. A size that is given is kept, and a part grows only when it is not given.
  // On a part that is there, a part that keeps its place is only held, with no padding added, so nothing is moved or grown for what was already placed.
  const flowed = out.map((o, i) => ({ o, held: !!p.least && fixed[i] })).filter((_, i) => !overlay[i])
  const edge = (side: 'x' | 'y', size: 'width' | 'height') => (flowed.length === 0 ? 0 : Math.max(...flowed.map(({ o, held }) => o[side] + o[size] + (held ? 0 : padding))))
  const reach = { x: edge('x', 'width'), y: edge('y', 'height') }
  // A screen has the size of its device and does not grow, unless its layout says to fit what is in it.
  const screen = p.kind === 'screen'
  const w = p.width !== undefined ? width : p.layout?.width === 'hug' ? up(reach.x) : screen ? width : Math.max(width, up(reach.x))
  const own = p.least?.height ?? size.height
  const height = p.height !== undefined ? p.height : p.layout?.height === 'hug' && p.parts.length > 0 ? up(reach.y) : screen ? own : Math.max(own, up(reach.y))
  // A modal is in the middle of the part it is over.
  out.forEach((o, i) => {
    if (!overlay[i]) return
    o.x = Math.max(0, Math.floor((w - o.width) / 2 / STEP) * STEP)
    o.y = Math.max(0, Math.floor((height - o.height) / 2 / STEP) * STEP)
  })
  return { x: 0, y: 0, width: onGrid(w), height: onGrid(height), parts: out }
}

// The places of the parts at the top of a wireframe, from where the first one without a place may go. Screens and other parts without a place
// go side by side after the ones that have one.
export function layoutParts(roots: LayoutIn[], start: { x: number; y: number }): LayoutOut[] {
  const out = roots.map((r) => place(r, undefined))
  let x = Math.max(start.x, ...roots.flatMap((r, i) => (r.x !== undefined && r.y !== undefined ? [r.x + out[i].width + SCREEN_GAP] : [])))
  roots.forEach((r, i) => {
    if (r.x !== undefined && r.y !== undefined) {
      out[i].x = r.x
      out[i].y = r.y
      return
    }
    out[i].x = x
    out[i].y = start.y
    x += out[i].width + SCREEN_GAP
  })
  return out
}
