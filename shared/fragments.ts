import { onGrid, STEP, up } from './grid'
import type { Fragment, FragmentKind } from './schema'


/* =========================
   Fragments
   ========================= */

// The least size of a fragment, and how far from the top and bottom the dividing line of an alt has to be, so each part is tall enough
// to write in.
export const MIN_WIDTH = 120
export const MIN_HEIGHT = 80
export const MIN_PART = 30

// The size of a new fragment, and how far outside what it wraps it goes.
export const DEFAULT_WIDTH = 360
export const DEFAULT_HEIGHT = 140
export const WRAP_PAD = 30

export type Box = { left: number; right: number; top: number; bottom: number }

const down = (value: number) => Math.floor(value / STEP) * STEP

// A fragment that is right: every edge on the grid, at least the least width and height, and for an alt the dividing line inside, a least part
// from each edge. An alt that has no line gets one in the middle. A loop or an opt has none. The left and top stay where they are, and the
// right and bottom give way.
export function tidyFragment(fragment: Fragment): Fragment {
  const left = onGrid(fragment.left)
  const top = onGrid(fragment.top)
  const right = Math.max(onGrid(fragment.right), left + MIN_WIDTH)
  const bottom = Math.max(onGrid(fragment.bottom), top + MIN_HEIGHT)
  const { elseAt, elseCondition, ...rest } = fragment
  if (fragment.kind !== 'alt') return { ...rest, left, right, top, bottom }
  const divider = Math.min(Math.max(onGrid(elseAt ?? (top + bottom) / 2), top + MIN_PART), bottom - MIN_PART)
  return { ...rest, left, right, top, bottom, elseAt: divider, ...(elseCondition === undefined ? {} : { elseCondition }) }
}

// A new fragment of the usual size, in the middle of the place given. An alt has its dividing line in the middle, with the text else.
export function newFragment(kind: FragmentKind, centre: { x: number; y: number }, id = ''): Fragment {
  const left = onGrid(centre.x - DEFAULT_WIDTH / 2)
  const top = onGrid(centre.y - DEFAULT_HEIGHT / 2)
  return tidyFragment({ id, kind, left, right: left + DEFAULT_WIDTH, top, bottom: top + DEFAULT_HEIGHT, condition: '', ...(kind === 'alt' ? { elseCondition: 'else' } : {}) })
}

// The box a fragment is drawn in to wrap the boxes given: a little way outside all of them, on the grid, and never smaller than the least.
export function wrapBox(boxes: Box[]): Box {
  const left = down(Math.min(...boxes.map((b) => b.left)) - WRAP_PAD)
  const top = down(Math.min(...boxes.map((b) => b.top)) - WRAP_PAD)
  const right = Math.max(up(Math.max(...boxes.map((b) => b.right)) + WRAP_PAD), left + MIN_WIDTH)
  const bottom = Math.max(up(Math.max(...boxes.map((b) => b.bottom)) + WRAP_PAD), top + MIN_HEIGHT)
  return { left, right, top, bottom }
}

// A fragment moved across and down, with its dividing line. Its size stays.
export const moveFragment = (fragment: Fragment, dx: number, dy: number): Fragment =>
  tidyFragment({
    ...fragment,
    left: fragment.left + dx,
    right: fragment.right + dx,
    top: fragment.top + dy,
    bottom: fragment.bottom + dy,
    ...(fragment.elseAt === undefined ? {} : { elseAt: fragment.elseAt + dy }),
  })

// Whether the whole of a fragment is inside a box, which is when a box dragged over empty space picks it.
export const enclosedBy = (fragment: Fragment, area: Box) =>
  fragment.left >= area.left && fragment.right <= area.right && fragment.top >= area.top && fragment.bottom <= area.bottom

// The order fragments are drawn in, the first at the bottom. The largest is drawn first and the smaller ones on top of it, so a fragment inside
// another is never covered by it. A picked fragment is drawn last, so it can always be reached. Fragments of the same size stay in the
// order they were made.
export function drawingOrder<T extends Box & { id: string }>(fragments: T[], picked: string[]): T[] {
  const area = (f: Box) => (f.right - f.left) * (f.bottom - f.top)
  const rank = (f: T) => (picked.includes(f.id) ? 1 : 0)
  return fragments
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f) - rank(b.f) || (rank(a.f) ? a.i - b.i : area(b.f) - area(a.f) || a.i - b.i))
    .map(({ f }) => f)
}
