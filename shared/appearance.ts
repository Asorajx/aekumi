/* =========================
   Appearance
   ========================= */

// How the app looks: a mode (System, Light or Dark), an environment that sets the page, panels, grid and neutral text, and an accent that sets
// buttons, selection and other highlights. Each has its own light and dark colours. The colours become the page's colour variables, so nothing
// is written out for each combination, and the Settings preview uses the same ones.

export type Mode = 'system' | 'light' | 'dark'
export type Resolved = 'light' | 'dark'

export type EnvironmentColours = {
  page: string; surface: string; raised: string; lane: string; border: string; borderStrong: string; node: string; controlEdge: string
  text: string; muted: string; faint: string; placeholder: string; grid: string; hover: string
}

// The fill and text of a button, the ring and text of a highlight, the second colour of tags and secondary buttons, and the colour selections are tinted with.
export type AccentColours = {
  primary: string; primaryHover: string; onPrimary: string; accent: string; accentHover: string; onAccent: string; complement: string; tint: string
}

type Palette<T> = { name: string; light: T; dark: T }

export const ENVIRONMENTS: (Palette<EnvironmentColours> & { id: string })[] = [
  { id: 'neutral', name: 'Neutral',
    light: { page: '#fafaf9', surface: '#ffffff', raised: '#eeedec', lane: '#f5f4f3', border: '#e2e1df', borderStrong: '#cac8c5', node: '#969391', controlEdge: '#878582', text: '#35383d', muted: '#5b5f66', faint: '#64686f', placeholder: '#9a9da3', grid: '#f1f0ef', hover: 'rgba(53,56,61,0.05)' },
    dark: { page: '#1b1c1e', surface: '#232528', raised: '#2d2f33', lane: '#202225', border: '#34363a', borderStrong: '#45484d', node: '#6b6e73', controlEdge: '#7a7d83', text: '#e7e5e2', muted: '#b2b0ad', faint: '#9d9b98', placeholder: '#7c7f85', grid: '#2a2c30', hover: 'rgba(255,255,255,0.06)' } },
  { id: 'graphite', name: 'Graphite',
    light: { page: '#f2f3f5', surface: '#ffffff', raised: '#e8eaee', lane: '#ecedf0', border: '#d6d9de', borderStrong: '#b9bdc5', node: '#8a8f99', controlEdge: '#7a7f89', text: '#2A2D34', muted: '#565b64', faint: '#636872', placeholder: '#9a9fa8', grid: '#e9ebee', hover: 'rgba(42,45,52,0.05)' },
    dark: { page: '#1f2127', surface: '#2A2D34', raised: '#353941', lane: '#24272d', border: '#3f434c', borderStrong: '#525761', node: '#7a7f89', controlEdge: '#8a8f99', text: '#e7e9ee', muted: '#b7bbc4', faint: '#a1a6b0', placeholder: '#80858f', grid: '#30333a', hover: 'rgba(255,255,255,0.06)' } },
  { id: 'ivory', name: 'Ivory',
    light: { page: '#F7F2E4', surface: '#fffcf3', raised: '#ede6d3', lane: '#f2ecda', border: '#e1d9c4', borderStrong: '#c9c0a8', node: '#968e77', controlEdge: '#857c66', text: '#2e2b25', muted: '#5d584c', faint: '#6a6558', placeholder: '#a89f89', grid: '#eee7d5', hover: 'rgba(60,50,20,0.06)' },
    dark: { page: '#1c1b12', surface: '#25241a', raised: '#302f22', lane: '#201f16', border: '#3b3a2b', borderStrong: '#4f4d3a', node: '#7a785f', controlEdge: '#8a8869', text: '#f0ecd9', muted: '#c4c0a8', faint: '#aeaa90', placeholder: '#8b8870', grid: '#2b2a1e', hover: 'rgba(255,250,215,0.06)' } },
  { id: 'copper', name: 'Copper',
    light: { page: '#faf4ee', surface: '#fffdfa', raised: '#f1e6dc', lane: '#f6ede4', border: '#e6d8cb', borderStrong: '#cfbcab', node: '#9e8c7c', controlEdge: '#87735f', text: '#3a2f29', muted: '#665549', faint: '#75645a', placeholder: '#a8998d', grid: '#f4eae0', hover: 'rgba(90,60,40,0.06)' },
    dark: { page: '#1d1713', surface: '#261e19', raised: '#32271f', lane: '#211a15', border: '#3d3128', borderStrong: '#51423a', node: '#7a6a5d', controlEdge: '#8a7969', text: '#efe4da', muted: '#c2b3a5', faint: '#ab9b8d', placeholder: '#8a7b6e', grid: '#2c231d', hover: 'rgba(255,235,220,0.06)' } },
  { id: 'fog', name: 'Fog',
    light: { page: '#eef1f6', surface: '#fbfcfd', raised: '#e2e7ef', lane: '#e8ecf3', border: '#d0d8e4', borderStrong: '#b7c2d3', node: '#8390a4', controlEdge: '#76839a', text: '#262c38', muted: '#545e70', faint: '#5c6675', placeholder: '#9aa4b5', grid: '#e4e9f1', hover: 'rgba(38,44,56,0.05)' },
    dark: { page: '#171b22', surface: '#1e242d', raised: '#29313d', lane: '#1a1f27', border: '#323a47', borderStrong: '#445064', node: '#69758a', controlEdge: '#7a869b', text: '#e4e8ef', muted: '#b4bcca', faint: '#9ea7b7', placeholder: '#7b8597', grid: '#242b35', hover: 'rgba(225,235,255,0.06)' } },
  { id: 'teal', name: 'Teal',
    light: { page: '#f0f5f4', surface: '#fafdfc', raised: '#dfeae8', lane: '#e8f0ee', border: '#d0dedb', borderStrong: '#b3c7c3', node: '#7c9692', controlEdge: '#6a8883', text: '#14292b', muted: '#4a5f60', faint: '#526a6a', placeholder: '#93aaa6', grid: '#e6eeec', hover: 'rgba(18,52,56,0.05)' },
    dark: { page: '#0f1c1e', surface: '#142427', raised: '#1d3236', lane: '#111f22', border: '#25393d', borderStrong: '#34505a', node: '#5a7c80', controlEdge: '#6a8c90', text: '#e2eceb', muted: '#aec4c2', faint: '#97b0ae', placeholder: '#6f8a89', grid: '#192b2e', hover: 'rgba(220,255,250,0.06)' } },
  { id: 'ocean', name: 'Ocean',
    light: { page: '#f0f5fa', surface: '#fbfdff', raised: '#E6EEF6', lane: '#ebf1f8', border: '#d3dfeb', borderStrong: '#b5c8db', node: '#7892ab', controlEdge: '#6b86a1', text: '#192B3D', muted: '#465a6e', faint: '#556a7e', placeholder: '#94a8bb', grid: '#e5edf5', hover: 'rgba(25,43,61,0.05)' },
    dark: { page: '#0f1824', surface: '#15202e', raised: '#1e2c3e', lane: '#121c29', border: '#263649', borderStrong: '#36495f', node: '#586f88', controlEdge: '#6a8099', text: '#e4ecf5', muted: '#b0c0d1', faint: '#99aabb', placeholder: '#738599', grid: '#1a2635', hover: 'rgba(220,240,255,0.06)' } },
  { id: 'sage', name: 'Sage',
    light: { page: '#f2f5f0', surface: '#fbfdfa', raised: '#E8EEE6', lane: '#eef2ec', border: '#d8e0d4', borderStrong: '#bccab6', node: '#82927c', controlEdge: '#73866d', text: '#232E24', muted: '#4f5d50', faint: '#5e6c5f', placeholder: '#9aa896', grid: '#e8eee5', hover: 'rgba(35,46,36,0.05)' },
    dark: { page: '#121812', surface: '#182019', raised: '#222c23', lane: '#151c15', border: '#2b372c', borderStrong: '#3d4c3e', node: '#62765f', controlEdge: '#72876f', text: '#e5ede3', muted: '#b4c3b1', faint: '#9eae9b', placeholder: '#78876f', grid: '#1d261e', hover: 'rgba(225,255,225,0.06)' } },
  { id: 'lavender', name: 'Lavender',
    light: { page: '#f5f2fa', surface: '#fdfcff', raised: '#EFEBF6', lane: '#f1eef8', border: '#e0d9ee', borderStrong: '#c8bede', node: '#958cab', controlEdge: '#85799c', text: '#292337', muted: '#5c5470', faint: '#6a627e', placeholder: '#a49cb8', grid: '#ece8f4', hover: 'rgba(41,35,55,0.05)' },
    dark: { page: '#17141f', surface: '#1f1b2a', raised: '#2a2538', lane: '#1b1724', border: '#342e45', borderStrong: '#483f5e', node: '#70688a', controlEdge: '#8077a0', text: '#ece8f6', muted: '#bcb4d0', faint: '#a69eba', placeholder: '#857d9c', grid: '#231f30', hover: 'rgba(235,225,255,0.06)' } },
  { id: 'rose', name: 'Rose',
    light: { page: '#f9f1f4', surface: '#fffcfd', raised: '#F5E8ED', lane: '#f6ecf0', border: '#ead7df', borderStrong: '#d7bcc7', node: '#a38c95', controlEdge: '#8f7681', text: '#38232D', muted: '#6b525d', faint: '#7a616c', placeholder: '#b09aa4', grid: '#f3e7ec', hover: 'rgba(56,35,45,0.05)' },
    dark: { page: '#1d1519', surface: '#271c21', raised: '#33252b', lane: '#211719', border: '#3e2d35', borderStrong: '#55404a', node: '#806b75', controlEdge: '#927c86', text: '#f3e6ec', muted: '#c8b3be', faint: '#b19ca7', placeholder: '#8f7a85', grid: '#2c2025', hover: 'rgba(255,225,240,0.06)' } },
]

export const ACCENTS: (Palette<AccentColours> & { id: string })[] = [
  { id: 'copper', name: 'Copper',
    light: { primary: '#d49365', primaryHover: '#dda27a', onPrimary: '#2A2D34', accent: '#b87444', accentHover: '#8f5226', onAccent: '#0f1012', complement: '#443630', tint: '#d49365' },
    dark: { primary: '#d49365', primaryHover: '#e0a47a', onPrimary: '#1d1f22', accent: '#d49365', accentHover: '#e0a47a', onAccent: '#0f1012', complement: '#e2c9b8', tint: '#d49365' } },
  { id: 'espresso', name: 'Espresso',
    light: { primary: '#443630', primaryHover: '#5a4940', onPrimary: '#ffffff', accent: '#443630', accentHover: '#2e231f', onAccent: '#ffffff', complement: '#443630', tint: '#443630' },
    dark: { primary: '#e2c9b8', primaryHover: '#ecd8ca', onPrimary: '#2a1f1a', accent: '#e2c9b8', accentHover: '#f0dfd2', onAccent: '#0f1012', complement: '#e2c9b8', tint: '#e2c9b8' } },
  { id: 'graphite', name: 'Graphite',
    light: { primary: '#2A2D34', primaryHover: '#3d4149', onPrimary: '#ffffff', accent: '#2A2D34', accentHover: '#1b1d22', onAccent: '#ffffff', complement: '#2A2D34', tint: '#2A2D34' },
    dark: { primary: '#d6d9df', primaryHover: '#e6e8ec', onPrimary: '#1d1f22', accent: '#c9ced8', accentHover: '#e6e8ec', onAccent: '#0f1012', complement: '#d6d9df', tint: '#c9ced8' } },
  { id: 'teal', name: 'Teal',
    light: { primary: '#123438', primaryHover: '#1d474c', onPrimary: '#ffffff', accent: '#123438', accentHover: '#0b2326', onAccent: '#ffffff', complement: '#123438', tint: '#123438' },
    dark: { primary: '#5fb0b0', primaryHover: '#75c0c0', onPrimary: '#0f1c1e', accent: '#5fb0b0', accentHover: '#8ccaca', onAccent: '#0f1012', complement: '#a9d4d3', tint: '#5fb0b0' } },
  { id: 'salmon', name: 'Salmon',
    light: { primary: '#F3AD9B', primaryHover: '#f6bfb0', onPrimary: '#2A2D34', accent: '#c2684c', accentHover: '#9f4a30', onAccent: '#0f1012', complement: '#7a3322', tint: '#F3AD9B' },
    dark: { primary: '#F3AD9B', primaryHover: '#f6bfb0', onPrimary: '#1d1f22', accent: '#F3AD9B', accentHover: '#f8cdc1', onAccent: '#0f1012', complement: '#f7cfc4', tint: '#F3AD9B' } },
  { id: 'ocean', name: 'Ocean',
    light: { primary: '#8BAED0', primaryHover: '#9dbcd9', onPrimary: '#192B3D', accent: '#456F9D', accentHover: '#355a82', onAccent: '#ffffff', complement: '#2f5278', tint: '#8BAED0' },
    dark: { primary: '#8BAED0', primaryHover: '#a2c0dc', onPrimary: '#12202e', accent: '#8BAED0', accentHover: '#b0cbe3', onAccent: '#0f1012', complement: '#c0d5e8', tint: '#8BAED0' } },
  { id: 'sage', name: 'Sage',
    light: { primary: '#A3B69B', primaryHover: '#b2c3ab', onPrimary: '#232E24', accent: '#627D59', accentHover: '#4c6544', onAccent: '#ffffff', complement: '#3f5738', tint: '#A3B69B' },
    dark: { primary: '#A3B69B', primaryHover: '#b4c5ad', onPrimary: '#17201a', accent: '#A3B69B', accentHover: '#bccab5', onAccent: '#0f1012', complement: '#cfdcc9', tint: '#A3B69B' } },
  { id: 'lavender', name: 'Lavender',
    light: { primary: '#B8A6D9', primaryHover: '#c6b8e2', onPrimary: '#292337', accent: '#806AA8', accentHover: '#66528c', onAccent: '#ffffff', complement: '#4f3f73', tint: '#B8A6D9' },
    dark: { primary: '#B8A6D9', primaryHover: '#c8bae2', onPrimary: '#1f1a2c', accent: '#B8A6D9', accentHover: '#d0c4e8', onAccent: '#0f1012', complement: '#d6cbec', tint: '#B8A6D9' } },
  { id: 'rose', name: 'Rose',
    light: { primary: '#D9A0B5', primaryHover: '#e1b2c3', onPrimary: '#38232D', accent: '#a35a77', accentHover: '#85445e', onAccent: '#ffffff', complement: '#6e3b50', tint: '#D9A0B5' },
    dark: { primary: '#D9A0B5', primaryHover: '#e4b3c4', onPrimary: '#2a1a22', accent: '#D9A0B5', accentHover: '#ebc4d2', onAccent: '#0f1012', complement: '#efc9d6', tint: '#D9A0B5' } },
]

export type EnvironmentId = string
export type AccentId = string
export type Appearance = { environment: EnvironmentId; accent: AccentId }

export const DEFAULT_APPEARANCE: Appearance = { environment: 'neutral', accent: 'copper' }

// Ready-made pairs. A pair that is not one of these is Custom.
const PAIRS: [EnvironmentId, AccentId][] = [
  ['neutral', 'copper'],
  ['copper', 'espresso'],
  ['ivory', 'espresso'],
  ['fog', 'lavender'],
  ['teal', 'copper'],
  ['ocean', 'copper'],
  ['ocean', 'graphite'],
  ['sage', 'espresso'],
  ['sage', 'copper'],
  ['lavender', 'graphite'],
  ['rose', 'espresso'],
  ['graphite', 'rose']
]
export const PRESETS: Appearance[] = PAIRS.map(([environment, accent]) => ({ environment, accent }))

export const presetOf = (environment: EnvironmentId, accent: AccentId): Appearance | null => PRESETS.find((p) => p.environment === environment && p.accent === accent) ?? null

const nameOf = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id

// What a pair of colours is called, such as Fog + Lavender.
export const pairName = (environment: EnvironmentId, accent: AccentId) => `${nameOf(ENVIRONMENTS, environment)} + ${nameOf(ACCENTS, accent)}`

// The name of the theme: its preset, or Custom for a pair that is not one.
export const themeName = (environment: EnvironmentId, accent: AccentId) => (presetOf(environment, accent) ? pairName(environment, accent) : 'Custom')


/* =========================
   What was saved
   ========================= */

// A new installation follows the system. An earlier version saved only light or dark, and that is kept as the mode.
export function modeOf(saved: string | null, earlier: string | null): Mode {
  if (saved === 'system' || saved === 'light' || saved === 'dark') return saved
  return earlier === 'light' || earlier === 'dark' ? earlier : 'system'
}

export const environmentOf = (saved: string | null): EnvironmentId => (ENVIRONMENTS.some((e) => e.id === saved) ? saved! : DEFAULT_APPEARANCE.environment)
export const accentOf = (saved: string | null): AccentId => (ACCENTS.some((a) => a.id === saved) ? saved! : DEFAULT_APPEARANCE.accent)

export const resolveMode = (mode: Mode, systemIsDark: boolean): Resolved => (mode === 'system' ? (systemIsDark ? 'dark' : 'light') : mode)


/* =========================
   Colour variables
   ========================= */

const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

// The page's colour variables for a pair in a mode. The ones made from others are included, so they can be set on any part of the page and
// not only on the root.
export function variablesFor(environment: EnvironmentId, accent: AccentId, mode: Resolved): Record<string, string> {
  const e = (ENVIRONMENTS.find((x) => x.id === environment) ?? ENVIRONMENTS[0])[mode]
  const a = (ACCENTS.find((x) => x.id === accent) ?? ACCENTS[0])[mode]
  const dark = mode === 'dark'
  return {
    '--bg': e.page,
    '--surface': e.surface,
    '--surface-raised': e.raised,
    '--field': `color-mix(in srgb, ${e.raised} 50%, transparent)`,
    '--board-lane': e.lane,
    '--border': e.border,
    '--border-strong': e.borderStrong,
    '--node-border': e.node,
    '--control-edge': e.controlEdge,
    '--text': e.text,
    '--text-muted': e.muted,
    '--text-faint': e.faint,
    '--placeholder': e.placeholder,
    '--grid': e.grid,
    '--hover': e.hover,
    '--primary': a.primary,
    '--primary-hover': a.primaryHover,
    '--on-primary': a.onPrimary,
    '--accent': a.accent,
    '--accent-hover': a.accentHover,
    '--focus': a.accent,
    '--on-accent': a.onAccent,
    '--accent-soft': rgba(a.tint, dark ? 0.18 : 0.16),
    '--accent-ring': rgba(a.accent, dark ? 0.5 : 0.4),
    '--complement': a.complement,
    '--complement-soft': `color-mix(in srgb, ${a.complement} 8%, ${e.surface})`,
    '--complement-edge': `color-mix(in srgb, ${a.complement} 35%, ${e.surface})`,
    '--scrim': dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(33, 35, 38, 0.42)',
  }
}
