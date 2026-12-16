import { describe, expect, it } from 'vitest'
import { crossesBox, routeBetween } from '../../../../frontend/modeling/keepEnds'
import { planEnds } from '../../../../frontend/modeling/planEnds'


/* =========================
   Many layouts
   ========================= */

// The same pseudo-random boxes and lines every time: twelve boxes close together and fourteen lines between them.
function layout(round: number) {
  let seed = 7 + round * 101
  const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {}
  for (let i = 0; i < 12; i++) {
    for (let tries = 0; tries < 50; tries++) {
      const b = { x: Math.floor(next() * 100) * 10, y: Math.floor(next() * 60) * 10, width: 160, height: 80 }
      if (Object.values(boxes).every((o) => b.x >= o.x + o.width + 20 || o.x >= b.x + b.width + 20 || b.y >= o.y + o.height + 20 || o.y >= b.y + b.height + 20)) {
        boxes[`b${i}`] = b
        break
      }
    }
  }
  const ids = Object.keys(boxes)
  const lines = Array.from({ length: 14 }, (_, i) => {
    const from = ids[Math.floor(next() * ids.length)]
    let to = ids[Math.floor(next() * ids.length)]
    if (from === to) to = ids[(ids.indexOf(from) + 1) % ids.length]
    return { id: `l${i}`, fromId: from, toId: to, from: boxes[from], to: boxes[to] }
  })
  return { boxes, lines }
}

describe('planEnds: many layouts', () => {
  it('leaves few lines going through a box', () => {
    let total = 0
    let through = 0
    for (let round = 0; round < 100; round++) {
      const { boxes, lines } = layout(round)
      const plan = planEnds(lines, boxes, new Set())
      for (const l of lines) {
        total++
        const route = routeBetween(l.from, l.to, plan[l.id]?.from ?? null, plan[l.id]?.to ?? null, true)
        if (Object.entries(boxes).some(([id, b]) => id !== l.fromId && id !== l.toId && crossesBox(route, b))) through++
      }
    }
    expect(through / total).toBeLessThan(0.05)
  })
})
