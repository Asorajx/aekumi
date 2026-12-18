import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Element, Op, Snapshot } from '../../../../shared/schema'
import { parseTemplate, toTemplate } from '../../../../shared/template'
import { checkTemplate } from '../../../../shared/templateCheck'
import { checkModel } from '../../../../shared/modelIntegrity'
import { addPart, getModel, loadModel, setPart, sizeNodes, undo } from '../../../../frontend/core/model'
import { applyTemplate, sourceOf } from '../../../../frontend/core/templateImport'
import { reviewTemplate } from '../../../../shared/templateReview'


/* =========================
   Fixtures
   ========================= */

const cart: Element = { id: 'cl1', type: 'class', name: 'Cart', description: '', parentId: null, properties: { attributes: [], operations: [] } }
const snapshot: Snapshot = {
  file: 'x.aekumi',
  untitled: false,
  elements: [cart],
  relationships: [],
  diagrams: [{ id: 'cd', type: 'class', name: 'Model', nodes: [{ elementId: 'cl1', x: 0, y: 0 }] }],
  tasks: [],
}
const write = vi.fn<(ops: Op[]) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.stubGlobal('window', { aekumi: { write } })
  loadModel(structuredClone(snapshot))
})

const whole = () => JSON.parse(JSON.stringify(toTemplate(sourceOf(getModel()), { kind: 'project' })))
const read = (data: unknown) => {
  const r = parseTemplate(JSON.stringify(data))
  expect(r.problems, 'the template should be read').toEqual([])
  return r.template!
}
const apply = (data: unknown) => {
  const r = applyTemplate(read(data), new Set(reviewTemplate(read(data), sourceOf(getModel())).updates.map((u) => u.key)), true)
  expect(r.ok, JSON.stringify(r)).toBe(true)
}
const wires = () => Object.values(getModel().elements).filter((e) => e.type === 'wire') as Extract<Element, { type: 'wire' }>[]
const wireframe = () => Object.values(getModel().diagrams).find((d) => d.type === 'wireframe')!
const node = (id: string) => wireframe().nodes.find((n) => n.elementId === id)!

// A small shop: a home screen with a card, and a cart screen the button leads to.
const shop = (extra: object = {}) => ({
  format: 'aekumi-template',
  version: 2,
  elements: [],
  relationships: [],
  diagrams: [
    {
      type: 'wireframe', name: 'Shop',
      parts: [
        {
          kind: 'screen', text: 'Home', parts: [
            { kind: 'heading', text: 'Welcome' },
            { kind: 'card', text: 'Offer', parts: [{ kind: 'button', text: 'Buy', ref: 'cl1', events: [{ on: 'click', do: 'navigate', target: 'cart_screen' }] }] },
          ],
        },
        { key: 'cart_screen', kind: 'screen', text: 'Cart', device: 'mobile' },
      ],
      ...extra,
    },
  ],
})


/* =========================
   Importing
   ========================= */

describe('a template with a wireframe', () => {
  it('makes the parts inside each other, laid out without overlap, in one undo step', () => {
    apply(shop())
    expect(wires()).toHaveLength(5)
    const byText = (t: string) => wires().find((e) => e.properties.text === t)!
    expect(byText('Offer').parentId).toBe(byText('Home').id)
    expect(byText('Buy').parentId).toBe(byText('Offer').id)
    expect(node(byText('Home').id)).toMatchObject({ x: 0, y: 0, width: 1280 })
    expect(node(byText('Cart').id).x).toBe(1280 + 100)
    expect(node(byText('Cart').id)).toMatchObject({ width: 390, height: 840 })
    const h = node(byText('Welcome').id)
    const c = node(byText('Offer').id)
    expect(c.y).toBeGreaterThanOrEqual(h.y + (h.height ?? 0))
    const b = node(byText('Buy').id)
    expect(b.x).toBeGreaterThanOrEqual(c.x)
    expect(b.x + (b.width ?? 0)).toBeLessThanOrEqual(c.x + (c.width ?? 0))
    expect(checkModel(getModel())).toEqual([])
    undo()
    expect(wires()).toHaveLength(0)
    expect(Object.values(getModel().diagrams)).toHaveLength(1)
  })

  it('points a reference at the element that is there, and an event at the new part, without copying either', () => {
    apply(shop())
    const buy = wires().find((e) => e.properties.text === 'Buy')!
    const cartScreen = wires().find((e) => e.properties.text === 'Cart')!
    expect(buy.properties.ref).toBe('cl1')
    expect(buy.properties.events).toEqual([{ on: 'click', do: 'navigate', target: cartScreen.id }])
    expect(Object.values(getModel().elements).filter((e) => e.type === 'class')).toHaveLength(1)
  })

  it('keeps a place and a size that are given, and puts the others after them', () => {
    apply({
      ...shop(),
      diagrams: [{ type: 'wireframe', name: 'Pinned', parts: [{ kind: 'screen', text: 'S', x: 200, y: 300, width: 600, height: 500, parts: [{ kind: 'button', text: 'A', x: 40, y: 200 }, { kind: 'input', text: 'B' }] }] }],
    })
    const s = wires().find((e) => e.properties.text === 'S')!
    const a = wires().find((e) => e.properties.text === 'A')!
    const b = wires().find((e) => e.properties.text === 'B')!
    expect(node(s.id)).toMatchObject({ x: 200, y: 300, width: 600, height: 500 })
    expect(node(a.id)).toMatchObject({ x: 240, y: 500 })
    expect(node(b.id).y).toBeGreaterThanOrEqual(500 + 40 + 20)
  })
})


/* =========================
   Checking
   ========================= */

describe('checking the parts of a wireframe', () => {
  const problems = (data: unknown) => checkTemplate(read(data), sourceOf(getModel())).problems.map((p) => `${p.path}: ${p.message}`)
  const withParts = (parts: unknown[]) => ({ ...shop(), diagrams: [{ type: 'wireframe', name: 'W', parts }] })

  it('refuses a part inside one that holds nothing, a screen inside a part, and a property the kind does not have', () => {
    expect(problems(withParts([{ kind: 'button', parts: [{ kind: 'text' }] }])).join()).toMatch(/holds no other parts/)
    expect(problems(withParts([{ kind: 'card', parts: [{ kind: 'screen' }] }])).join()).toMatch(/screen cannot be inside/)
    expect(problems(withParts([{ kind: 'button', items: ['a'] }])).join()).toMatch(/button has no items/)
  })

  it('refuses a reference to an element that is not there, and an event with no target or the wrong one', () => {
    expect(problems(withParts([{ kind: 'button', ref: 'nothing' }])).join()).toMatch(/not the key of an element/)
    expect(problems(withParts([{ kind: 'button', events: [{ on: 'click', do: 'navigate' }] }])).join()).toMatch(/needs a target/)
    expect(problems(withParts([{ key: 'k', kind: 'card' }, { kind: 'button', events: [{ on: 'click', do: 'navigate', target: 'k' }] }])).join()).toMatch(/needs a screen/)
    expect(problems(withParts([{ kind: 'button', events: [{ on: 'click', do: 'navigate', target: 'gone' }] }])).join()).toMatch(/not the key of a part/)
  })

  it('refuses a key used twice, an id that is not on that wireframe, and a version 1 template with a wireframe', () => {
    expect(problems(withParts([{ key: 'a', kind: 'card' }, { key: 'a', kind: 'card' }])).join()).toMatch(/also on/)
    expect(problems(withParts([{ id: 'nope', kind: 'card' }])).join()).toMatch(/not a part on that wireframe/)
    expect(parseTemplate(JSON.stringify({ ...shop(), version: 1 })).problems[0].message).toMatch(/version 2/)
  })
})


/* =========================
   Round trips
   ========================= */

// A project with a wireframe built by hand, with a hierarchy, a reference and an event.
function built() {
  const home = addPart('wf', 'screen', { x: 0, y: 0 })
  const card = addPart('wf', 'card', { x: 100, y: 100 })
  const button = addPart('wf', 'button', { x: 120, y: 140 })
  const other = addPart('wf', 'screen', { x: 1500, y: 0 })
  setPart(button, { text: 'Buy', ref: 'cl1', disabled: true, events: [{ on: 'click', do: 'navigate', target: other }] })
  setPart(card, { text: 'Offer', layout: { direction: 'column', gap: 10 }, note: 'The offer' })
  return { home, card, button, other }
}

const snapshotWithWireframe: Snapshot = { ...snapshot, diagrams: [...snapshot.diagrams, { id: 'wf', type: 'wireframe', name: 'Shop', nodes: [] }] }

// What a wireframe is, without the ids: its parts in order, with their properties and places.
const describeWireframe = (state = getModel()) => {
  const d = Object.values(state.diagrams).find((x) => x.type === 'wireframe')!
  const label = (id: string) => (state.elements[id] as Extract<Element, { type: 'wire' }>)
  const name = (id: string | null | undefined) => (id ? `${label(id).properties.kind}:${label(id).properties.text}` : null)
  return d.nodes.map((n) => {
    const e = label(n.elementId)
    const { events, ref, ...rest } = e.properties
    return { ...rest, parent: name(e.parentId), x: n.x, y: n.y, width: n.width, height: n.height, ref, events: events?.map((v) => ({ ...v, target: name(v.target) })) }
  })
}

describe('export and import of a wireframe', () => {
  beforeEach(() => loadModel(structuredClone(snapshotWithWireframe)))

  it('writes the tree, places relative to the parent, a key only for a part an event points at, and version 2', () => {
    built()
    const t = whole()
    expect(t.version).toBe(2)
    const d = t.diagrams.find((x: { type: string }) => x.type === 'wireframe')
    expect(d.parts).toHaveLength(2)
    const [home, other] = d.parts
    expect(home.parts[0].parts[0]).toMatchObject({ kind: 'button', text: 'Buy', ref: 'cart', x: 20, y: 40 })
    expect(other.key).toBeTruthy()
    expect(home.parts[0].parts[0].events[0].target).toBe(other.key)
    expect(home.key).toBeUndefined()
  })

  it('writes only what the kind has, so a part with a stray stored field is still accepted back', () => {
    const { card } = built()
    setPart(card, { items: ['stray'], checked: true })
    const t = whole()
    expect(JSON.stringify(t)).not.toContain('stray')
    expect(checkTemplate(read(t), sourceOf(getModel())).problems).toEqual([])
  })

  it('is written as version 1, as before, when the project has no wireframe', () => {
    loadModel(structuredClone(snapshot))
    expect(whole().version).toBe(1)
  })

  it('imported into an empty project and exported again gives the same wireframe, apart from ids', () => {
    built()
    const first = whole()
    const was = describeWireframe()
    loadModel(structuredClone({ ...snapshot }))
    // The ids are left out, as they are for a template that is for a project that does not have the parts.
    apply(JSON.parse(JSON.stringify(first, (k, v) => (k === 'id' && typeof v === 'string' && v !== 'cl1' ? undefined : v))))
    expect(describeWireframe()).toEqual(was)
    const second = whole()
    const strip = (t: { diagrams: unknown[] }) => JSON.parse(JSON.stringify(t.diagrams, (k, v) => (k === 'id' ? undefined : v)))
    expect(strip(second).filter((d: { type: string }) => d.type === 'wireframe')).toEqual(strip(first).filter((d: { type: string }) => d.type === 'wireframe'))
  })

  it('imported back into the project it came from changes nothing', () => {
    built()
    const before = JSON.stringify(getModel().elements) + JSON.stringify(getModel().diagrams)
    const t = whole()
    const review = reviewTemplate(read(t), sourceOf(getModel()))
    expect(review.problems).toEqual([])
    expect(review.updates.map((u) => u.lines)).toEqual([])
    expect(review.additions.lines).toEqual([])
    apply(t)
    expect(JSON.stringify(getModel().elements) + JSON.stringify(getModel().diagrams)).toBe(before)
  })

  it('changes a part that is there when its text and place are edited, and moves what is not listed with it', () => {
    const { card, button } = built()
    const t = whole()
    const wf = t.diagrams.find((x: { type: string }) => x.type === 'wireframe')
    const c = wf.parts[0].parts[0]
    c.text = 'Special offer'
    c.x = 200
    delete c.parts // The button is not in the template.
    apply(t)
    expect((getModel().elements[card] as Extract<Element, { type: 'wire' }>).properties.text).toBe('Special offer')
    expect(node(card).x).toBe(200)
    expect(node(button).x).toBe(220)
    expect(wires()).toHaveLength(4)
    undo()
    expect(node(card).x).toBe(100)
    expect(node(button).x).toBe(120)
  })

  it('adds a part to a wireframe that is there, inside a part that is there, below what is in it', () => {
    const { card, button } = built()
    const t = whole()
    const c = t.diagrams.find((x: { type: string }) => x.type === 'wireframe').parts[0].parts[0]
    c.parts.push({ kind: 'input', text: 'Coupon' })
    apply(t)
    const coupon = wires().find((e) => e.properties.text === 'Coupon')!
    expect(coupon.parentId).toBe(card)
    expect(wires()).toHaveLength(5)
    const b = node(button)
    expect(node(coupon.id).y).toBeGreaterThanOrEqual(b.y + (b.height ?? 0))
    expect(checkModel(getModel())).toEqual([])
  })
})


/* =========================
   Notes and layouts
   ========================= */

describe('a wireframe with notes', () => {
  const notes = () => Object.values(getModel().elements).filter((e) => e.type === 'note') as Extract<Element, { type: 'note' }>[]

  it('adds a note to the right of the parts, and exports it again with its text', () => {
    apply(shop({ notes: [{ text: 'Check this screen with the team', style: 'note' }] }))
    expect(notes().map((n) => n.properties.text)).toEqual(['Check this screen with the team'])
    const there = wireframe().nodes.filter((n) => n.elementId === notes()[0].id)
    const right = Math.max(...wireframe().nodes.filter((n) => n.elementId !== notes()[0].id).map((n) => n.x + (n.width ?? 0)))
    expect(there[0].x).toBeGreaterThan(right)
    expect(checkModel(getModel())).toEqual([])
    expect(whole().diagrams.find((d: { type: string }) => d.type === 'wireframe').notes).toMatchObject([{ id: notes()[0].id, text: 'Check this screen with the team' }])
  })

  it('changes the text of a note that is there, and refuses one that is not on the wireframe', () => {
    apply(shop({ notes: [{ text: 'First' }] }))
    const t = whole()
    const w = t.diagrams.find((d: { type: string }) => d.type === 'wireframe')
    w.notes[0].text = 'Second'
    apply(t)
    expect(notes().map((n) => n.properties.text)).toEqual(['Second'])
    w.notes[0].id = 'zz'
    expect(checkTemplate(read(t), sourceOf(getModel())).problems.map((p) => p.path)).toEqual([`diagrams[${t.diagrams.indexOf(w)}].notes[0].id`])
  })
})

describe('a template that takes a layout away', () => {
  it('lets a part lay out its parts in the usual way again', () => {
    apply(shop())
    const card = wires().find((e) => e.properties.text === 'Offer')!
    setPart(card.id, { layout: { direction: 'row' } })
    const t = whole()
    const w = t.diagrams.find((d: { type: string }) => d.type === 'wireframe')
    const home = w.parts[0]
    home.parts.find((p: { id?: string }) => p.id === card.id).layout = null
    apply(t)
    expect((getModel().elements[card.id] as Extract<Element, { type: 'wire' }>).properties.layout).toBeUndefined()
  })
})

describe('a template of a screen that was sized', () => {
  it('writes the device the size is for, and the size', () => {
    apply(shop())
    const home = wires().find((w) => w.properties.kind === 'screen' && w.properties.text === 'Home')!
    sizeNodes(wireframe().id, [{ elementId: home.id, width: 390, height: 840 }])
    const written = () => whole().diagrams.find((x: { type: string }) => x.type === 'wireframe').parts.find((p: { id?: string }) => p.id === home.id)
    expect(written()).toMatchObject({ device: 'mobile' })
    sizeNodes(wireframe().id, [{ elementId: home.id, width: 500, height: 500 }])
    expect(written()).toMatchObject({ device: 'custom', width: 500, height: 500 })
  })
})
