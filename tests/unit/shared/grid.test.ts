import { describe, expect, it } from 'vitest'
import { STEP, followed, nudge, onGrid, place, stepped, up } from '../../../shared/grid'


/* =========================
   Snapping
   ========================= */

describe('snapping', () => {
  it('puts a place or a size on the grid', () => {
    expect(onGrid(13)).toBe(10)
    expect(onGrid(15)).toBe(20)
  })

  it('counts a distance in whole steps', () => {
    expect(stepped(33)).toBe(30)
    expect(stepped(-27)).toBe(-30)
    expect(stepped(4)).toBe(0)
  })

  it('moves things to the grid with snapping on, and by whole steps from where they were with it off', () => {
    expect(nudge(13, 33, true)).toBe(50)
    expect(nudge(13, 33, false)).toBe(43)
    expect(nudge(13, 4, false)).toBe(13)
  })

  it('puts a place under the pointer on the grid with snapping on, and in whole pixels with it off', () => {
    expect(place(47.6, true)).toBe(50)
    expect(place(47.6, false)).toBe(48)
  })

  it('follows a dragged box from where it started in whole steps, wherever the grid is', () => {
    expect(followed({ x: 13, y: 7 }, { x: 46, y: 34 })).toEqual({ x: 43, y: 37 })
  })

  it('has one step for every diagram', () => {
    expect(STEP).toBe(10)
  })

  it('rounds a size up to the next step and keeps one that is already on it', () => {
    expect(up(61)).toBe(70)
    expect(up(60)).toBe(60)
  })
})
