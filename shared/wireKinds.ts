/* =========================
   Kinds of wireframe part
   ========================= */

// The one table of what a part of a wireframe can be. The palette, the properties panel, the checks of a template and the guide for an AI are all
// made from it, so a kind added here is known to all of them. A kind is described by what it is called, where it is listed, whether other parts can
// go inside it, which properties it has, and how big and what it says when it is new. Every part also has events, a reference to a model element, a
// purpose note, and can be locked or hidden.

export const WIRE_CATEGORIES = ['Layout', 'Inputs', 'Data display', 'Navigation', 'Feedback'] as const
export type WireCategory = (typeof WIRE_CATEGORIES)[number]

export const WIRE_KINDS = [
  'screen', 'container', 'card', 'modal', 'divider',
  'input', 'textarea', 'dropdown', 'checkbox', 'radio', 'switch', 'button', 'link',
  'heading', 'text', 'image', 'avatar', 'list', 'table', 'chart',
  'navbar', 'menu', 'tabs', 'stepper',
  'alert', 'badge', 'progress',
] as const
export type WireKind = (typeof WIRE_KINDS)[number]

// The properties a kind has besides the ones every part has.
export const WIRE_FIELDS = ['text', 'items', 'required', 'disabled', 'checked', 'validation', 'device', 'layout'] as const
export type WireField = (typeof WIRE_FIELDS)[number]

export type WireMeta = {
  category: WireCategory
  label: string
  container?: true // Other parts can go inside it.
  fields: WireField[]
  text?: string // What a new one says.
  items?: string[] // The entries a new one has.
  width: number // The size a new one has, on the grid.
  height: number
}

const entries = (name: string) => [1, 2, 3].map((n) => `${name} ${n}`)

export const WIRE: Record<WireKind, WireMeta> = {
  screen: { category: 'Layout', label: 'Screen', container: true, fields: ['text', 'device', 'layout'], text: 'Screen', width: 1280, height: 800 },
  container: { category: 'Layout', label: 'Container', container: true, fields: ['text', 'layout'], width: 240, height: 120 },
  card: { category: 'Layout', label: 'Card', container: true, fields: ['text', 'layout'], width: 240, height: 140 },
  modal: { category: 'Layout', label: 'Modal', container: true, fields: ['text', 'layout'], text: 'Modal', width: 400, height: 240 },
  divider: { category: 'Layout', label: 'Divider', fields: [], width: 240, height: 20 },
  input: { category: 'Inputs', label: 'Input', fields: ['text', 'required', 'disabled', 'validation'], text: 'Input', width: 240, height: 40 },
  textarea: { category: 'Inputs', label: 'Textarea', fields: ['text', 'required', 'disabled', 'validation'], text: 'Textarea', width: 240, height: 80 },
  dropdown: { category: 'Inputs', label: 'Dropdown', fields: ['text', 'items', 'required', 'disabled'], text: 'Dropdown', items: entries('Option'), width: 240, height: 40 },
  checkbox: { category: 'Inputs', label: 'Checkbox', fields: ['text', 'checked', 'required', 'disabled'], text: 'Checkbox', width: 160, height: 30 },
  radio: { category: 'Inputs', label: 'Radio', fields: ['text', 'checked', 'disabled'], text: 'Option', width: 160, height: 30 },
  switch: { category: 'Inputs', label: 'Switch', fields: ['text', 'checked', 'disabled'], text: 'Switch', width: 160, height: 30 },
  button: { category: 'Inputs', label: 'Button', fields: ['text', 'disabled'], text: 'Button', width: 120, height: 40 },
  link: { category: 'Inputs', label: 'Link', fields: ['text'], text: 'Link', width: 80, height: 30 },
  heading: { category: 'Data display', label: 'Heading', fields: ['text'], text: 'Heading', width: 240, height: 40 },
  text: { category: 'Data display', label: 'Text', fields: ['text'], text: 'Text', width: 240, height: 30 },
  image: { category: 'Data display', label: 'Image', fields: ['text'], text: 'Image', width: 240, height: 160 },
  avatar: { category: 'Data display', label: 'Avatar', fields: ['text'], width: 60, height: 60 },
  list: { category: 'Data display', label: 'List', fields: ['items'], items: entries('Item'), width: 240, height: 100 },
  table: { category: 'Data display', label: 'Table', fields: ['items'], items: ['Name', 'Status', 'Date'], width: 400, height: 160 },
  chart: { category: 'Data display', label: 'Chart', fields: ['text'], text: 'Chart', width: 300, height: 180 },
  navbar: { category: 'Navigation', label: 'Navbar', container: true, fields: ['text', 'items'], text: 'Navigation', width: 640, height: 50 },
  menu: { category: 'Navigation', label: 'Menu', fields: ['items'], items: entries('Item'), width: 160, height: 120 },
  tabs: { category: 'Navigation', label: 'Tabs', fields: ['items'], items: entries('Tab'), width: 400, height: 50 },
  stepper: { category: 'Navigation', label: 'Stepper', fields: ['items'], items: entries('Step'), width: 400, height: 60 },
  alert: { category: 'Feedback', label: 'Alert', fields: ['text'], text: 'Alert', width: 400, height: 50 },
  badge: { category: 'Feedback', label: 'Badge', fields: ['text'], text: 'Badge', width: 60, height: 30 },
  progress: { category: 'Feedback', label: 'Progress', fields: ['text'], width: 240, height: 20 },
}

export const hasField = (kind: WireKind, field: WireField) => WIRE[kind].fields.includes(field)


/* =========================
   Screens, events and layout
   ========================= */

// The sizes of a screen, on the grid.
export const DEVICES = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 770, height: 1020 },
  mobile: { width: 390, height: 840 },
} as const
// A screen is one of these devices, or custom when it has a size of its own.
export type Device = keyof typeof DEVICES | 'custom'
export const DEVICE_NAMES: [Device, ...Device[]] = ['desktop', 'tablet', 'mobile', 'custom']
export const DEVICE_LABELS: Record<Device, string> = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile', custom: 'Custom' }

// The size a device starts with. A custom screen starts as a desktop.
export const sizeOf = (device: Device) => DEVICES[device === 'custom' ? 'desktop' : device]

// The device a size is: the one that has that size, or custom.
export const deviceOf = (width: number, height: number): Device =>
  (Object.keys(DEVICES) as (keyof typeof DEVICES)[]).find((d) => DEVICES[d].width === width && DEVICES[d].height === height) ?? 'custom'

export const WIRE_EVENTS = ['click', 'change', 'submit', 'load'] as const
// What an event does. A target is another part: a screen to go to, a modal to open or close, or a part to show or hide. A note says what happens when
// there is nothing in the wireframe to point at.
export const WIRE_ACTIONS = ['navigate', 'open', 'close', 'show', 'hide', 'submit', 'note'] as const
export const TARGET_ACTIONS: readonly string[] = ['navigate', 'open', 'close', 'show', 'hide']

export const LAYOUT_DIRECTIONS = ['column', 'row'] as const
export const LAYOUT_ALIGNS = ['start', 'center', 'end', 'stretch'] as const
export const LAYOUT_SIZES = ['fill', 'hug'] as const
