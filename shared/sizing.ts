import { up } from './grid'
import type { Box } from './align'


/* =========================
   Match size
   ========================= */

export type SizeChange = { id: string; width?: number; height?: number }

// The size the boxes take: the widest width, the tallest height, or both. They are rounded up to the grid, so no box ends up smaller
// than its content. One box, or none, is left as it is.
export function matchSize(boxes: Box[], how: 'width' | 'height' | 'both'): SizeChange[] {
  if (boxes.length < 2) return boxes.map((b) => ({ id: b.id }))
  const width = up(Math.max(...boxes.map((b) => b.width)))
  const height = up(Math.max(...boxes.map((b) => b.height)))
  return boxes.map((b) => ({ id: b.id, ...(how !== 'height' && { width }), ...(how !== 'width' && { height }) }))
}
