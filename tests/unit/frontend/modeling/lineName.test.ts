import { describe, expect, it } from 'vitest'
import { nameToKeep } from '../../../../frontend/modeling/lineName'


/* =========================
   The name typed on a line
   ========================= */

describe('nameToKeep', () => {
  it('keeps what was typed, without the spaces round it', () => {
    expect(nameToKeep('  reads  ', '', '')).toBe('reads')
  })

  it('changes nothing when the text is what the line already shows', () => {
    expect(nameToKeep('reads', 'reads', '')).toBeNull()
    expect(nameToKeep('include', '', 'include')).toBeNull()
  })

  it('clears the name when the text is emptied, so the kind of line gives its own word again', () => {
    expect(nameToKeep('', 'reads', 'include')).toBe('')
    expect(nameToKeep('   ', 'reads', '')).toBe('')
  })

  it('changes nothing for an empty text on a line that has no name', () => {
    expect(nameToKeep('', '', '')).toBeNull()
  })
})
