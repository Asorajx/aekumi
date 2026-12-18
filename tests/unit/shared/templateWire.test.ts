import { describe, expect, it } from 'vitest'
import { planWireframes, propsOf } from '../../../shared/templateWire'
import type { TemplatePart } from '../../../shared/templateWire'


/* =========================
   Fixtures
   ========================= */

// A screen with a container in it, which has one button. The container is 360 by 120 and the screen is 400 by 500.
const wire = (id: string, kind: string, parentId: string | null, extra = {}) => ({ id, type: 'wire', name: '', description: '', parentId, properties: { kind, text: '', ...extra } }) as never
const nodes = [
  { elementId: 's', x: 0, y: 0, width: 400, height: 500 },
  { elementId: 'c', x: 20, y: 60, width: 360, height: 120 },
  { elementId: 'b1', x: 40, y: 100, width: 120, height: 40 },
]
const state = (container = {}) => ({ elements: [wire('s', 'screen', null), wire('c', 'container', 's', container), wire('b1', 'button', 'c')], diagrams: [{ id: 'd', type: 'wireframe', name: 'W', nodes }] as never })

const part = (kind: TemplatePart['kind'], extra: Partial<TemplatePart> = {}): TemplatePart => ({ kind, ...extra })
const template = (container: Partial<TemplatePart> = {}, more = 3): { id: string; type: string; parts: TemplatePart[] }[] => [
  {
    id: 'd',
    type: 'wireframe',
    parts: [part('screen', { id: 's', parts: [part('container', { id: 'c', ...container, parts: [part('button', { id: 'b1' }), ...Array.from({ length: more }, () => part('button'))] })] })],
  },
]
const rectOf = (plan: ReturnType<typeof planWireframes>, id: string) => plan.find((p) => p.id === id)!.rect


/* =========================
   A part that holds others grows
   ========================= */

describe('planWireframes, a part that gets new parts', () => {
  it('grows to hold them, with its padding below the last', () => {
    const plan = planWireframes(template(), state())
    const container = rectOf(plan, 'c')
    const last = plan.filter((p) => !p.id).map((p) => p.rect.y + p.rect.height)
    expect(container.height).toBeGreaterThan(120)
    expect(container.y + container.height).toBeGreaterThanOrEqual(Math.max(...last) + 20)
    expect(container.width).toBe(360)
  })

  it('keeps its size when it is fixed, in the project or in the template', () => {
    expect(rectOf(planWireframes(template(), state({ fixed: true })), 'c').height).toBe(120)
    expect(rectOf(planWireframes(template({ fixed: true }), state()), 'c').height).toBe(120)
  })

  it('keeps a height the template gives', () => {
    expect(rectOf(planWireframes(template({ height: 120 }), state()), 'c').height).toBe(120)
  })

  it('does not change a part when nothing new is put in it', () => {
    const plan = planWireframes(template({}, 0), state())
    expect(rectOf(plan, 'c')).toEqual({ x: 20, y: 60, width: 360, height: 120 })
    expect(rectOf(plan, 's')).toEqual({ x: 0, y: 0, width: 400, height: 500 })
  })

  it('never grows a screen, so what is put in it may stick out', () => {
    const many = Array.from({ length: 30 }, () => part('button'))
    const plan = planWireframes([{ id: 'd', type: 'wireframe', parts: [part('screen', { id: 's', parts: [part('container', { id: 'c', parts: [part('button', { id: 'b1' }), ...many] })] })] }], state())
    expect(rectOf(plan, 's')).toEqual({ x: 0, y: 0, width: 400, height: 500 })
    expect(rectOf(plan, 'c').height).toBeGreaterThan(500)
  })

  it('does not grow the part it is in when that still has room', () => {
    expect(rectOf(planWireframes(template(), state()), 's')).toEqual({ x: 0, y: 0, width: 400, height: 500 })
  })
})


/* =========================
   Clearing a layout
   ========================= */

describe('propsOf, a layout', () => {
  const layout = { direction: 'row' as const, gap: 8 }

  it('is set by the template, kept when the template says nothing, and taken away by null', () => {
    const old = { kind: 'container', text: '', layout } as never
    expect(propsOf(part('container', { layout: { direction: 'column' } }), old)).toMatchObject({ layout: { direction: 'column' } })
    expect(propsOf(part('container'), old)).toMatchObject({ layout })
    expect(propsOf(part('container', { layout: null }), old)).not.toHaveProperty('layout')
  })

  it('lays the parts of a part out in the usual way once its layout is taken away', () => {
    const row = planWireframes(template({ layout: { direction: 'row' } }), state({ layout }))
    const cleared = planWireframes(template({ layout: null }), state({ layout }))
    const buttons = (plan: typeof row) => plan.filter((p) => !p.id).map((p) => p.rect.x)
    expect(new Set(buttons(row)).size).toBeGreaterThan(1)
    expect(new Set(buttons(cleared)).size).toBe(1)
  })
})
