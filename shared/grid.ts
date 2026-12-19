/* =========================
   Grid
   ========================= */

// Lines are drawn every 40 units at normal zoom.
export const GRID = 40

// Every diagram moves and sizes things in steps of this size, a small grid that is not drawn, so things jump into place a
// step at a time. Anything that places or moves things should use these, so a change here changes every diagram.
export const STEP = GRID / 4

// A position or a size on the grid, so no coordinate is ever fractional or off by a few units.
export const onGrid = (value: number) => Math.round(value / STEP) * STEP

// A size rounded up to the next step, so a box is never smaller than what it holds.
export const up = (value: number) => Math.ceil(value / STEP) * STEP

// A distance moved, in whole steps.
export const stepped = (distance: number) => Math.round(distance / STEP) * STEP

// Where something dragged by a distance ends up. With snapping on it lands on the grid. With it off it moves a whole number of
// steps from where it started, so dragging is never smooth, and a thing that is off the grid stays off it.
export const nudge = (from: number, distance: number, snapping: boolean) => (snapping ? onGrid(from + distance) : from + stepped(distance))

// A place under the pointer, on the grid with snapping on and in whole pixels with it off.
export const place = (value: number, snapping: boolean) => (snapping ? onGrid(value) : Math.round(value))

// Where a box that was dragged from a start is, in whole steps from it.
export const followed = (start: { x: number; y: number }, position: { x: number; y: number }) => ({
  x: start.x + stepped(position.x - start.x),
  y: start.y + stepped(position.y - start.y),
})
