import { useSyncExternalStore } from 'react'


/* =========================
   Typing the name on a line
   ========================= */

// The line whose name is being typed on the diagram, if any.
let editing: string | null = null
const listeners = new Set<() => void>()
const subscribe = (callback: () => void) => (listeners.add(callback), () => listeners.delete(callback))

export function editLineName(id: string | null) {
  if (editing === id) return
  editing = id
  listeners.forEach((l) => l())
}

export const useEditingLine = (id: string) => useSyncExternalStore(subscribe, () => editing === id)

// What to keep of the text that was typed: nothing when it is what the line already shows, and an empty text when the name is cleared, so the
// kind of line gives its own word again.
export function nameToKeep(typed: string, name: string, kindWord: string): string | null {
  const text = typed.trim()
  return text === (name || kindWord) ? null : text
}
