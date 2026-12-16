import type { DiagramNode } from './schema'


/* =========================
   Groups of boxes
   ========================= */

// The groups that some boxes are in, once each. A box in no group adds nothing.
export const groupsOf = (nodes: DiagramNode[], ids: string[]): string[] => [...new Set(nodes.flatMap((n) => (ids.includes(n.elementId) && n.groupId ? [n.groupId] : [])))]

// The boxes with the other boxes of any group they are in, which is what is picked, moved and grouped together.
export function groupMates(nodes: DiagramNode[], ids: string[]): string[] {
  const groups = groupsOf(nodes, ids)
  return [...new Set([...ids, ...nodes.filter((n) => n.groupId && groups.includes(n.groupId)).map((n) => n.elementId)])]
}
