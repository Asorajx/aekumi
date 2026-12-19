import { plural } from '../../shared/plural'
import { isOwned } from '../../shared/schema'
import type { Model } from './reducer'


/* =========================
   Usage
   ========================= */

// A short summary of where an element is used, shown before it is deleted from the model.
export function describeUsage(m: Pick<Model, 'diagrams' | 'tasks' | 'relationships'>, elementId: string) {
  const diagrams = Object.values(m.diagrams).filter((d) => d.nodes.some((n) => n.elementId === elementId)).map((d) => d.name)
  const tasks = Object.values(m.tasks).filter((t) => t.elementIds.includes(elementId)).length
  const connections = Object.values(m.relationships).filter((r) => r.from === elementId || r.to === elementId).length

  const parts = [diagrams.length ? `On ${diagrams.join(', ')}` : 'On no diagram']
  if (connections) parts.push(plural(connections, 'connection'))
  if (tasks) parts.push(plural(tasks, 'task'))
  return parts.join(' · ')
}

// The diagrams that show an element, in the order they are kept.
export const diagramsWith = (m: Pick<Model, 'diagrams'>, elementId: string) =>
  Object.values(m.diagrams).filter((d) => d.nodes.some((n) => n.elementId === elementId)).map((d) => ({ id: d.id, name: d.name }))

// The tasks that are linked to an element.
export const tasksWith = (m: Pick<Model, 'tasks'>, elementId: string) =>
  Object.values(m.tasks).filter((t) => t.elementIds.includes(elementId)).map((t) => ({ id: t.id, title: t.title }))


/* =========================
   Questions before deleting
   ========================= */

// A, B and C.
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

// What to ask before an element is deleted from the model, and what the answer would do: where it goes from, what goes with it, and what
// stays. A note is not in the model, so it has no question. Nothing is returned for something that is not there.
export function deleteElementQuestion(m: Pick<Model, 'elements' | 'diagrams' | 'tasks' | 'relationships'>, elementId: string) {
  const element = m.elements[elementId]
  if (!element || isOwned(element)) return null
  const diagrams = Object.values(m.diagrams).filter((d) => d.nodes.some((n) => n.elementId === elementId)).map((d) => d.name)
  const connections = Object.values(m.relationships).filter((r) => r.from === elementId || r.to === elementId).length
  const tasks = Object.values(m.tasks).filter((t) => t.elementIds.includes(elementId)).length
  const calls = Object.values(m.diagrams).some((d) => d.messages?.some((message) => message.to === elementId))
  const parts = [
    `${diagrams.length ? `It is removed from ${list(diagrams)}` : 'It is on no diagram'}${connections ? `, and its ${plural(connections, 'connection')} ${connections === 1 ? 'is' : 'are'} deleted` : ''}.`,
    tasks ? `${plural(tasks, 'task')} ${tasks === 1 ? 'is' : 'are'} kept, without the link to it.` : '',
    calls ? 'Calls to it in sequence diagrams keep their words.' : '',
  ]
  return { title: `Delete ${element.name} from the model?`, detail: parts.filter(Boolean).join(' ') }
}

// The same for a diagram: its notes go with it, and the elements and connections on it stay in the model.
export function deleteDiagramQuestion(m: Pick<Model, 'elements' | 'diagrams'>, diagramId: string) {
  const diagram = m.diagrams[diagramId]
  if (!diagram) return null
  const notes = diagram.nodes.filter((n) => m.elements[n.elementId]?.type === 'note').length
  const wireParts = diagram.nodes.filter((n) => m.elements[n.elementId]?.type === 'wire').length
  const others = diagram.nodes.length - notes - wireParts
  const parts = [
    `${others ? 'The diagram and how its lines are drawn are deleted' : 'The diagram is deleted'}${notes ? `, with its ${plural(notes, 'note')}` : ''}${wireParts ? `, with its ${plural(wireParts, 'part')}` : ''}.`,
    others ? 'The elements and connections on it stay in the model.' : '',
  ]
  return { title: `Delete ${diagram.name}?`, detail: parts.filter(Boolean).join(' ') }
}
