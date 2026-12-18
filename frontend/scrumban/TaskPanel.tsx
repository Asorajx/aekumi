import { useEffect, useRef } from 'react'
import { CloseIcon } from '../components/icons'
import { Row, Section } from '../components/Inspector'
import { isOwned, STATUSES } from '../../shared/schema'
import type { Status } from '../../shared/schema'
import { STATUS_LABELS } from './Board'
import { deleteTask, moveTask, updateTask, useModel } from '../core/model'


/* =========================
   Task panel
   ========================= */

// Escape puts back what was there when the field was entered, and Enter leaves it. A description has lines, so it
// is left with Ctrl+Enter.
function leave(e: React.KeyboardEvent<HTMLElement>, restore: () => void, multiline = false) {
  if (e.key === 'Escape') { restore(); e.currentTarget.blur() }
  else if (e.key === 'Enter' && (!multiline || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur() }
}

export default function TaskPanel({ taskId, onShowElement }: { taskId: string | null; onShowElement: (elementId: string) => void }) {
  const { tasks, elements } = useModel()
  const before = useRef('') // What the field held when it was entered, for Escape.
  const task = taskId ? tasks[taskId] : null
  const title = useRef<HTMLInputElement>(null)

  // A task that still has the name it was made with opens with its title picked, ready to type over.
  const untouched = task?.title === 'New task' && task.description === ''
  useEffect(() => {
    if (untouched) title.current?.select()
    // Only when another task is opened, not on every change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId])

  if (!task) return <aside className="properties" />

  const unlinked = Object.values(elements).filter((e) => !isOwned(e) && !task.elementIds.includes(e.id))

  return (
    <aside className="properties">
      <div className="inspector">
        <input
          ref={title}
          className="inspector-title-field"
          aria-label="Title"
          placeholder="Title"
          value={task.title}
          onFocus={(e) => (before.current = e.target.value)}
          onChange={(e) => updateTask(task.id, { title: e.target.value }, true)}
          onKeyDown={(e) => leave(e, () => updateTask(task.id, { title: before.current }))}
        />
        <Row label="Status">
          <select aria-label="Status" value={task.status} onChange={(e) => moveTask(task.id, e.target.value as Status)}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </Row>
        <Section id="task-description" title="Description" summary={task.description ? task.description.split('\n')[0] : 'None'} empty={!task.description}>
          <textarea
            rows={4}
            aria-label="Description"
            placeholder="Add a description"
            value={task.description}
            onFocus={(e) => (before.current = e.target.value)}
            onChange={(e) => updateTask(task.id, { description: e.target.value }, true)}
            onKeyDown={(e) => leave(e, () => updateTask(task.id, { description: before.current }), true)}
          />
        </Section>

        <Section id="task-elements" title="Elements" summary={task.elementIds.length === 0 ? 'None' : String(task.elementIds.length)} empty={task.elementIds.length === 0}>
        {task.elementIds.map((id) => (
          <div className="attribute-row link-row" key={id}>
            <button className="element-link" onClick={() => onShowElement(id)}>{elements[id].name}</button>
            <button className="icon-button" aria-label={`Unlink ${elements[id].name}`} onClick={() => updateTask(task.id, { elementIds: task.elementIds.filter((e) => e !== id) })}><CloseIcon /></button>
          </div>
        ))}
        <select
          aria-label="Link element"
          value=""
          onChange={(e) => e.target.value && updateTask(task.id, { elementIds: [...task.elementIds, e.target.value] })}
        >
          <option value="">Link element…</option>
          {unlinked.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        </Section>

        <button className="button button-danger button-block" onClick={() => deleteTask(task.id)}>Delete task</button>
      </div>
    </aside>
  )
}
