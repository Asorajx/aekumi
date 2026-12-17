import { describe, expect, it } from 'vitest'
import { ROW, labelOf, layoutSequence, messageLines, messageWidth } from '../../../../frontend/modeling/sequence'


/* =========================
   Fixtures
   ========================= */

// Three lifelines, from left to right.
const lifelines = [
  { id: 'a', x: 100 },
  { id: 'b', x: 300 },
  { id: 'c', x: 500 },
]
const call = (id: string, from: string, to: string, y?: number) => ({ id, from, to, kind: 'call' as const, y })
const back = (id: string, from: string, to: string, y?: number) => ({ id, from, to, kind: 'return' as const, y })


/* =========================
   Layout
   ========================= */

describe('layoutSequence', () => {
  it('puts the messages one under the other in the order they are in, with the same space between them', () => {
    const { messages } = layoutSequence(lifelines, [call('1', 'a', 'b'), call('2', 'b', 'c'), back('3', 'c', 'b')])
    const ys = messages.map((m) => m.y)
    expect(ys[1] - ys[0]).toBe(ROW)
    expect(ys[2] - ys[1]).toBe(ROW)
    expect(ys[0]).toBeGreaterThan(0)
  })

  it('draws a message from the lifeline it leaves to the one it reaches', () => {
    const [one, two] = layoutSequence(lifelines, [call('1', 'a', 'c'), back('2', 'c', 'a')]).messages
    expect([one.fromX, one.toX]).toEqual([100, 500])
    expect([two.fromX, two.toX]).toEqual([500, 100])
  })

  it('marks a message to the same lifeline as a call to itself', () => {
    const [message] = layoutSequence(lifelines, [call('1', 'b', 'b')]).messages
    expect(message.self).toBe(true)
  })

  it('leaves out a message whose lifeline is not on the diagram and has no place of its own', () => {
    const { messages } = layoutSequence(lifelines, [call('1', 'a', 'b'), call('2', 'a', 'gone'), call('3', 'b', 'c')])
    expect(messages.map((m) => m.id)).toEqual(['1', '3'])
  })

  it('draws a message with an end that is joined to nothing at the place that end has', () => {
    const [one, two] = layoutSequence(lifelines, [{ ...call('1', 'a', ''), toX: 700 }, { ...call('2', '', ''), fromX: 50, toX: 60 }]).messages
    expect([one.fromX, one.toX, one.self]).toEqual([100, 700, false])
    expect([two.fromX, two.toX, two.self]).toEqual([50, 60, false])
  })




  it('is tall enough for every message', () => {
    const { messages, height } = layoutSequence(lifelines, [call('1', 'a', 'b'), call('2', 'b', 'c')])
    expect(height).toBeGreaterThan(messages[1].y)
  })

  it('puts a message at the height it was given, and keeps the others in their rows', () => {
    const { messages } = layoutSequence(lifelines, [call('1', 'a', 'b'), call('2', 'b', 'c', 400)])
    expect(messages[1].y).toBe(400)
    expect(messages[0].y).toBe(layoutSequence(lifelines, [call('1', 'a', 'b')]).messages[0].y)
  })

  it('puts the messages in order from the top, whatever order they are listed in', () => {
    const { messages } = layoutSequence(lifelines, [back('2', 'b', 'a', 300), call('1', 'a', 'b', 200)])
    expect(messages.map((m) => m.id)).toEqual(['1', '2'])
  })

  it('is tall enough for a message that was put low', () => {
    expect(layoutSequence(lifelines, [call('1', 'a', 'b', 900)]).height).toBeGreaterThan(900)
  })

})


/* =========================
   Labels
   ========================= */

describe('labelOf', () => {
  const operations = [{ id: 'op', name: 'gradeItem', params: 'barcode, grade', type: 'double' }]

  it('is the operation it is a call to, when there is one, so a rename shows everywhere', () => {
    expect(labelOf({ text: 'old', operationId: 'op' }, operations)).toBe('gradeItem(barcode, grade): double')
  })

  it('is the text when there is no operation', () => {
    expect(labelOf({ text: 'total' }, operations)).toBe('total')
    expect(labelOf({ text: 'x', operationId: 'gone' }, operations)).toBe('x')
  })
})


/* =========================
   The words of a message
   ========================= */

describe('messageLines', () => {
  const long = 'createNewStickerSet(name: string, title: string, stickers: InputSticker[]): boolean'

  it('keeps short words on one line', () => {
    expect(messageLines('done', 100, 300, false)).toEqual(['done'])
  })

  it('wraps long words to fit between the two lifelines', () => {
    const lines = messageLines(long, 100, 300, false)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe(long)
  })

  it('is wider when the lifelines are further apart, and as wide as was set by hand', () => {
    expect(messageWidth(long, 100, 500, false)).toBeGreaterThan(messageWidth(long, 100, 300, false))
    expect(messageWidth(long, 100, 300, false, 120)).toBeLessThan(messageWidth(long, 100, 300, false))
  })

  it('never breaks a word, however narrow it is made', () => {
    expect(messageLines('abcdefghijklmnopqrstuvwxyz now', 100, 300, false, 40)[0]).toBe('abcdefghijklmnopqrstuvwxyz')
  })
})
