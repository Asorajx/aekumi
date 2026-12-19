import { useEffect, useMemo, useState } from 'react'
import { plural } from '../../shared/plural'
import { parseTemplate, toTemplate } from '../../shared/template'
import type { Problem, Template, TemplateScope } from '../../shared/template'
import { templateGuide } from '../../shared/templateGuide'
import type { GuideKind } from '../../shared/templateGuide'
import { reviewTemplate } from '../../shared/templateReview'
import type { Review } from '../../shared/templateReview'
import { copyText } from '../core/copyText'
import { useModel } from '../core/model'
import { applyTemplate, sourceOf } from '../core/templateImport'
import { showToast } from '../core/toast'
import type { Model } from '../core/reducer'


/* =========================
   The template view of the panel
   ========================= */

// What is picked, the diagram or the project as text that is made from the model each time, so it is always as it is now. It can be copied, and it can be
// changed or replaced and pasted back: Review says what that would change, and what is accepted is applied in one step.

type Reviewed = { template: Template; review: Review; model: Model; accepted: Set<string>; withNew: boolean }

const SHOWN = 10

function Problems({ items, title }: { items: Problem[]; title: string }) {
  if (items.length === 0) return null
  return (
    <>
      <div className="section-label">{title}</div>
      <ul className="template-list">
        {items.slice(0, SHOWN).map((p, i) => (
          <li key={i}>
            {p.path && <code>{p.path}</code>} {p.message}
          </li>
        ))}
        {items.length > SHOWN && <li>and {items.length - SHOWN} more</li>}
      </ul>
    </>
  )
}

// The words on the Apply button, and what happened when it was pressed.
const summary = (updates: number, added: Review['additions'], withNew: boolean) => {
  const parts = [...(updates > 0 ? [plural(updates, 'change')] : []), ...(withNew && added.lines.length > 0 ? ['what is new'] : [])]
  return parts.length > 0 ? `Apply ${parts.join(' and ')}` : 'Apply'
}

// While there is text that was changed, the panel stays on what it is about, so picking something else does not take it away. It is told by onBusy.
export default function TemplateView({ scope, onBusy }: { scope: TemplateScope; onBusy: (busy: boolean) => void }) {
  const model = useModel()
  const scopeKey = JSON.stringify(scope)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const live = useMemo(() => JSON.stringify(toTemplate(sourceOf(model), scope), null, 2), [model, scopeKey])
  const [draft, setDraft] = useState<string | null>(null)
  const [reviewed, setReviewed] = useState<Reviewed | null>(null)
  const [problems, setProblems] = useState<Problem[]>([])
  const text = draft ?? live
  // The guide is for what the template is about: the diagram that is open, or everything for the project.
  const guideFor: GuideKind = scope.kind === 'project' ? 'all' : scope.kind === 'diagram' && model.diagrams[scope.id]?.type === 'wireframe' ? 'wireframe' : 'model'
  useEffect(() => {
    onBusy(draft !== null)
    return () => onBusy(false)
  }, [draft !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  const leave = () => {
    setDraft(null)
    setReviewed(null)
    setProblems([])
  }
  const copy = async (what: string, content: string) => showToast((await copyText(content)) ? `Copied the ${what}` : `Could not copy the ${what}`)

  // Reads the text and works out what it would change, without changing anything.
  const review = () => {
    const read = parseTemplate(text)
    setReviewed(null)
    if (!read.template) return setProblems(read.problems)
    const result = reviewTemplate(read.template, sourceOf(model))
    setProblems(result.problems)
    if (result.problems.length > 0) return
    if (result.updates.length === 0 && result.additions.lines.length === 0) return showToast('No changes')
    setReviewed({ template: read.template, review: result, model, accepted: new Set(result.updates.map((u) => u.key)), withNew: true })
  }

  const apply = () => {
    if (!reviewed) return
    const result = applyTemplate(reviewed.template, reviewed.accepted, reviewed.withNew)
    if (!result.ok) return setProblems(result.problems)
    const made = reviewed.withNew ? reviewed.review.additions.lines.length : 0
    showToast(`Applied ${plural(result.updated, 'change')}${made > 0 ? ` and ${plural(made, 'addition')}` : ''}`)
    leave()
  }

  const toggle = (key: string) => {
    if (!reviewed) return
    const accepted = new Set(reviewed.accepted)
    if (!accepted.delete(key)) accepted.add(key)
    setReviewed({ ...reviewed, accepted })
  }

  // What was reviewed is only applied to the project it was reviewed against.
  const stale = !!reviewed && reviewed.model !== model

  return (
    <>
      <textarea
        className="template-text"
        aria-label="Template"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setDraft(e.target.value)
          setReviewed(null)
          setProblems([])
        }}
      />
      <div className="template-buttons">
        {draft === null ? (
          <>
            <button className="button" onClick={() => copy('template', text)}>Copy</button>
            <button className="button" onClick={() => copy('guide', templateGuide(guideFor))}>Copy AI guide</button>

          </>
        ) : (
          <>
            <button className="button button-primary" onClick={review}>Review</button>
            <button className="button" onClick={leave}>Discard</button>
          </>
        )}
      </div>

      <Problems items={problems} title="Problems" />

      {reviewed && (
        <>
          <Problems items={reviewed.review.warnings} title="Warnings" />
          {reviewed.review.updates.length > 0 && <div className="section-label">Changes</div>}
          {reviewed.review.updates.map((u) => (
            <div className="template-item" key={u.key}>
              <label className="panel-check">
                <input type="checkbox" checked={reviewed.accepted.has(u.key)} onChange={() => toggle(u.key)} />
                <strong>{u.title}</strong>
              </label>
              <ul className="template-list">
                {u.lines.map((line, i) => <li key={i}>{line}</li>)}
                {u.impact.map((line, i) => <li key={`i${i}`} className="template-impact">{line}</li>)}
              </ul>
            </div>
          ))}
          {reviewed.review.additions.lines.length > 0 && (
            <div className="template-item">
              <label className="panel-check">
                <input type="checkbox" checked={reviewed.withNew} onChange={() => setReviewed({ ...reviewed, withNew: !reviewed.withNew })} />
                <strong>Add</strong>
              </label>
              <ul className="template-list">{reviewed.review.additions.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
            </div>
          )}
          {stale && <p className="panel-note">The project has changed. Review again.</p>}
          <div className="template-buttons">
            <button className="button button-primary" disabled={stale || (reviewed.accepted.size === 0 && !reviewed.withNew)} onClick={apply}>
              {summary(reviewed.accepted.size, reviewed.review.additions, reviewed.withNew)}
            </button>
            <button className="button" onClick={() => setReviewed(null)}>Cancel</button>
          </div>
        </>
      )}
    </>
  )
}
