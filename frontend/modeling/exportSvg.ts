import { EXPORT_LIMITS } from '../../shared/exportImage'
import { escapeXml, lengthOf, paint, parseColour, SvgWriter } from '../../shared/svgWriter'


/* =========================
   What is left out, and what is not understood
   ========================= */

// Something on the page that the export cannot draw. It is never left out without a word: the export stops and says so.
export class Unsupported extends Error {
  what: string[]

  constructor(what: string[]) {
    super(`Cannot export: ${what.join(', ')}`)
    this.what = what
  }
}

// The parts of a diagram that are only for editing it: the dots and arrows that start a line, the resize points, the grips and toolbar of a
// picked line, the handles of a picked message, bar, lifeline or fragment, and the areas that only take clicks.
const EDITING = [
  '.react-flow__handle', '.react-flow__resize-control', '.react-flow__edge-interaction', '.react-flow__node-suggested',
  '.line-toolbar', '.line-end-handle', '.line-name-handle', '.bend-handle', '.gap-mark', '.group-frame', '.elbow-segment', '.refusal-tip', '.boundary-frame',
  '.seq-hit', '.seq-fragment-else-hit', '.seq-handle', '.seq-words-handle', '.seq-words-frame', '.seq-end', '.seq-ghost', '.seq-size', '.seq-frame',
].join(', ')

// What is picked, pointed at or chosen is not a part of the diagram.
const STATES = ['selected', 'hovering', 'chosen']

const PAD = 20
const GRAPHICS = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan'])
const TEXT = new Set(['text', 'tspan'])
const KEEP = new Set(['d', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'transform', 'viewBox', 'refX', 'refY', 'markerWidth', 'markerHeight', 'markerUnits', 'orient', 'marker-start', 'marker-end', 'marker-mid', 'id', 'dx', 'dy'])
const NOT_DRAWN = ['IMG', 'CANVAS', 'VIDEO', 'IFRAME', 'OBJECT', 'EMBED', 'INPUT', 'TEXTAREA', 'SELECT']

type Drawn = { svg: string; width: number; height: number; items: number }


/* =========================
   The diagram as SVG
   ========================= */

// Turns the diagram that is on the page into a plain SVG: rectangles, ellipses, lines, paths, polygons and text, with the colours written onto
// each. Nothing in it needs the style sheet, so it looks the same in another program. It is always light, and what is picked is not in it.
// It reads the page and changes nothing, but it must run at once, in the step of the click that started it, so that nothing is pointed at.
export function diagramToSvg(flow: HTMLElement, maxItems = EXPORT_LIMITS.maxItems): Drawn | null {
  const viewport = flow.querySelector<HTMLElement>('.react-flow__viewport')
  if (!viewport) return null

  // The page is made plain while it is read, and put back as it was: the classes that show what is picked, the app's colours, and the
  // changes of style over time, which would be read half way.
  const marked = [...flow.querySelectorAll('.selected, .hovering, .chosen')].map((el) => [el, STATES.filter((s) => el.classList.contains(s))] as const)
  marked.forEach(([el, names]) => el.classList.remove(...names))
  const root = document.documentElement
  const theme = root.dataset.theme
  const colours = root.style.cssText // The environment and accent that were picked in Settings.
  delete root.dataset.theme
  root.style.cssText = ''
  const still = document.head.appendChild(document.createElement('style'))
  still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }'
  try {
    return draw(flow, viewport, maxItems)
  } finally {
    still.remove()
    if (theme) root.dataset.theme = theme
    root.style.cssText = colours
    marked.forEach(([el, names]) => el.classList.add(...names))
  }
}

function draw(flow: HTMLElement, viewport: HTMLElement, maxItems: number): Drawn | null {
  const frame = flow.getBoundingClientRect()
  const m = new DOMMatrix(getComputedStyle(viewport).transform)
  const zoom = m.a
  // Places and lengths on the page are in pixels of the screen. In the file they are in units of the diagram.
  const X = (v: number) => (v - frame.left - m.e) / zoom
  const Y = (v: number) => (v - frame.top - m.f) / zoom
  const L = (v: number) => v / zoom

  const out = new SvgWriter(maxItems)
  const unsupported = new Set<string>()
  const measure = document.createElement('canvas').getContext('2d')!

  const hidden = (cs: CSSStyleDeclaration) => cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0
  const name = (el: Element) => (typeof el.className === 'string' && el.className) || el.tagName.toLowerCase()

  // Text, one line at a time, from where each character is drawn. Text in one element that is split in pieces is one piece of text.
  const drawText = (nodes: Text[], parent: Element) => {
    if (!nodes.some((t) => t.data.trim())) return
    const cs = getComputedStyle(parent)
    const range = document.createRange()
    const lines: { text: string; left: number; right: number; top: number; height: number }[] = []
    let current: (typeof lines)[number] | null = null
    for (const node of nodes) {
      for (let i = 0; i < node.data.length; i++) {
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const rect = [...range.getClientRects()].find((r) => r.width > 0 || r.height > 0)
        if (!rect || (rect.width === 0 && /\s/.test(node.data[i]))) continue
        if (!current || rect.top > current.top + current.height * 0.6) {
          current = { text: '', left: rect.left, right: rect.right, top: rect.top, height: rect.height }
          lines.push(current)
        }
        current.text += node.data[i]
        current.right = Math.max(current.right, rect.right)
      }
    }
    measure.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const font = measure.measureText('Mg')
    const upper = cs.textTransform === 'uppercase'
    const family = cs.fontFamily.replace(/"/g, "'")
    const spacing = parseFloat(cs.letterSpacing)
    for (const line of lines) {
      const text = (upper ? line.text.toUpperCase() : line.text).replace(/\s+$/, '')
      if (!text) continue
      const ascent = font.fontBoundingBoxAscent
      const baseline = line.top + (line.height - (ascent + font.fontBoundingBoxDescent)) / 2 + ascent
      out.text(
        X(line.left), Y(baseline), text,
        ` font-family="${escapeXml(family)}" font-size="${+L(parseFloat(cs.fontSize)).toFixed(2)}" font-weight="${cs.fontWeight}"` +
          (cs.fontStyle !== 'normal' ? ` font-style="${cs.fontStyle}"` : '') +
          paint('fill', cs.color) +
          (spacing ? ` letter-spacing="${+L(spacing).toFixed(2)}"` : ''),
      )
      out.grow(X(line.left), Y(line.top), L(line.right - line.left), L(line.height))
    }
  }

  // A box with a fill or a border. A rounded one is a rectangle with rounded corners, and one with 50% is an ellipse.
  const dash = (style: string, w: number) => (style === 'dashed' ? ` stroke-dasharray="${+(w * 3).toFixed(2)} ${+(w * 2).toFixed(2)}"` : style === 'dotted' ? ` stroke-dasharray="${w} ${w}"` : '')
  const drawBox = (el: Element, cs: CSSStyleDeclaration) => {
    if (cs.backgroundImage !== 'none') unsupported.add(`background image on ${name(el)}`)
    if (cs.boxShadow !== 'none') unsupported.add(`shadow on ${name(el)}`)
    const bg = parseColour(cs.backgroundColor)
    const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((s) => ({
      width: parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 0,
      style: cs.getPropertyValue(`border-${s.toLowerCase()}-style`),
      colour: cs.getPropertyValue(`border-${s.toLowerCase()}-color`),
    }))
    const has = sides.map((s) => s.width > 0 && s.style !== 'none' && !!parseColour(s.colour))
    if (!bg && !has.some(Boolean)) return
    const r = el.getBoundingClientRect()
    const x = X(r.left), y = Y(r.top), w = L(r.width), h = L(r.height)
    const uniform = has.every(Boolean) && sides.every((s) => s.width === sides[0].width && s.style === sides[0].style && s.colour === sides[0].colour)
    const radius = cs.borderTopLeftRadius
    const round = radius.endsWith('%') && parseFloat(radius) >= 50
    const sw = uniform ? L(sides[0].width) : 0
    const fill = bg ? paint('fill', cs.backgroundColor) : ' fill="none"'
    const stroke = uniform ? `${paint('stroke', sides[0].colour)} stroke-width="${+sw.toFixed(2)}"${dash(sides[0].style, +sw.toFixed(2))}` : ''
    if (round) out.ellipse(x + w / 2, y + h / 2, w / 2 - sw / 2, h / 2 - sw / 2, fill + stroke)
    else {
      // A corner can be rounded more across than down, as a datastore is, written as two sizes such as "50% 12px".
      const [across, down = across] = radius.split(' ')
      const size = (v: string, of: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * of : L(parseFloat(v) || 0))
      out.rect(x + sw / 2, y + sw / 2, w - sw, h - sw, fill + stroke, size(across, w), size(down, h))
    }
    out.grow(x, y, w, h)
    if (uniform) return
    // Borders that are not the same all round, such as the dashed line between attributes and operations, are drawn one side at a time.
    const ends = [[x, y, x + w, y], [x + w, y, x + w, y + h], [x, y + h, x + w, y + h], [x, y, x, y + h]]
    sides.forEach((s, i) => {
      if (!has[i]) return
      const t = L(s.width)
      const [x1, y1, x2, y2] = ends[i]
      const dx = i === 3 ? t / 2 : i === 1 ? -t / 2 : 0
      const dy = i === 0 ? t / 2 : i === 2 ? -t / 2 : 0
      out.line(x1 + dx, y1 + dy, x2 + dx, y2 + dy, `${paint('stroke', s.colour)} stroke-width="${+t.toFixed(2)}"${dash(s.style, +t.toFixed(2))}`)
    })
  }

  // The folded corner of a note is drawn by the style sheet with clip paths, so it is drawn here as the two shapes it is.
  const drawNote = (el: Element) => {
    const r = el.getBoundingClientRect()
    const x = X(r.left), y = Y(r.top), w = L(r.width), h = L(r.height)
    const fold = parseFloat(getComputedStyle(el).getPropertyValue('--note-fold')) || 16
    const shape = el.querySelector('.note-shape')!
    const edge = paint('stroke', getComputedStyle(shape).backgroundColor) + ' stroke-width="1" stroke-linejoin="round"'
    out.polygon([[x + 0.5, y + 0.5], [x + w - fold, y + 0.5], [x + w - 0.5, y + fold], [x + w - 0.5, y + h - 0.5], [x + 0.5, y + h - 0.5]], paint('fill', getComputedStyle(shape, '::before').backgroundColor) + edge)
    out.polygon([[x + w - fold, y + 0.5], [x + w - fold, y + fold], [x + w - 0.5, y + fold]], paint('fill', getComputedStyle(el, '::after').backgroundColor) + edge)
  }

  // SVG that is already on the page: the lines, the actor, the sequence diagram. What the style sheet gives each part is written onto it.
  let copied = 0
  const svgOf = (el: Element): string => {
    if (el.matches(EDITING)) return ''
    const tag = el.tagName
    const cs = getComputedStyle(el)
    const inDefs = !!el.closest('defs, marker')
    if (!inDefs && tag !== 'defs' && hidden(cs)) return ''
    if (tag === 'foreignObject') {
      unsupported.add('foreignObject in a picture')
      return ''
    }
    let attrs = ''
    for (const a of el.attributes) if (KEEP.has(a.name)) attrs += ` ${a.name}="${escapeXml(a.value)}"`
    if (GRAPHICS.has(tag)) {
      const stroked = !!parseColour(cs.stroke)
      if (tag !== 'line') attrs += paint('fill', cs.fill)
      if (stroked) {
        attrs += paint('stroke', cs.stroke) + ` stroke-width="${lengthOf(cs.strokeWidth)}"`
        if (cs.strokeDasharray !== 'none') attrs += ` stroke-dasharray="${lengthOf(cs.strokeDasharray)}"`
        if (cs.strokeLinecap !== 'butt') attrs += ` stroke-linecap="${cs.strokeLinecap}"`
        if (cs.strokeLinejoin !== 'miter') attrs += ` stroke-linejoin="${cs.strokeLinejoin}"`
        if (cs.strokeOpacity !== '1') attrs += ` stroke-opacity="${cs.strokeOpacity}"`
      }
      if (cs.fillOpacity !== '1' && tag !== 'line') attrs += ` fill-opacity="${cs.fillOpacity}"`
      if (cs.opacity !== '1') attrs += ` opacity="${cs.opacity}"`
      if (TEXT.has(tag)) {
        attrs += ` font-family="${escapeXml(cs.fontFamily.replace(/"/g, "'"))}" font-size="${lengthOf(cs.fontSize)}" font-weight="${cs.fontWeight}"`
        if (cs.fontStyle !== 'normal') attrs += ` font-style="${cs.fontStyle}"`
        if (cs.getPropertyValue('text-anchor') !== 'start') attrs += ` text-anchor="${cs.getPropertyValue('text-anchor')}"`
        if (cs.getPropertyValue('dominant-baseline') !== 'auto') attrs += ` dominant-baseline="${cs.getPropertyValue('dominant-baseline')}"`
        if (cs.letterSpacing !== 'normal') attrs += ` letter-spacing="${lengthOf(cs.letterSpacing)}"`
      }
      if (!inDefs) {
        copied++
        const r = el.getBoundingClientRect()
        if (r.width || r.height) out.grow(X(r.left), Y(r.top), L(r.width), L(r.height), 2)
      }
    }
    if (TEXT.has(tag)) {
      const inner = [...el.childNodes].map((c) => (c.nodeType === 3 ? escapeXml((c as Text).data) : c.nodeType === 1 ? svgOf(c as Element) : '')).join('')
      return `<${tag}${attrs} xml:space="preserve">${inner}</${tag}>`
    }
    const kids = [...el.children].map(svgOf).join('')
    if (!kids && tag === 'g') return ''
    return kids ? `<${tag}${attrs}>${kids}</${tag}>` : `<${tag}${attrs}/>`
  }
  const drawSvg = (svg: Element) => {
    copied = 0
    const kids = [...svg.children].map(svgOf).join('')
    if (!kids) return
    const r = svg.getBoundingClientRect()
    // The lines are drawn in the units of the diagram. Other pictures are placed where they are, in a box of their own.
    const markup = svg.matches('.react-flow__edges > svg')
      ? kids
      : `<svg x="${+X(r.left).toFixed(2)}" y="${+Y(r.top).toFixed(2)}" width="${+L(r.width).toFixed(2)}" height="${+L(r.height).toFixed(2)}"${svg.getAttribute('viewBox') ? ` viewBox="${svg.getAttribute('viewBox')}"` : ''} overflow="visible">${kids}</svg>`
    out.copy(markup, Math.max(copied, 1))
  }

  // HTML boxes, in the order they are drawn on the page.
  const walk = (el: Element) => {
    if (el.matches(EDITING)) return
    const cs = getComputedStyle(el)
    if (hidden(cs)) return
    if (el.tagName.toLowerCase() === 'svg') return drawSvg(el)
    if (el.matches('.note-node.note')) {
      drawNote(el)
      el.querySelectorAll('.note-text').forEach(walk)
      return
    }
    // A text box has no border: the dashed line is only there to show where an empty one is while it is edited.
    if (!el.matches('.note-node.text')) drawBox(el, cs)
    if (cs.display === 'list-item' && cs.listStyleType !== 'none') unsupported.add(`list marker on ${el.tagName.toLowerCase()}`)
    if (cs.clipPath !== 'none') unsupported.add(`clip path on ${name(el)}`)
    if (cs.textDecorationLine !== 'none') unsupported.add(`text decoration on ${name(el)}`)
    if (cs.borderImageSource !== 'none') unsupported.add(`border image on ${name(el)}`)
    if (NOT_DRAWN.includes(el.tagName)) unsupported.add(`<${el.tagName.toLowerCase()}>`)
    for (const pseudo of ['::before', '::after']) {
      const p = getComputedStyle(el, pseudo)
      if (p.content !== 'none' && p.content !== 'normal' && p.display !== 'none' && !el.matches('.note-text')) unsupported.add(`${pseudo} content on ${name(el)}`)
    }
    let run: Text[] = []
    const flush = () => {
      drawText(run, el)
      run = []
    }
    for (const child of el.childNodes) {
      if (child.nodeType === 3) run.push(child as Text)
      else if (child.nodeType === 1) {
        flush()
        walk(child as Element)
      }
    }
    flush()
  }

  // A system boundary is behind the lines, then come the lines, then the other nodes, then the text on the lines. A picked node is raised on
  // the page, so what is behind is told by what it is.
  const nodes = [...viewport.querySelectorAll('.react-flow__nodes > .react-flow__node')].filter((n) => !n.matches(EDITING))
  const behind = (n: Element) => n.matches('.react-flow__node-boundary')
  const content = (n: Element) => {
    if (!hidden(getComputedStyle(n))) [...n.children].forEach(walk)
  }
  nodes.filter(behind).forEach(content)
  viewport.querySelectorAll('.react-flow__edges > svg').forEach(drawSvg)
  nodes.filter((n) => !behind(n)).forEach(content)
  viewport.querySelectorAll('.react-flow__edgelabel-renderer > *').forEach(walk)

  if (unsupported.size) throw new Unsupported([...unsupported])
  return out.document(PAD)
}
