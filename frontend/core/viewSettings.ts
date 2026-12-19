import { useSyncExternalStore } from 'react'
import { directionOf } from '../../shared/arrange'
import type { Direction } from '../../shared/layout'
import type { DiagramType } from '../../shared/schema'
import { accentOf, environmentOf, modeOf } from '../../shared/appearance'
import type { AccentId, EnvironmentId, Mode } from '../../shared/appearance'


/* =========================
   View settings
   ========================= */

// Settings about how things look, not about the project. They are remembered between launches.

const listeners = new Set<() => void>()
const subscribe = (cb: () => void) => (listeners.add(cb), () => listeners.delete(cb))

const GRID_KEY = 'aekumi.grid'
const SNAP_KEY = 'aekumi.snap'
const SIDEBAR_KEY = 'aekumi.sidebarWidth'
const MODE_KEY = 'aekumi.mode'
const ENVIRONMENT_KEY = 'aekumi.environment'
const ACCENT_KEY = 'aekumi.accent'
const EARLIER_THEME_KEY = 'aekumi.theme' // Saved by an earlier version, as light or dark.
const SIDEBAR_OPEN_KEY = 'aekumi.sidebarOpen'
const BOARD_SIDEBAR_KEY = 'aekumi.boardSidebarOpen'
const PALETTE_VIEW_KEY = 'aekumi.paletteView'
const PANEL_WIDTH_KEY = 'aekumi.panelWidth'
const TEMPLATE_WIDTH_KEY = 'aekumi.templateWidth'

// A switch that is on unless it was switched off.
function useSwitch(key: string) {
  const on = useSyncExternalStore(subscribe, () => localStorage.getItem(key) !== 'off')
  const setOn = (next: boolean) => {
    localStorage.setItem(key, next ? 'on' : 'off')
    listeners.forEach((l) => l())
  }
  return [on, setOn] as const
}

// Whether the sidebar is shown. The model has it until it is hidden, and the board has it hidden until it is shown, each remembered on its own.
export function useSidebarOpen(view: 'model' | 'board') {
  const key = view === 'board' ? BOARD_SIDEBAR_KEY : SIDEBAR_OPEN_KEY
  const open = useSyncExternalStore(subscribe, () => {
    const saved = localStorage.getItem(key)
    return saved === null ? view === 'model' : saved === 'on'
  })
  const setOpen = (next: boolean) => {
    localStorage.setItem(key, next ? 'on' : 'off')
    listeners.forEach((l) => l())
  }
  return [open, setOpen] as const
}

// How the Palette lists what can be added: as drawings in a grid, or as a list. It is a grid until it is changed.
export function usePaletteView() {
  const view = useSyncExternalStore(subscribe, () => (localStorage.getItem(PALETTE_VIEW_KEY) === 'list' ? 'list' : 'grid'))
  const setView = (next: 'grid' | 'list') => {
    localStorage.setItem(PALETTE_VIEW_KEY, next)
    listeners.forEach((l) => l())
  }
  return [view, setView] as const
}

export const useGrid = () => useSwitch(GRID_KEY)
export const useSnap = () => useSwitch(SNAP_KEY)

export const SIDEBAR = { min: 160, max: 420, default: 216 }

const clampSidebar = (width: number) => Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, width)))

// The width of the properties panel, for its Properties view and for its wider Template view, each remembered on its own.
export const PANEL = { properties: { min: 200, max: 480, default: 240 }, template: { min: 320, max: 720, default: 448 } }

const clampPanel = (view: 'properties' | 'template', width: number) => Math.round(Math.min(PANEL[view].max, Math.max(PANEL[view].min, width)))

// The width is kept within its limits, even if the saved value is odd.
export function usePanelWidth(view: 'properties' | 'template') {
  const key = view === 'template' ? TEMPLATE_WIDTH_KEY : PANEL_WIDTH_KEY
  const width = useSyncExternalStore(subscribe, () => clampPanel(view, Number(localStorage.getItem(key)) || PANEL[view].default))
  const setWidth = (next: number) => {
    localStorage.setItem(key, String(clampPanel(view, next)))
    listeners.forEach((l) => l())
  }
  return [width, setWidth] as const
}

// The width is kept within its limits, even if the saved value is odd.
export function useSidebarWidth() {
  const width = useSyncExternalStore(subscribe, () => clampSidebar(Number(localStorage.getItem(SIDEBAR_KEY)) || SIDEBAR.default))
  const setWidth = (next: number) => {
    localStorage.setItem(SIDEBAR_KEY, String(clampSidebar(next)))
    listeners.forEach((l) => l())
  }
  return [width, setWidth] as const
}

// How the app looks, for the whole app and not for a project: the mode, and the environment and accent colours. A pair of colours is set together,
// so the page is redrawn once.
export function useAppearance() {
  const mode = useSyncExternalStore(subscribe, () => modeOf(localStorage.getItem(MODE_KEY), localStorage.getItem(EARLIER_THEME_KEY)))
  const environment = useSyncExternalStore(subscribe, () => environmentOf(localStorage.getItem(ENVIRONMENT_KEY)))
  const accent = useSyncExternalStore(subscribe, () => accentOf(localStorage.getItem(ACCENT_KEY)))
  const save = (values: [string, string][]) => {
    values.forEach(([key, value]) => localStorage.setItem(key, value))
    listeners.forEach((l) => l())
  }
  return {
    mode,
    environment,
    accent,
    setMode: (next: Mode) => save([[MODE_KEY, next]]),
    setEnvironment: (next: EnvironmentId) => save([[ENVIRONMENT_KEY, next]]),
    setAccent: (next: AccentId) => save([[ACCENT_KEY, next]]),
    setPair: (nextEnvironment: EnvironmentId, nextAccent: AccentId) => save([[ENVIRONMENT_KEY, nextEnvironment], [ACCENT_KEY, nextAccent]]),
  }
}

// The direction Arrange reads in, kept for each kind of diagram. It is left to right until it is changed.
const arrangeKey = (diagram: DiagramType) => `aekumi.arrange.${diagram}`

// The same, for code that is not a component, such as a template that makes a new diagram.
export const arrangeDirection = (diagram: DiagramType): Direction => directionOf(typeof localStorage === 'undefined' ? null : localStorage.getItem(arrangeKey(diagram)))

export function useArrangeDirection(diagram: DiagramType) {
  const key = arrangeKey(diagram)
  const direction = useSyncExternalStore(subscribe, () => directionOf(localStorage.getItem(key)))
  const setDirection = (next: Direction) => {
    localStorage.setItem(key, next)
    listeners.forEach((l) => l())
  }
  return [direction, setDirection] as const
}
