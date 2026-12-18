import { allowedRelationshipTypes, canPlaceInDiagram } from './relationshipRules'
import { ARCH_TYPES, USE_CASE_TYPES } from './schema'
import type { ElementType } from './schema'
import { TEMPLATE_FORMAT } from './template'
import { WIRE, WIRE_ACTIONS, WIRE_CATEGORIES, WIRE_EVENTS, WIRE_KINDS } from './wireKinds'


/* =========================
   The guide to templates
   ========================= */

// A short guide to give to any AI with a description of a system, so what it writes can be pasted into Aekumi. The kinds of line and of diagram come
// from the rules the template is checked by, so the guide cannot say anything the checks do not.

const ELEMENT_TYPES: ElementType[] = ['class', ...ARCH_TYPES, ...USE_CASE_TYPES]

// "system, container -> datastore: uses": the kinds of element that can have a line, and the kinds it can go to. Kinds with the same lines are together.
function lineRules() {
  const groups = new Map<string, string[]>()
  for (const from of ELEMENT_TYPES) {
    const targets = new Map<string, string[]>()
    for (const to of ELEMENT_TYPES) {
      const types = allowedRelationshipTypes(from, to).join(', ')
      if (types) targets.set(types, [...(targets.get(types) ?? []), to])
    }
    for (const [types, tos] of targets) groups.set(`${tos.join(', ')}: ${types}`, [...(groups.get(`${tos.join(', ')}: ${types}`) ?? []), from])
  }
  return [...groups].map(([rule, froms]) => `- ${froms.join(', ')} -> ${rule}`).join('\n')
}

// The diagrams of the models, and those of wireframes, are described by a section each, so a guide holds only what is asked for.
const MODEL_DIAGRAMS = ['class', 'architecture', 'usecase', 'sequence'] as const

const diagramRules = () => MODEL_DIAGRAMS.map((d) => `- ${d}: ${ELEMENT_TYPES.filter((t) => canPlaceInDiagram(d, t)).join(', ')}${d === 'sequence' ? '' : ' (and notes)'}`).join('\n')

// A small template that is right, with new things and changes to things that are there. It is checked by the tests, so it never goes out of date.
export const EXAMPLE = {
  format: TEMPLATE_FORMAT,
  version: 1,
  elements: [
    {
      key: 'customer', id: 'a1b2c3d4', type: 'class', name: 'Customer', description: 'Someone who buys',
      properties: {
        attributes: [{ id: 'e5f6a7b8', name: 'email', type: 'string' }, { name: 'phone', type: 'string' }],
        operations: [{ id: 'c9d0e1f2', name: 'placeOrder', params: 'items: Item[]', type: 'Order' }],
      },
    },
    { key: 'invoice', type: 'class', name: 'Invoice', properties: { stereotype: 'entity', attributes: [{ name: 'total', type: 'number' }], operations: [{ name: 'send', params: '', type: 'void' }] } },
    { key: 'clerk', type: 'actor', name: 'Shop clerk' },
  ],
  relationships: [
    { id: '0a1b2c3d', type: 'association', from: 'customer', to: 'f0e1d2c3', label: 'places orders', fromMultiplicity: '1', toMultiplicity: '0..*' },
    { type: 'association', from: 'customer', to: 'invoice', label: 'is billed', fromMultiplicity: '1', toMultiplicity: '0..*' },
  ],
  diagrams: [
    { type: 'class', name: 'Billing', elements: ['customer', 'invoice'], notes: [{ text: 'Invoices are never deleted', style: 'note' }] },
    { type: 'sequence', name: 'Send an invoice', lifelines: ['clerk', 'invoice'], messages: [{ from: 'clerk', to: 'invoice', kind: 'call', text: 'send(): void' }, { from: 'invoice', to: 'clerk', kind: 'return', text: 'sent' }] },
  ],
}

// A template of a wireframe: two screens, a button that goes to the second one, and a reference to a class that is there.
export const WIRE_EXAMPLE = {
  format: TEMPLATE_FORMAT,
  version: 2,
  elements: [],
  relationships: [],
  diagrams: [
    {
      type: 'wireframe', name: 'Shop', parts: [
        {
          kind: 'screen', text: 'Home', device: 'desktop', parts: [
            { kind: 'navbar', text: 'Shop', items: ['Home', 'Cart'] },
            { kind: 'card', text: 'Offer', layout: { direction: 'column', gap: 20 }, parts: [
              { kind: 'heading', text: 'Summer sale' },
              { kind: 'input', text: 'Email', required: true, validation: 'A valid email', ref: 'a1b2c3d4' },
              { kind: 'button', text: 'Buy', events: [{ on: 'click', do: 'navigate', target: 'cart_screen' }], note: 'Goes to the cart' },
            ] },
          ],
        },
        { key: 'cart_screen', kind: 'screen', text: 'Cart', device: 'mobile' },
      ],
    },
  ],
}

// Each example is shown with its items on one line, so it is short and still easy to read.
const exampleText = (example: { format: string; version: number; elements: unknown[]; relationships: unknown[]; diagrams: unknown[] }) => {
  const list = (items: unknown[]) => (items.length === 0 ? '[]' : `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`)
  return `{\n  "format": "${example.format}",\n  "version": ${example.version},\n  "elements": ${list(example.elements)},\n  "relationships": ${list(example.relationships)},\n  "diagrams": ${list(example.diagrams)}\n}`
}

// "Layout: screen*, container*, ...": the kinds of part, and what each has besides what every part has. A * is a part that other parts can be inside.
const partKinds = () =>
  WIRE_CATEGORIES.map((c) => `- ${c}: ${WIRE_KINDS.filter((k) => WIRE[k].category === c).map((k) => `${k}${WIRE[k].container ? '*' : ''} (${WIRE[k].fields.join(', ') || 'nothing more'})`).join(', ')}`).join('\n')

export type GuideKind = 'all' | 'model' | 'wireframe'

const common = (kind: GuideKind) => `# Aekumi template guide

Reply with one JSON object in this format, and nothing else. To change something copied out of Aekumi, edit that text and keep its ids.

## Format
- "format": "${TEMPLATE_FORMAT}", "version": ${kind === 'model' ? '1' : '2'}${kind === 'all' ? ' (1 when there is no wireframe)' : ''}, then "elements", "relationships" and "diagrams", each a list.
- * is required in every item you include, even when you only change another field of it. Other fields can be left out, and empty lists are fine.
- Fields that are not listed are refused.

## Ids and keys
- An item copied out of Aekumi has an "id". Keep it exactly. An item with an id is changed, not added.
- Only items that already exist have an id. A new item must not have one: Aekumi gives it an id when the template is imported, so never make one up.
- "key" is a short name for an item in the template, for other items to refer to it.

## Changing what is there
- A field that is left out is not changed. A field set to "" is cleared. Leave out what does not change.
- Nothing is deleted because it is missing.
`

const modelSection = () => `
## Elements, lines and diagrams
- element: "type"*, "name"*, "key", "id", "description", "properties". Types: ${ELEMENT_TYPES.join(', ')}.
  - class properties: "stereotype", "attributes" [{"id", "name"*, "type"*, "visibility"}], "operations" [{"id", "name"*, "params"*, "type"*, "visibility"}], and "hideAttributes", "hideOperations" (true or false), "derivedFrom" (leave as copied). A visibility is public, private, protected or package.
  - other building blocks: "properties": {"technology"}. Actors, use cases and boundaries have no properties.
- relationship: "type"*, "from"*, "to"*, "id", "label", "fromRole", "toRole", "fromMultiplicity", "toMultiplicity".
- diagram: "type"* (${MODEL_DIAGRAMS.join(', ')}), "name"*, "id", then
  - other than sequence: "elements" [keys] and "notes" [{"id", "text"*, "style": "note" or "text"}]
  - sequence: "lifelines" [keys] and "messages" [{"id", "from"*, "to"*, "kind"*: "call", "async" or "return", "text"*}]
- Positions are never given: Aekumi arranges new boxes.
- Lines, diagrams and messages refer to an element by its key, so an element they use must be in the template, with its "id", "type" and "name". Or refer to it by its id and leave it out.
- A class keeps its members that are not mentioned. The type of an element, the type and ends of a line, and the ends and order of messages that are there cannot change. Their text, and a message's kind, can.
- A new message has no id and goes at the end. On a diagram that has an id, list only the elements to add. Nothing is removed from it, and new boxes go below what is on it.

## Lines (from -> to)
${lineRules()}
Association, aggregation, composition and dependency can also join a class to itself.

## What is on each diagram
${diagramRules()}
The text of a call is the operation as it is declared in the class that receives it, such as "send(): void", or just its name when the class has only one with that name. A new use case diagram puts its use cases in its system boundary.

## Example
The ids below are only for illustration. Never reuse them, and never copy an id into anything new.
${exampleText(EXAMPLE)}
`

const wireSection = () => `
## Wireframes
- diagram: "type": "wireframe", "name"*, "id", "parts" [part], "notes" [{"id", "text"*, "style": "note" or "text"}]. The parts at the top are screens, and the parts of a screen are inside it, in the order they are drawn.
- part: "kind"*, "key", "id", "text", "items" [text], "required", "disabled", "checked" (true or false), "validation", "device" (desktop, tablet, mobile or custom, on a screen), "layout" (null takes the layout away), "events", "ref", "note", "locked", "fixed", "hidden", "x", "y", "width", "height", and "parts" [part] for the parts inside it.
- Kinds, and what each has besides the fields every part has. A * can have parts inside it:
${partKinds()}
- Put each part inside the part it belongs to: a screen holds cards, forms and bars, and a card holds inputs and buttons. A screen is never inside another part.
- Leave out "x", "y", "width" and "height", and Aekumi lays the parts out: one under the other inside the part they are in, with a gap and padding, and each part grows to hold what is in it, except a screen, which keeps the size of its device. "layout" {"direction"*: "column" or "row", "gap", "padding", "align": "start", "center", "end" or "stretch", "width" and "height": "fill" or "hug"} says how a part lays out the parts in it. A place is relative to the part it is inside, and is only for a part that must be somewhere particular.
- "events" [{"on"*: ${WIRE_EVENTS.join(', ')}, "do"*: ${WIRE_ACTIONS.join(', ')}, "target", "note"}]. navigate goes to a screen, open and close need a modal, and show and hide any part. A target is the "key" of a part in the template, on any wireframe, or the "id" of one that is there. Give a "key" to every part that is a target. A key is the same for the whole template, and is not an element's key. "note" says in words what happens.
- "ref" is the key or the id of an element of the model, such as a class or a screen. It points at the element and does not define it, so never repeat the element. "note" says what a part is for.
- A part that is there cannot change its kind or move into another part. Parts you leave out are kept. A part that is there grows to hold parts you add to it, unless you give it a "width" or "height" or set "fixed" to true.

## Example
The id below is only for illustration.
${exampleText(WIRE_EXAMPLE)}
`

// The guide for what is asked for: one kind of diagram, or all, with the same first part. Each part is complete without the other.
export const templateGuide = (kind: GuideKind = 'all') => common(kind) + (kind === 'wireframe' ? '' : modelSection()) + (kind === 'model' ? '' : wireSection())
