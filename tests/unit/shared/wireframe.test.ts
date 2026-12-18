import { describe, expect, it } from 'vitest'
import { Element } from '../../../shared/schema'
import type { Diagram } from '../../../shared/schema'
import { canPlaceInDiagram, refusal } from '../../../shared/relationshipRules'
import { checkModel } from '../../../shared/modelIntegrity'
import { DEVICES, hasField, WIRE, WIRE_KINDS } from '../../../shared/wireKinds'
import { alignScope, descendants, parentFor } from '../../../shared/wireframe'
import { distribute } from '../../../shared/align'


/* =========================
   The kinds of part
   ========================= */

const part = (id: string, kind: string, parentId: string | null = null, extra: object = {}): unknown => ({ id, type: 'wire', name: '', description: '', parentId, properties: { kind, text: 'x', ...extra } })

describe('the kinds of part', () => {
  it('are all described, on the grid, with a size to start with', () => {
    for (const kind of WIRE_KINDS) {
      const { width, height } = WIRE[kind]
      expect(width % 10, kind).toBe(0)
      expect(height % 10, kind).toBe(0)
      expect(Element.parse(part('p', kind))).toBeTruthy()
    }
    for (const { width, height } of Object.values(DEVICES)) expect([width % 10, height % 10]).toEqual([0, 0])
  })

  it('refuse a kind that is not known, and a property of the wrong shape', () => {
    expect(() => Element.parse(part('p', 'carousel'))).toThrow()
    expect(() => Element.parse(part('p', 'list', null, { items: 'a' }))).toThrow()
    expect(() => Element.parse(part('p', 'screen', null, { device: 'watch' }))).toThrow()
  })

  it('say what each has', () => {
    expect(hasField('dropdown', 'items')).toBe(true)
    expect(hasField('button', 'items')).toBe(false)
    expect(WIRE.card.container).toBe(true)
    expect(WIRE.button.container).toBeUndefined()
  })

  it('go on a wireframe, with notes, which hold nothing else', () => {
    expect(canPlaceInDiagram('wireframe', 'wire')).toBe(true)
    expect(canPlaceInDiagram('wireframe', 'note')).toBe(true)
    expect(canPlaceInDiagram('wireframe', 'class')).toBe(false)
    expect(canPlaceInDiagram('class', 'wire')).toBe(false)
    expect(refusal('wire', 'wire')).toMatch(/cannot be linked/)
  })
})


/* =========================
   The tree of parts
   ========================= */

describe('descendants', () => {
  const parents = { s: null, a: 's', b: 'a', c: 'a', d: 's', z: null }

  it('lists every part under a part, at any depth', () => {
    expect(descendants(parents, 's').sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(descendants(parents, 'a').sort()).toEqual(['b', 'c'])
    expect(descendants(parents, 'b')).toEqual([])
  })
})

describe('parentFor', () => {
  const rect = (id: string, x: number, y: number, width: number, height: number) => ({ id, x, y, width, height })
  const screen = rect('s', 0, 0, 1000, 800)
  const card = rect('c', 100, 100, 300, 200)

  it('is the smallest container that holds the box', () => {
    expect(parentFor(rect('b', 120, 120, 0, 0), [screen, card], {})).toBe('c')
    expect(parentFor(rect('b', 600, 500, 0, 0), [screen, card], {})).toBe('s')
  })

  it('is nothing when no container holds it', () => {
    expect(parentFor(rect('b', 1200, 20, 0, 0), [screen, card], {})).toBeNull()
  })

  it('is never the box itself or a part of it', () => {
    expect(parentFor(rect('c', 120, 120, 0, 0), [screen, card], {})).toBe('s')
    expect(parentFor(rect('s', 120, 120, 0, 0), [screen, card], { c: 's' })).toBeNull()
  })
})


/* =========================
   A model that holds together
   ========================= */

describe('checkModel for a wireframe', () => {
  const wf = (...ids: string[]): Diagram => ({ id: 'w', type: 'wireframe', name: 'Home', nodes: ids.map((elementId) => ({ elementId, x: 0, y: 0 })) })
  const state = (elements: unknown[], diagrams: Diagram[]) => ({
    elements: Object.fromEntries(elements.map((e) => [(e as { id: string }).id, Element.parse(e)])),
    relationships: {},
    diagrams: Object.fromEntries(diagrams.map((d) => [d.id, d])),
    lines: {},
    tasks: {},
  })

  it('accepts parts inside parts on one diagram', () => {
    expect(checkModel(state([part('s', 'screen'), part('b', 'button', 's')], [wf('s', 'b')]))).toEqual([])
  })

  it('refuses a part inside a part that is not there, on another diagram, or inside itself', () => {
    expect(checkModel(state([part('b', 'button', 'gone')], [wf('b')])).length).toBeGreaterThan(0)
    const other: Diagram = { id: 'w2', type: 'wireframe', name: 'Other', nodes: [{ elementId: 's', x: 0, y: 0 }] }
    expect(checkModel(state([part('s', 'screen'), part('b', 'button', 's')], [wf('b'), other])).length).toBeGreaterThan(0)
    expect(checkModel(state([part('a', 'card', 'b'), part('b', 'card', 'a')], [wf('a', 'b')])).length).toBeGreaterThan(0)
  })

  it('refuses a part that is on two diagrams', () => {
    const second: Diagram = { id: 'w2', type: 'wireframe', name: 'Other', nodes: [{ elementId: 's', x: 0, y: 0 }] }
    expect(checkModel(state([part('s', 'screen')], [wf('s'), second])).length).toBeGreaterThan(0)
  })
})


/* =========================
   Aligning and distributing parts
   ========================= */

describe('the parts that Align and Distribute work on', () => {
  // A screen holding a container (with a button) and two cards.
  const parents = { screen: null, box: 'screen', button: 'box', one: 'screen', two: 'screen' }

  it('moves a part picked with the part it is in only through that part', () => {
    expect(alignScope(parents, ['box', 'button', 'one']).moved).toEqual(['box', 'one'])
  })

  it('does not treat the screen or the parts inside a picked part as obstacles', () => {
    const { obstacles } = alignScope(parents, ['box', 'one'])
    expect(obstacles('screen')).toBe(false)
    expect(obstacles('button')).toBe(false)
    expect(obstacles('two')).toBe(true)
  })

  it('spreads parts out inside their screen without sending them past what holds them', () => {
    const screen = { id: 'screen', x: 0, y: 0, width: 800, height: 500 }
    const boxes = [{ id: 'box', x: 40, y: 80, width: 300, height: 160 }, { id: 'one', x: 380, y: 290, width: 240, height: 140 }, { id: 'two', x: 440, y: 80, width: 240, height: 140 }]
    const { obstacles } = alignScope(parents, ['box', 'one', 'two'])
    const moves = distribute(boxes, 'horizontal', [screen].filter((b) => obstacles(b.id)))
    expect(Math.max(...moves.map((m) => m.x))).toBeLessThan(800)
    const withScreen = distribute(boxes, 'horizontal', [screen])
    expect(Math.max(...withScreen.map((m) => m.x))).toBeGreaterThanOrEqual(800)
  })
})
