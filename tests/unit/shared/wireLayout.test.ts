import { describe, expect, it } from 'vitest'
import { controlledSizes, layoutParts, LAYOUT_GAP, LAYOUT_PADDING, SCREEN_GAP } from '../../../shared/wireLayout'
import type { LayoutIn, LayoutOut } from '../../../shared/wireLayout'


/* =========================
   Laying out parts
   ========================= */

const part = (kind: LayoutIn['kind'], extra: Partial<LayoutIn> = {}, parts: LayoutIn[] = []): LayoutIn => ({ kind, parts, ...extra })

const overlap = (a: LayoutOut, b: LayoutOut) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const everyPlace = (o: LayoutOut): LayoutOut[] => [o, ...o.parts.flatMap(everyPlace)]

describe('layoutParts', () => {
  it('puts screens side by side with a gap, from the start', () => {
    const [a, b] = layoutParts([part('screen', { device: 'desktop' }), part('screen', { device: 'mobile' })], { x: 0, y: 0 })
    expect([a.x, a.y, a.width, a.height]).toEqual([0, 0, 1280, 800])
    expect([b.x, b.width, b.height]).toEqual([1280 + SCREEN_GAP, 390, 840])
  })

  it('stacks the parts of a column one under the other, inside the padding, without overlap', () => {
    const [screen] = layoutParts([part('screen', {}, [part('heading', { text: 'Hi' }), part('input'), part('input'), part('button', { text: 'Go' })])], { x: 0, y: 0 })
    const [h, i1, i2, b] = screen.parts
    expect(h.x).toBe(LAYOUT_PADDING)
    expect(i1.y).toBe(h.y + h.height + LAYOUT_GAP)
    expect(i2.y).toBe(i1.y + i1.height + LAYOUT_GAP)
    expect(b.y).toBe(i2.y + i2.height + LAYOUT_GAP)
    for (const [i, a] of screen.parts.entries()) for (const c of screen.parts.slice(i + 1)) expect(overlap(a, c)).toBe(false)
  })

  it('puts the parts of a row side by side, level in the middle', () => {
    const [nav] = layoutParts([part('navbar', { width: 600, height: 60 }, [part('link', { text: 'Home' }), part('link', { text: 'Pricing' })])], { x: 0, y: 0 })
    const [a, b] = nav.parts
    expect(b.x).toBe(a.x + a.width + LAYOUT_GAP)
    expect(a.y).toBe(b.y)
    expect(a.y).toBeGreaterThanOrEqual(0)
    expect(a.y + a.height).toBeLessThanOrEqual(nav.height)
  })

  it('grows a part to hold what is in it, and keeps a size that is given', () => {
    const [grown] = layoutParts([part('card', { text: 'T' }, [part('input'), part('input'), part('input')])], { x: 0, y: 0 })
    const last = grown.parts[2]
    expect(grown.height).toBeGreaterThanOrEqual(last.y + last.height + LAYOUT_PADDING)
    const [kept] = layoutParts([part('card', { height: 100 }, [part('input'), part('input'), part('input')])], { x: 0, y: 0 })
    expect(kept.height).toBe(100)
  })

  it('stretches parts to the width inside when asked', () => {
    const [card] = layoutParts([part('card', { width: 300, layout: { direction: 'column', align: 'stretch' } }, [part('input')])], { x: 0, y: 0 })
    expect(card.parts[0].width).toBe(300 - 2 * LAYOUT_PADDING)
  })

  it('keeps a place that is given, and puts the others after the ones that have one', () => {
    const [card] = layoutParts([part('card', { width: 400, height: 400 }, [part('button', { x: 40, y: 200 }), part('input'), part('input', { x: 100, y: 60 })])], { x: 0, y: 0 })
    const [fixed, flowed, other] = card.parts
    expect([fixed.x, fixed.y]).toEqual([40, 200])
    expect([other.x, other.y]).toEqual([100, 60])
    expect(flowed.y).toBeGreaterThanOrEqual(fixed.y + fixed.height + LAYOUT_GAP)
    expect(overlap(flowed, fixed) || overlap(flowed, other)).toBe(false)
  })

  it('puts parts without a place after a screen that has one, and never over it', () => {
    const out = layoutParts([part('screen', { x: 0, y: 0 }), part('screen')], { x: 0, y: 0 })
    expect(out[1].x).toBe(1280 + SCREEN_GAP)
  })

  it('puts everything on the grid', () => {
    const out = layoutParts([part('screen', {}, [part('button', { text: 'A rather long label for a button' }), part('text', { text: 'x'.repeat(33) })])], { x: 0, y: 0 })
    for (const o of everyPlace(out[0])) expect([o.x % 10, o.y % 10, o.width % 10, o.height % 10]).toEqual([0, 0, 0, 0])
  })
})

describe('modals and lists', () => {
  it('lays a modal over the middle of its screen without making the screen bigger or moving the other parts', () => {
    const without = layoutParts([part('screen', {}, [part('heading', { text: 'Title' })])], { x: 0, y: 0 })[0]
    const [withModal] = layoutParts([part('screen', {}, [part('heading', { text: 'Title' }), part('modal', { text: 'Sure?' }, [part('button', { text: 'Yes' })])])], { x: 0, y: 0 })
    expect([withModal.width, withModal.height]).toEqual([without.width, without.height])
    expect(withModal.parts[0]).toEqual(without.parts[0])
    const modal = withModal.parts[1]
    expect(modal.x).toBe(Math.floor((withModal.width - modal.width) / 2 / 10) * 10)
    expect(modal.y).toBe(Math.floor((withModal.height - modal.height) / 2 / 10) * 10)
  })

  it('keeps the place of a modal that is given', () => {
    const [screen] = layoutParts([part('screen', {}, [part('modal', { x: 40, y: 60 })])], { x: 0, y: 0 })
    expect([screen.parts[0].x, screen.parts[0].y]).toEqual([40, 60])
  })

  it('makes a list or a menu as high as its entries need, and no lower than a new one', () => {
    const high = (kind: 'list' | 'menu', n: number) => layoutParts([part(kind, { items: Array.from({ length: n }, (_, i) => `Item ${i}`) })], { x: 0, y: 0 })[0].height
    expect(high('menu', 6)).toBeGreaterThan(high('menu', 3))
    expect(high('list', 1)).toBe(100)
    expect(high('menu', 6)).toBeGreaterThanOrEqual(6 * 26)
  })
})


describe('a screen', () => {
  it('keeps the size of its device when its parts need more room, and grows only when its layout says to fit them', () => {
    const tall = Array.from({ length: 30 }, () => part('button', { text: 'Go' }))
    const [kept] = layoutParts([part('screen', { device: 'mobile' }, tall)], { x: 0, y: 0 })
    expect([kept.width, kept.height]).toEqual([390, 840])
    const [fitted] = layoutParts([part('screen', { device: 'mobile', layout: { direction: 'column', height: 'hug' } }, tall)], { x: 0, y: 0 })
    expect(fitted.height).toBeGreaterThan(840)
  })
})

describe('controlledSizes', () => {
  it('has nothing controlled for a part that is not in another', () => {
    expect(controlledSizes({}, undefined)).toEqual({})
  })

  it('has the width set by a column that stretches, and the height set by a row that stretches', () => {
    const column = { kind: 'container' as const, layout: { direction: 'column' as const, align: 'stretch' as const } }
    const row = { kind: 'container' as const, layout: { direction: 'row' as const, align: 'stretch' as const } }
    expect(controlledSizes({}, column)).toEqual({ width: 'stretch' })
    expect(controlledSizes({}, row)).toEqual({ height: 'stretch' })
  })

  it('has nothing controlled when the part it is in does not stretch, or has no layout', () => {
    expect(controlledSizes({}, { kind: 'container', layout: { direction: 'column', align: 'center' } })).toEqual({})
    expect(controlledSizes({}, { kind: 'container' })).toEqual({})
  })

  it('has the width of a part that asks to fill set, whichever way the part it is in goes', () => {
    const own = { layout: { direction: 'column' as const, width: 'fill' as const } }
    expect(controlledSizes(own, { kind: 'container' })).toEqual({ width: 'fill' })
    expect(controlledSizes(own, { kind: 'navbar' })).toEqual({ width: 'fill' })
  })

  it('treats a navbar or tabs as a row, which stretches the height', () => {
    expect(controlledSizes({}, { kind: 'navbar', layout: { direction: 'row', align: 'stretch' } })).toEqual({ height: 'stretch' })
  })
})
