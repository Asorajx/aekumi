import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Element, Op, Snapshot } from '../../../../shared/schema'
import { checkModel } from '../../../../shared/modelIntegrity'
import { reduce } from '../../../../frontend/core/reducer'
import {
  addPart, addPattern, arrangeParts, deleteDiagram, getModel, loadModel, moveNodes, orderPart, pasteElements, redo, removeElementsFromDiagram, resizeNode, setDevice, setPart, sizeNodes, undo,
} from '../../../../frontend/core/model'


/* =========================
   Fixtures
   ========================= */

const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: [],
  relationships: [],
  diagrams: [{ id: 'w', type: 'wireframe', name: 'Home', nodes: [] }, { id: 'c', type: 'class', name: 'Classes', nodes: [] }],
  tasks: [],
}

const write = vi.fn<(ops: Op[]) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write } })
  loadModel(structuredClone(snapshot))
})

const model = () => getModel()
const wire = (id: string) => model().elements[id] as Extract<Element, { type: 'wire' }>
const node = (id: string) => model().diagrams.w.nodes.find((n) => n.elementId === id)!
const order = () => model().diagrams.w.nodes.map((n) => n.elementId)

// A screen with a card in it, and a button in the card.
function page() {
  const screen = addPart('w', 'screen', { x: 0, y: 0 })
  const card = addPart('w', 'card', { x: 100, y: 100 })
  const button = addPart('w', 'button', { x: 120, y: 120 })
  return { screen, card, button }
}


/* =========================
   Adding
   ========================= */

describe('adding a part', () => {
  it('has the text, items and size its kind starts with, with no name', () => {
    const id = addPart('w', 'dropdown', { x: 30, y: 40 })
    expect(wire(id)).toMatchObject({ type: 'wire', name: '', parentId: null, properties: { kind: 'dropdown', text: 'Dropdown', items: ['Option 1', 'Option 2', 'Option 3'] } })
    expect(node(id)).toMatchObject({ x: 30, y: 40, width: 240, height: 40 })
  })

  it('is a desktop screen with the size of one, and never inside anything', () => {
    const a = addPart('w', 'screen', { x: 0, y: 0 })
    const b = addPart('w', 'screen', { x: 100, y: 100 })
    expect(wire(a).properties.device).toBe('desktop')
    expect(node(a)).toMatchObject({ width: 1280, height: 800 })
    expect(wire(b).parentId).toBeNull()
  })

  it('goes inside the smallest container the point is over', () => {
    const { screen, card, button } = page()
    expect(wire(card).parentId).toBe(screen)
    expect(wire(button).parentId).toBe(card)
    expect(addPart('w', 'text', { x: 900, y: 700 }) && wire(Object.keys(model().elements).at(-1)!).parentId).toBe(screen)
  })

  it('is one undo step, and one redo', () => {
    const { card } = page()
    undo()
    expect(model().elements[card]).toBeDefined()
    expect(Object.keys(model().elements)).toHaveLength(2)
    redo()
    expect(Object.keys(model().elements)).toHaveLength(3)
  })

  it('is refused on a diagram that cannot hold parts', () => {
    expect(addPart('c', 'button')).toBe('')
  })
})

describe('setting what a part has', () => {
  it('changes it, takes one away with undefined, and writes nothing when nothing changes', () => {
    const id = addPart('w', 'input', { x: 0, y: 0 })
    setPart(id, { required: true, text: 'Email' })
    expect(wire(id).properties).toMatchObject({ required: true, text: 'Email' })
    setPart(id, { required: undefined })
    expect('required' in wire(id).properties).toBe(false)
    write.mockClear()
    setPart(id, { text: 'Email' })
    expect(write).not.toHaveBeenCalled()
  })
})


/* =========================
   Moving
   ========================= */

describe('moving a part', () => {
  it('takes the parts inside it along by the same distance, in one undo step', () => {
    const { screen, card, button } = page()
    const before = { card: { ...node(card) }, button: { ...node(button) } }
    moveNodes('w', [{ ...node(card), x: 200, y: 160 }])
    expect(node(card)).toMatchObject({ x: 200, y: 160 })
    expect(node(button)).toMatchObject({ x: 220, y: 180 })
    expect(wire(card).parentId).toBe(screen)
    undo()
    expect(node(card)).toEqual(before.card)
    expect(node(button)).toEqual(before.button)
  })

  it('does not move a part twice when it is moved with the part it is inside', () => {
    const { card, button } = page()
    moveNodes('w', [{ ...node(card), x: 200, y: 160 }, { ...node(button), x: 220, y: 180 }])
    expect(node(button)).toMatchObject({ x: 220, y: 180 })
  })

  it('puts a part in the container its middle is over, drawn above it', () => {
    const { screen, card, button } = page()
    const free = addPart('w', 'button', { x: 800, y: 600 })
    expect(wire(free).parentId).toBe(screen)
    // The move gives only where the part is now, as the canvas does, and the part keeps its size.
    moveNodes('w', [{ elementId: free, x: 120, y: 130 }])
    expect(wire(free).parentId).toBe(card)
    expect(node(free)).toMatchObject({ x: 120, y: 130, width: 120, height: 40 })
    expect(order().indexOf(free)).toBeGreaterThan(order().indexOf(card))
    undo()
    expect(wire(free).parentId).toBe(screen)
    expect(node(free)).toMatchObject({ x: 800, y: 600 })
    expect(order()).toEqual([screen, card, button, free])
  })

  it('takes a part out of its container when it is moved out of it', () => {
    const { screen, button } = page()
    moveNodes('w', [{ ...node(button), x: 700, y: 500 }])
    expect(wire(button).parentId).toBe(screen)
    moveNodes('w', [{ ...node(button), x: 1400, y: 500 }])
    expect(wire(button).parentId).toBeNull()
  })

  it('keeps every part inside a part that is moved into another container, in order', () => {
    const { card, button } = page()
    const other = addPart('w', 'container', { x: 600, y: 300 })
    moveNodes('w', [{ ...node(card), x: 620, y: 320 }])
    expect(wire(card).parentId).toBe(other)
    expect(wire(button).parentId).toBe(card)
    expect(node(button)).toMatchObject({ x: 640, y: 340 })
    expect(order().indexOf(other)).toBeLessThan(order().indexOf(card))
    expect(order().indexOf(card)).toBeLessThan(order().indexOf(button))
    expect(checkModel(model())).toEqual([])
  })
})


/* =========================
   Removing and copying
   ========================= */

describe('removing a part', () => {
  it('removes the parts inside it, and undo brings them back in order, inside each other', () => {
    const { screen, card, button } = page()
    removeElementsFromDiagram('w', [card])
    expect(order()).toEqual([screen])
    expect(Object.keys(model().elements)).toEqual([screen])
    undo()
    expect(order()).toEqual([screen, card, button])
    expect(wire(button).parentId).toBe(card)
    expect(wire(card).parentId).toBe(screen)
    expect(checkModel(model())).toEqual([])
  })

  it('goes with its diagram, and comes back with it', () => {
    page()
    deleteDiagram('w')
    expect(Object.keys(model().elements)).toHaveLength(0)
    undo()
    expect(Object.keys(model().elements)).toHaveLength(3)
    expect(checkModel(model())).toEqual([])
  })

  it('leaves the parts of a part that is deleted by itself with no parent', () => {
    const { card, button } = page()
    const next = reduce(model(), { t: 'elementDelete', id: card })
    expect(next.elements[button]).toMatchObject({ parentId: null })
  })
})

describe('copying parts', () => {
  it('copies a part with the parts inside it, inside the copy', () => {
    const { card, button } = page()
    const copies = pasteElements('w', [card, button], 'w', 40)
    expect(copies).toHaveLength(2)
    const [c, b] = copies
    expect(wire(c).parentId).toBeNull()
    expect(wire(b).parentId).toBe(c)
    expect(wire(card).parentId).not.toBeNull()
    expect(checkModel(model())).toEqual([])
  })
})


/* =========================
   Drawing order
   ========================= */

describe('ordering parts', () => {
  it('draws a part above the parts that share its parent, with what is inside it, and one undo puts it back', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const a = addPart('w', 'card', { x: 100, y: 100 })
    const inA = addPart('w', 'button', { x: 120, y: 120 })
    const b = addPart('w', 'card', { x: 500, y: 100 })
    expect(order()).toEqual([screen, a, inA, b])
    orderPart('w', a, 'front')
    expect(order()).toEqual([screen, b, a, inA])
    orderPart('w', a, 'back')
    expect(order()).toEqual([screen, a, inA, b])
    orderPart('w', b, 'back')
    expect(order()).toEqual([screen, b, a, inA])
    undo()
    expect(order()).toEqual([screen, a, inA, b])
  })

  it('never draws a part under the part it is inside', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const a = addPart('w', 'card', { x: 100, y: 100 })
    orderPart('w', a, 'back')
    expect(order()).toEqual([screen, a])
    const top = addPart('w', 'screen', { x: 2000, y: 0 })
    orderPart('w', top, 'back')
    expect(order()).toEqual([top, screen, a])
    expect(checkModel(model())).toEqual([])
  })
})


/* =========================
   Screens and events
   ========================= */

describe('a screen', () => {
  it('takes the size of its device in one step, and one undo gives the size back', () => {
    const s = addPart('w', 'screen', { x: 0, y: 0 })
    setDevice('w', s, 'mobile')
    expect(wire(s).properties.device).toBe('mobile')
    expect(node(s)).toMatchObject({ width: 390, height: 840 })
    undo()
    expect(wire(s).properties.device).toBe('desktop')
    expect(node(s)).toMatchObject({ width: 1280, height: 800 })
  })

  it('is for a custom device once it is resized by hand, and for a device again when it has that size', () => {
    const s = addPart('w', 'screen', { x: 0, y: 0 })
    resizeNode('w', s, { x: 0, y: 0, width: 900, height: 600 })
    expect(wire(s).properties.device).toBe('custom')
    resizeNode('w', s, { x: 0, y: 0, width: 390, height: 840 })
    expect(wire(s).properties.device).toBe('mobile')
    resizeNode('w', s, { x: 0, y: 0, width: 900, height: 600 })
    undo()
    expect(wire(s).properties.device).toBe('mobile')
    expect(node(s)).toMatchObject({ width: 390, height: 840 })
  })

  it('keeps a size that is typed as it is, snaps a size that is dragged to the grid, and keeps a typed size when it is moved or undone', () => {
    const s = addPart('w', 'screen', { x: 0, y: 0 })
    resizeNode('w', s, { x: 0, y: 0, width: 911, height: 603 }, true)
    expect(node(s)).toMatchObject({ width: 911, height: 603 })
    moveNodes('w', [{ ...node(s), x: 100 }])
    expect(node(s)).toMatchObject({ x: 100, width: 911, height: 603 })
    resizeNode('w', s, { x: 100, y: 0, width: 937, height: 640 })
    expect(node(s)).toMatchObject({ width: 940, height: 640 })
    undo()
    expect(node(s)).toMatchObject({ width: 911, height: 603 })
  })

  it('keeps its size when it is set to custom', () => {
    const s = addPart('w', 'screen', { x: 0, y: 0 })
    setDevice('w', s, 'custom')
    expect(wire(s).properties.device).toBe('custom')
    expect(node(s)).toMatchObject({ width: 1280, height: 800 })
  })
})

describe('events', () => {
  it('point at a screen, also one on another wireframe, and stay when the target is deleted', () => {
    const home = addPart('w', 'screen', { x: 0, y: 0 })
    const button = addPart('w', 'button', { x: 2000, y: 100 })
    setPart(button, { events: [{ on: 'click', do: 'navigate', target: home }] })
    expect(wire(button).properties.events).toEqual([{ on: 'click', do: 'navigate', target: home }])
    removeElementsFromDiagram('w', [home])
    expect(model().elements[home]).toBeUndefined()
    expect(wire(button).properties.events?.[0].target).toBe(home)
    expect(checkModel(model())).toEqual([])
  })
})


/* =========================
   Patterns and applying a layout
   ========================= */

const overlaps = (a: { x: number; y: number; width?: number; height?: number }, b: typeof a) =>
  a.x < b.x + (b.width ?? 0) && b.x < a.x + (a.width ?? 0) && a.y < b.y + (b.height ?? 0) && b.y < a.y + (a.height ?? 0)

describe('a pattern', () => {
  it('adds ordinary parts inside each other, one under the other, in one undo step', () => {
    const ids = addPattern('w', 'login', { x: 200, y: 100 })
    expect(ids).toHaveLength(6)
    const [form, ...rest] = ids
    expect(wire(form).properties.kind).toBe('card')
    expect(rest.every((id) => wire(id).parentId === form)).toBe(true)
    const f = node(form)
    for (const id of rest) {
      const n = node(id)
      expect(n.x).toBeGreaterThanOrEqual(f.x)
      expect(n.y).toBeGreaterThanOrEqual(f.y)
      expect(n.x + (n.width ?? 0)).toBeLessThanOrEqual(f.x + (f.width ?? 0))
      expect(n.y + (n.height ?? 0)).toBeLessThanOrEqual(f.y + (f.height ?? 0))
    }
    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) expect(overlaps(node(rest[i]), node(rest[j]))).toBe(false)
    expect(checkModel(model())).toEqual([])
    undo()
    expect(order()).toEqual([])
  })

  it('goes inside the container it is dropped on, and is refused on a diagram that is not a wireframe', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const ids = addPattern('w', 'contact', { x: 100, y: 100 })
    expect(wire(ids[0]).parentId).toBe(screen)
    expect(addPattern('c', 'contact')).toEqual([])
  })
})

describe('applying a layout', () => {
  it('puts the parts of a part one under the other without overlap, keeping their sizes, and Undo puts them back', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const a = addPart('w', 'button', { x: 300, y: 300 })
    const b = addPart('w', 'input', { x: 310, y: 310 })
    const before = [a, b].map((id) => ({ ...node(id) }))
    arrangeParts('w', screen)
    expect(overlaps(node(a), node(b))).toBe(false)
    expect(node(b).y).toBeGreaterThanOrEqual(node(a).y + (node(a).height ?? 0))
    expect([node(a).width, node(a).height, node(b).width, node(b).height]).toEqual([before[0].width, before[0].height, before[1].width, before[1].height])
    undo()
    expect([a, b].map((id) => ({ ...node(id) }))).toEqual(before)
  })

  it('makes the part bigger when its parts need room, never smaller, and does nothing for a part with nothing in it', () => {
    const card = addPart('w', 'card', { x: 0, y: 0 })
    for (let i = 0; i < 4; i++) addPart('w', 'input', { x: 20, y: 20 + i * 5 })
    const small = node(card).height!
    arrangeParts('w', card)
    expect(node(card).height!).toBeGreaterThan(small)
    const was = node(card).height!
    arrangeParts('w', card)
    expect(node(card).height).toBe(was)
    const lone = addPart('w', 'button', { x: 900, y: 900 })
    const writes = write.mock.calls.length
    arrangeParts('w', lone)
    expect(write.mock.calls.length).toBe(writes)
  })
})

describe('arranging the parts of a part that cannot grow', () => {
  const sizeOf = (id: string) => [node(id).width, node(id).height]

  it('keeps the size of a screen that is smaller than its parts need', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    for (let i = 0; i < 3; i++) addPart('w', 'card', { x: 40, y: 40 + i * 160 })
    resizeNode('w', screen, { x: 0, y: 0, width: 800, height: 200 }, true)
    arrangeParts('w', screen)
    expect(sizeOf(screen)).toEqual([800, 200])
    expect(wire(screen).properties.device).toBe('custom')
    undo()
    expect(sizeOf(screen)).toEqual([800, 200])
  })

  it('keeps the size of a part with a fixed size', () => {
    const box = addPart('w', 'container', { x: 0, y: 0 })
    for (let i = 0; i < 3; i++) addPart('w', 'input', { x: 10, y: 10 + i * 5 })
    setPart(box, { fixed: true })
    resizeNode('w', box, { x: 0, y: 0, width: 300, height: 60 }, true)
    arrangeParts('w', box)
    expect(sizeOf(box)).toEqual([300, 60])
  })
})

describe('arranging the parts of a part that is inside others', () => {
  const sizeOf = (id: string) => [node(id).width, node(id).height]
  // An outer card in a screen, an inner card in it, and four inputs in the inner card.
  function nested(outerFixed = false) {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const outer = addPart('w', 'card', { x: 20, y: 20 })
    const inner = addPart('w', 'card', { x: 30, y: 30 })
    for (let i = 0; i < 4; i++) addPart('w', 'input', { x: 45, y: 45 + i * 5 })
    if (outerFixed) setPart(outer, { fixed: true })
    return { screen, outer, inner }
  }

  it('grows the parts that hold it, and stops at the screen', () => {
    const { screen, outer, inner } = nested()
    const before = { screen: sizeOf(screen), outer: sizeOf(outer), inner: sizeOf(inner) }
    arrangeParts('w', inner)
    expect(node(inner).height!).toBeGreaterThan(before.inner[1]!)
    expect(node(outer).height!).toBeGreaterThanOrEqual(node(inner).y + node(inner).height! - node(outer).y)
    expect(sizeOf(screen)).toEqual(before.screen)
    undo()
    expect({ screen: sizeOf(screen), outer: sizeOf(outer), inner: sizeOf(inner) }).toEqual(before)
    redo()
    expect(node(inner).height!).toBeGreaterThan(before.inner[1]!)
  })

  it('stops growing at a part with a fixed size', () => {
    const { outer, inner } = nested(true)
    const before = sizeOf(outer)
    arrangeParts('w', inner)
    expect(node(inner).height!).toBeGreaterThan(140)
    expect(sizeOf(outer)).toEqual(before)
  })

  it('grows a part that holds the arranged part when the arranged part is a container inside it', () => {
    const { outer } = nested()
    const before = sizeOf(outer)
    arrangeParts('w', outer)
    expect(node(outer).height!).toBeGreaterThanOrEqual(before[1]!)
    const again = sizeOf(outer)
    arrangeParts('w', outer)
    expect(sizeOf(outer)).toEqual(again)
  })
})


/* =========================
   A part that holds others grows
   ========================= */

describe('a part that holds others', () => {
  it('grows to hold a part that is added near its edge, with its padding, and Undo gives the size back', () => {
    const { card } = page()
    const was = { ...node(card) }
    const button = addPart('w', 'button', { x: was.x + was.width! - 20, y: was.y + was.height! - 10 }, card)
    const kid = node(button)
    expect(node(card).width).toBeGreaterThanOrEqual(kid.x + kid.width! + 20 - was.x)
    expect(node(card).height).toBeGreaterThanOrEqual(kid.y + kid.height! + 20 - was.y)
    expect([node(card).x, node(card).y]).toEqual([was.x, was.y])
    undo()
    expect(node(card)).toMatchObject({ width: was.width, height: was.height })
  })

  it('grows when a part is moved into it, and when a part in it is made bigger', () => {
    const { card, button } = page()
    const was = node(card).height!
    moveNodes('w', [{ ...node(button), y: node(card).y + was - 30 }])
    expect(node(card).height!).toBeGreaterThan(was)
    const next = node(card).height!
    resizeNode('w', button, { x: node(button).x, y: node(button).y, width: node(button).width!, height: node(button).height! + 100 })
    expect(node(card).height!).toBeGreaterThan(next)
  })

  it('keeps its size when it is fixed, and a screen keeps the size of its device', () => {
    const { screen, card } = page()
    setPart(card, { fixed: true })
    const kid = addPart('w', 'button', { x: node(card).x + node(card).width! - 20, y: node(card).y + node(card).height! - 10 }, card)
    expect(node(card)).toMatchObject({ width: 240, height: 140 })
    expect(node(kid).x + node(kid).width!).toBeGreaterThan(node(card).x + node(card).width!)
    setPart(card, { fixed: undefined })
    addPart('w', 'button', { x: 1300, y: 900 }, screen)
    expect(node(screen)).toMatchObject({ width: 1280, height: 800 })
  })

  it('makes the parts it is inside grow too, when they have to', () => {
    const screen = addPart('w', 'screen', { x: 0, y: 0 })
    const outer = addPart('w', 'container', { x: 40, y: 40 })
    const inner = addPart('w', 'card', { x: 60, y: 60 })
    expect(wire(inner).parentId).toBe(outer)
    expect(wire(outer).parentId).toBe(screen)
    const bottom = (id: string) => node(id).y + node(id).height!
    expect(bottom(outer)).toBeGreaterThanOrEqual(bottom(inner) + 20)
    addPart('w', 'button', { x: node(inner).x + 20, y: bottom(inner) - 10 }, inner)
    expect(bottom(outer)).toBeGreaterThanOrEqual(bottom(inner) + 20)
    undo()
    expect(bottom(outer)).toBeGreaterThanOrEqual(bottom(inner) + 20)
  })
})

describe('aligning and sizing parts', () => {
  const sizeOf = (id: string) => [node(id).width, node(id).height]

  it('keeps the part a part is in when it is moved with keepParents', () => {
    const { screen, card, button } = page()
    const other = addPart('w', 'container', { x: 400, y: 100 })
    moveNodes('w', [{ ...node(button), x: 420, y: 120 }], {}, undefined, true)
    expect(wire(button).parentId).toBe(card)
    expect(wire(other).parentId).toBe(screen)
    moveNodes('w', [{ ...node(button), x: 430, y: 130 }])
    expect(wire(button).parentId).toBe(other)
  })

  it('makes the part a part is in grow when a part is made as wide as a wider one', () => {
    const { screen, card, button } = page()
    const wide = addPart('w', 'input', { x: 500, y: 500 })
    resizeNode('w', wide, { x: 500, y: 500, width: 400, height: 40 }, true)
    sizeNodes('w', [{ elementId: button, width: 400 }])
    expect(node(button).width).toBe(400)
    expect(node(card).width!).toBeGreaterThanOrEqual(node(button).x + 400 + 20 - node(card).x)
    expect(sizeOf(screen)).toEqual([1280, 800])
    undo()
    expect(node(button).width).toBe(120)
    expect(sizeOf(card)).toEqual([240, 140])
    redo()
    expect(node(button).width).toBe(400)
  })

  it('does not make a part with a fixed size grow', () => {
    const { card, button } = page()
    setPart(card, { fixed: true })
    sizeNodes('w', [{ elementId: button, width: 600 }])
    expect(sizeOf(card)).toEqual([240, 140])
  })

  it('leaves a size alone when the layout of the part it is in sets it', () => {
    const { card, button } = page()
    setPart(card, { layout: { direction: 'column', align: 'stretch' } })
    sizeNodes('w', [{ elementId: button, width: 500, height: 80 }])
    expect(node(button).width).toBe(120)
    expect(node(button).height).toBe(80)
  })

  it('gives a part the size it starts with when it is reset, and the part it is in grows to hold it', () => {
    const { card, button } = page()
    resizeNode('w', button, { x: 120, y: 120, width: 50, height: 20 }, true)
    resizeNode('w', card, { x: 100, y: 100, width: 100, height: 60 }, true)
    sizeNodes('w', [{ elementId: button, width: null, height: null }])
    expect(sizeOf(button)).toEqual([120, 40])
    expect(node(card).width!).toBeGreaterThanOrEqual(node(button).x + 120 + 20 - node(card).x)
    expect(node(card).height!).toBeGreaterThanOrEqual(node(button).y + 40 + 20 - node(card).y)
  })

  it('makes a part that is reset big enough for what is in it', () => {
    const box = addPart('w', 'container', { x: 0, y: 0 })
    for (let i = 0; i < 4; i++) addPart('w', 'input', { x: 20, y: 20 + i * 60 })
    resizeNode('w', box, { x: 0, y: 0, width: 300, height: 100 }, true)
    sizeNodes('w', [{ elementId: box, width: null, height: null }])
    expect(node(box).height!).toBeGreaterThanOrEqual(20 + 3 * 60 + node(box).y + 20)
    undo()
    expect(sizeOf(box)).toEqual([300, 100])
  })

  it('resizes a screen or a fixed part by hand and keeps its device in step', () => {
    const { screen, card } = page()
    setPart(card, { fixed: true })
    sizeNodes('w', [{ elementId: screen, width: 390, height: 840 }, { elementId: card, width: 500 }])
    expect(wire(screen).properties.device).toBe('mobile')
    expect(node(card).width).toBe(500)
    sizeNodes('w', [{ elementId: screen, width: 500, height: 500 }])
    expect(wire(screen).properties.device).toBe('custom')
    sizeNodes('w', [{ elementId: screen, width: null, height: null }])
    expect(wire(screen).properties.device).toBe('desktop')
    expect(sizeOf(screen)).toEqual([1280, 800])
    undo()
    expect(wire(screen).properties.device).toBe('custom')
    undo()
    expect(wire(screen).properties.device).toBe('mobile')
  })
})
