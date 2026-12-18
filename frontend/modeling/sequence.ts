import type { Message } from '../../shared/schema'
import { ROW, TOP } from '../../shared/sequenceRows'
import { labelOf } from '../../shared/memberText'
import { LABEL_WIDTH, narrowestLabel, wrapLabel } from '../../shared/layout'


/* =========================
   Sequence diagram layout
   ========================= */

export { labelOf, ROW, TOP }

// How far apart the lines of the words of a message are.
export const WORDS_LINE = 14

// How far a call to itself reaches out and down.
export const SELF_WIDTH = 40
const SELF_HEIGHT = 20

type Lifeline = { id: string; x: number }
// A message has a height of its own once it was placed or moved. Without one it goes in its row, one under the one before.
// "words" is what it says, so a row can be given room for a name that takes many lines.
type Item = { id: string; from: string; to: string; fromX?: number; toX?: number; kind: Message['kind']; y?: number; words?: string; labelWidth?: number }

export type PlacedMessage = { id: string; y: number; fromX: number; toX: number; self: boolean; kind: Item['kind'] }
// Where each message is drawn. A message goes from the lifeline it leaves to the
// one it reaches. The messages are in order from the top, whatever order they were added in. A message with a lifeline
// that is not on the diagram, and has no place of its own, is left out.
export function layoutSequence(lifelines: Lifeline[], messages: Item[]): { messages: PlacedMessage[]; height: number } {
  const x = new Map(lifelines.map((l) => [l.id, l.x]))
  // An end that is joined to no lifeline is where it was put.
  const ends = (m: Item) => [x.get(m.from) ?? m.fromX, x.get(m.to) ?? m.toX] as const
  const shown = messages.filter((m) => ends(m).every((e) => e !== undefined))
  // A message that has a height of its own stays where it is. One that has none goes in its row, with more room above it when its words take more than two lines.
  let extra = 0
  const ordered = shown
    .map((m, i) => {
      if (m.y === undefined && m.words) {
        const [fromX, toX] = ends(m)
        extra += Math.max(0, messageLines(m.words, fromX!, toX!, m.from === m.to && x.has(m.from), m.labelWidth).length - 2) * WORDS_LINE
      }
      return { m, i, y: m.y ?? TOP + i * ROW + extra }
    })
    .sort((a, b) => a.y - b.y || a.i - b.i)
  const placed = ordered.map(({ m, y }): PlacedMessage => ({ id: m.id, y, fromX: ends(m)[0]!, toX: ends(m)[1]!, self: m.from === m.to && x.has(m.from), kind: m.kind }))

  const last = placed.length ? Math.max(...placed.map((m) => m.y)) : TOP - ROW
  const height = Math.max(TOP + Math.max(shown.length, 1) * ROW, last + ROW) + SELF_HEIGHT
  return { messages: placed, height }
}

// How wide the words of a message are, so they wrap to fit between the two lifelines, or the width that was set by hand. A call to itself has no
// lifelines to fit between and uses the usual width of a name. A word is never broken, so the words are no narrower than the longest one.
const SIDE_ROOM = 16
const SELF_LABEL = 160
// Letters are a little narrower than the room a name is given for them, so the words may run a little past the gap.
const SPARE = 1.15
export const messageWidth = (text: string, fromX: number, toX: number, self: boolean, labelWidth?: number) =>
  Math.min(LABEL_WIDTH.most, Math.max(narrowestLabel(text), labelWidth ?? (self ? SELF_LABEL : (Math.abs(toX - fromX) - SIDE_ROOM) * SPARE)))

// The words of a message, one string for each line.
export const messageLines = (text: string, fromX: number, toX: number, self: boolean, labelWidth?: number) =>
  wrapLabel(text, messageWidth(text, fromX, toX, self, labelWidth)).split('\n')

// The height of the loop that a call to itself makes.
export const SELF_DROP = SELF_HEIGHT
