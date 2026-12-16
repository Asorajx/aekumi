import type { DiagramType, LineEnd, LineLook, Relationship } from '../../shared/schema'


/* =========================
   How a line looks
   ========================= */

// A relationship as one diagram draws it: what it means, with how that diagram draws it.
export type DrawnLine = Relationship & LineLook

export type Look = { dashed: boolean; width: number; start: LineEnd; end: LineEnd; elbow: boolean }

// What each kind of line looks like until the user changes it. Most are the usual UML shapes.
const KINDS: Record<Relationship['type'], Pick<Look, 'dashed' | 'start' | 'end'>> = {
  association: { dashed: false, start: 'none', end: 'arrow' },
  aggregation: { dashed: false, start: 'diamond', end: 'none' },
  composition: { dashed: false, start: 'filledDiamond', end: 'none' },
  generalisation: { dashed: false, start: 'none', end: 'triangle' },
  realisation: { dashed: true, start: 'none', end: 'triangle' },
  dependency: { dashed: true, start: 'none', end: 'open' },
  uses: { dashed: false, start: 'none', end: 'arrow' },
  realised_by: { dashed: true, start: 'none', end: 'open' },
  include: { dashed: true, start: 'none', end: 'open' },
  extend: { dashed: true, start: 'none', end: 'open' },
}

// A relationship as one diagram draws it. Use case lines are straight until the user changes them.
export function drawnLine(diagramType: DiagramType, relationship: Relationship, own: LineLook | undefined): DrawnLine {
  return { ...relationship, ...(diagramType === 'usecase' ? { elbow: false } : {}), ...own }
}

// The kind gives the look, and anything the user changed on the line itself wins over it.
export function lineOf(line: Pick<DrawnLine, 'type' | 'dashed' | 'width' | 'startEnd' | 'endEnd' | 'elbow'>): Look {
  const kind = KINDS[line.type]
  return {
    dashed: line.dashed ?? kind.dashed,
    width: Math.max(0.5, line.width ?? 1),
    start: line.startEnd ?? kind.start,
    end: line.endEnd ?? kind.end,
    elbow: line.elbow ?? true,
  }
}
