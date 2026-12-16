import { describe, expect, it } from 'vitest'
import { drawnLine, lineOf } from '../../../../frontend/modeling/lineStyle'


/* =========================
   How a line looks
   ========================= */

const line = (type: Parameters<typeof lineOf>[0]['type'], own: object = {}) => ({ type, ...own })

describe('lineOf', () => {
  it('draws an association as a solid line with an arrowhead at the end, bending at right angles', () => {
    expect(lineOf(line('association'))).toEqual({ dashed: false, width: 1, start: 'none', end: 'arrow', elbow: true })
  })

  it('draws a line straight when it was made straight', () => {
    expect(lineOf(line('association', { elbow: false })).elbow).toBe(false)
  })

  it('draws aggregation with a hollow diamond and composition with a filled one, at the start', () => {
    expect(lineOf(line('aggregation')).start).toBe('diamond')
    expect(lineOf(line('composition')).start).toBe('filledDiamond')
    expect(lineOf(line('aggregation')).end).toBe('none')
  })

  it('draws include and extend as dashed lines with an open arrowhead', () => {
    expect(lineOf(line('include'))).toMatchObject({ dashed: true, start: 'none', end: 'open' })
    expect(lineOf(line('extend'))).toMatchObject({ dashed: true, start: 'none', end: 'open' })
  })

  it('draws generalisation with a hollow triangle, and realisation the same but dashed', () => {
    expect(lineOf(line('generalisation'))).toMatchObject({ dashed: false, end: 'triangle' })
    expect(lineOf(line('realisation'))).toMatchObject({ dashed: true, end: 'triangle' })
  })

  it('draws a dependency dashed with an open arrowhead', () => {
    expect(lineOf(line('dependency'))).toMatchObject({ dashed: true, end: 'open' })
  })

  it('uses what the user chose instead of the kind', () => {
    const chosen = lineOf(line('dependency', { dashed: false, width: 3, startEnd: 'diamond', endEnd: 'none', elbow: true }))
    expect(chosen).toEqual({ dashed: false, width: 3, start: 'diamond', end: 'none', elbow: true })
  })

  it('can be drawn thinner than the usual width, but never thinner than 0.5', () => {
    expect(lineOf(line('association', { width: 0.5 })).width).toBe(0.5)
    expect(lineOf(line('association', { width: 0.1 })).width).toBe(0.5)
  })
})


/* =========================
   How a diagram draws a line
   ========================= */

const relationship = { id: 'r', type: 'association', from: 'a', to: 'b' } as const

describe('drawnLine', () => {
  it('draws lines straight on a use case diagram until the line is changed', () => {
    expect(lineOf(drawnLine('usecase', relationship, undefined)).elbow).toBe(false)
  })

  it('keeps a line that was set to bend at right angles on a use case diagram', () => {
    expect(lineOf(drawnLine('usecase', relationship, { elbow: true })).elbow).toBe(true)
  })

  it('keeps a line that was set to straight on a use case diagram', () => {
    expect(lineOf(drawnLine('usecase', relationship, { elbow: false })).elbow).toBe(false)
  })

  it('still bends lines at right angles on other diagrams', () => {
    for (const type of ['class', 'architecture'] as const) expect(lineOf(drawnLine(type, relationship, undefined)).elbow).toBe(true)
  })
})
