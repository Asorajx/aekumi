import type { Edge } from '@xyflow/react'

// What each edge was drawn from, so an edge that is drawn the same as before can be kept and only the changed ones drawn again.
const keys = new WeakMap<Edge, string>()

const keyOf = (edge: Edge) => {
  const known = keys.get(edge)
  if (known) return known
  const key = JSON.stringify([edge.source, edge.target, edge.data])
  keys.set(edge, key)
  return key
}

// The new edges, with the old edge in place of each one that is drawn the same. It changes nothing outside itself, because React may run it twice.
export function reuseEdges(previous: Edge[], next: Edge[]): Edge[] {
  const was = new Map(previous.map((e) => [e.id, e]))
  return next.map((edge) => {
    const old = was.get(edge.id)
    const picked = { ...edge, selected: old?.selected }
    return old && keyOf(old) === keyOf(edge) ? old : picked
  })
}
