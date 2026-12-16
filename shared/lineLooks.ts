/* =========================
   How a line looks, per diagram
   ========================= */

// What a relationship means (its kind, its two ends, later its name and multiplicity) belongs to the project. How a line is
// drawn belongs to each diagram that shows it: where it leaves each box, how it bends, whether it is dashed, how thick it is,
// and what is at its ends. These are the parts of that look.
export const LOOK_KEYS = ['fromAnchor', 'toAnchor', 'drawnFrom', 'drawnTo', 'dashed', 'width', 'startEnd', 'endEnd', 'elbow', 'elbowAt', 'elbowOut', 'labelAt', 'labelWidth', 'bends'] as const
