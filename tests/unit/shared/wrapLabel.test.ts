import { describe, expect, it } from 'vitest'
import { labelSize, narrowestLabel, wrapLabel } from '../../../shared/layout'


/* =========================
   Long names on lines
   ========================= */

describe('wrapLabel', () => {
  it('keeps a short name on one line', () => {
    expect(wrapLabel('reads packs')).toBe('reads packs')
  })

  it('breaks a long name between words', () => {
    expect(wrapLabel('changes packs (planned)')).toBe('changes packs\n(planned)')
  })

  it('leaves a word that is longer than a line whole', () => {
    expect(wrapLabel('a supercalifragilisticword b')).toBe('a\nsupercalifragilisticword\nb')
  })

  it('gives the room a wrapped name takes', () => {
    expect(labelSize('changes packs (planned)')).toEqual({ width: 13 * 6 + 8, height: 30 })
  })

  it('can be made no narrower than its longest word', () => {
    expect(narrowestLabel('converts new files')).toBe(8 * 6 + 8)
    expect(narrowestLabel('to it')).toBe(40)
  })

  it('wraps to the width that was chosen for the name', () => {
    expect(wrapLabel('changes packs (planned)', 200)).toBe('changes packs (planned)')
    expect(wrapLabel('changes packs (planned)', 60)).toBe('changes\npacks\n(planned)')
    expect(labelSize('reads packs', 120)).toEqual({ width: 120, height: 16 })
  })
})
