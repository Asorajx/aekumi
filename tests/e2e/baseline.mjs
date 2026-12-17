// Measures how good the editing of an architecture diagram is now, on diagrams that are made here, and fails when a count gets worse.
// Times are only reported, as they differ from one computer to the next. Run after a build. SHOW_WINDOWS=1 shows the window and slows the drags.
import Database from 'better-sqlite3'
import electronPath from 'electron'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron } from 'playwright-core'
import { countProblems, simplify } from './metrics.ts'

const show = !!process.env.SHOW_WINDOWS
if (!show) process.env.AEKUMI_HIDE_WINDOW = 'offscreen'


/* =========================
   Ceilings
   ========================= */

// The most of each problem there may be. Lower these when the app gets better.
const NONE = { boxOnBox: 0, boxesClose: 0, labelOnBox: 0, labelOnBend: 0, labelOnLabel: 0, lineThroughBox: 0, endOnCorner: 0 }
const CEILING = {
  opened: { ...NONE, shareAnEnd: 1, runTogether: 0, crossings: 18 },
  // The one name close to a bend here sits 8 units from the corner, and the drawn corner is rounded, so its points count as near.
  leftToRight: { ...NONE, labelOnBend: 1, shareAnEnd: 0, runTogether: 0, crossings: 2 },
  topToBottom: { ...NONE, shareAnEnd: 0, runTogether: 0, crossings: 1 },
  handOpened: { ...NONE, shareAnEnd: 1, runTogether: 0, crossings: 18 },
  handArranged: { ...NONE, labelOnBend: 1, shareAnEnd: 0, runTogether: 0, crossings: 2 },
  // Every box is picked, so each row and column is spread on its own and none lies on another. Lines between boxes put close together have
  // little room, so names stay near a bend.
  arrangedThenDistributed: { ...NONE, labelOnBend: 3, shareAnEnd: 0, runTogether: 0, crossings: 4 },
  distributedAll: { ...NONE, labelOnBend: 3, shareAnEnd: 0, runTogether: 1, crossings: 21 },
  distributedBoth: { ...NONE, labelOnBend: 3, shareAnEnd: 0, runTogether: 1, crossings: 21 },
  // Three boxes are picked and a fourth that is not lies between them, so it has to be kept clear of.
  distributedSome: { ...NONE, labelOnBend: 1, shareAnEnd: 1, runTogether: 0, crossings: 20 },
  // The picked boxes keep 40 units from the ones that are not, which moves them further and costs crossings.
  selectionArranged: { ...NONE, shareAnEnd: 0, runTogether: 0, crossings: 25 },
  // Use case diagrams have straight lines, which cannot go round a box, so a few lines still pass through one.
  useCaseOpened: { boxOnBox: 0, labelOnBox: 0, lineThroughBox: 1, crossings: 4, endsMeet: 0, endOnCorner: 0 },
  useCaseArranged: { boxOnBox: 0, boxesClose: 0, labelOnBox: 0, lineThroughBox: 0, crossings: 2, endsMeet: 0, endOnCorner: 0 },
  useCaseBigArranged: { boxOnBox: 0, boxesClose: 0, labelOnBox: 0, lineThroughBox: 4, crossings: 11, endsMeet: 0, endOnCorner: 0 },
  // Tidy moves no box and keeps every line clear of the boxes it does not join, so where boxes are crowded the crossings that are left come from where they sit.
  tidiedOpened: { ...NONE, shareAnEnd: 1, runTogether: 0, crossings: 13 },
  arrangedAndTidied: { ...NONE, shareAnEnd: 0, runTogether: 0, crossings: 2 },
  handTidied: { ...NONE, shareAnEnd: 0, runTogether: 0, crossings: 13 },
  // A name has no room between two boxes that were put almost touching, so two names are left on a box.
  afterDrag: { ...NONE, labelOnBox: 2, shareAnEnd: 0, runTogether: 0, crossings: 22 },
}


/* =========================
   The diagrams
   ========================= */

// A small diagram with boxes a little out of line, as a person leaves them, and two large ones in rows.
const NAMES = ['Web screen', 'Admin screen', 'Gateway', 'Accounts', 'Orders', 'Catalogue', 'Payments', 'Mailer', 'Search', 'Reports', 'Account store', 'Order store', 'Catalogue store', 'Payment provider']
const TYPES = ['screen', 'screen', 'component', 'component', 'component', 'component', 'component', 'component', 'component', 'component', 'datastore', 'datastore', 'datastore', 'external_system']
const PLACES = [[0, 0], [620, 20], [300, 140], [0, 300], [260, 330], [560, 290], [840, 310], [840, 120], [560, 480], [260, 620], [0, 500], [300, 480], [800, 520], [1100, 290]]
const LINKS = [
  [0, 2, 'signs in'], [1, 2, 'manages the catalogue'], [2, 3, 'checks who it is'], [2, 4, 'places orders'], [2, 5, 'reads products'], [4, 6, 'takes payment'],
  [4, 7, 'sends receipts'], [6, 13, 'charges the card'], [5, 8, 'keeps the index'], [9, 4, 'reads orders'], [9, 5, 'looks up products'], [3, 10, 'saves accounts'],
  [4, 11, 'saves orders'], [5, 12, 'saves products'], [3, 7, 'sends a reset link'], [8, 12, 'reads'], [1, 9, 'opens reports'], [6, 11, 'marks as paid'],
]

const PEOPLE = [['Customer', 0, 40], ['Clerk', 0, 300], ['Manager', 0, 560]]
const CASES = [['Browse items', 300, 0], ['Place order', 300, 110], ['Pay', 300, 220], ['Track order', 300, 330], ['Return item', 300, 440], ['Check stock', 300, 550], ['Run report', 300, 660], ['Sign in', 620, 120], ['Print receipt', 620, 260], ['Refund', 620, 420]]
const CASE_LINKS = [['Customer', 'Browse items', 'association', ''], ['Customer', 'Place order', 'association', ''], ['Customer', 'Track order', 'association', ''], ['Customer', 'Return item', 'association', ''], ['Clerk', 'Place order', 'association', ''], ['Clerk', 'Check stock', 'association', ''], ['Clerk', 'Refund', 'association', ''], ['Manager', 'Run report', 'association', ''], ['Manager', 'Check stock', 'association', ''], ['Place order', 'Sign in', 'include', 'include'], ['Place order', 'Pay', 'include', 'include'], ['Pay', 'Print receipt', 'extend', 'extend'], ['Return item', 'Refund', 'include', 'include'], ['Manager', 'Clerk', 'generalisation', '']]

// A larger use case diagram, with the same lines every time.
function bigUseCases() {
  let seed = 7
  const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const actors = Array.from({ length: 4 }, (_, i) => [`Actor ${i}`, 0, i * 160])
  const cases = Array.from({ length: 15 }, (_, i) => [`Case ${i}`, 300 + (i % 3) * 260, Math.floor(i / 3) * 110])
  const links = []
  for (const [name] of cases) links.push([actors[Math.floor(next() * 4)][0], name, 'association', ''])
  for (let i = 0; i < 4; i += 1) {
    const [a, b] = [Math.floor(next() * 15), Math.floor(next() * 15)]
    if (a !== b) links.push([cases[a][0], cases[b][0], i % 2 ? 'include' : 'extend', ''])
  }
  return { actors, cases, links }
}

function grid(prefix, count, columns) {
  const boxes = Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, type: 'component', name: `Part ${i}`, x: (i % columns) * 240, y: Math.floor(i / columns) * 160 }))
  const links = boxes.flatMap((_, i) => [(i + 1) % columns ? [i, i + 1] : null, i % 3 === 0 && i + columns + 1 < count ? [i, i + columns + 1] : null].filter(Boolean))
  return { boxes, links: links.filter(([, b]) => b < count).map(([a, b]) => [`${prefix}${a}`, `${prefix}${b}`, 'sends data']) }
}

async function makeProject(file) {
  const outfile = path.join('node_modules', '.cache', 'aekumi-baseline', 'project.mjs')
  await build({ entryPoints: ['backend/project.ts'], bundle: true, platform: 'node', format: 'esm', outfile, external: ['better-sqlite3', 'electron'], logLevel: 'error' })
  const { createProject } = await import(pathToFileURL(path.resolve(outfile)).href)
  createProject(file).close()
  const db = new Database(file)
  const element = db.prepare('INSERT INTO element (id, type, name, properties) VALUES (?, ?, ?, ?)')
  const relationship = db.prepare('INSERT INTO relationship (id, type, from_id, to_id, properties) VALUES (?, ?, ?, ?, ?)')
  const diagram = db.prepare('INSERT INTO diagram (id, type, name) VALUES (?, ?, ?)')
  const node = db.prepare('INSERT INTO diagram_node (diagram_id, element_id, x, y, width, height) VALUES (?, ?, ?, ?, ?, ?)')
  const look = db.prepare('INSERT INTO diagram_relationship (diagram_id, relationship_id, properties) VALUES (?, ?, ?)')
  const small = { boxes: NAMES.map((name, i) => ({ id: `s${i}`, type: TYPES[i], name, x: PLACES[i][0], y: PLACES[i][1] })), links: LINKS.map(([a, b, label]) => [`s${a}`, `s${b}`, label]) }
  const medium = grid('m', 100, 10)
  const large = grid('l', 300, 20)
  const big = bigUseCases()
  db.transaction(() => {
    db.prepare('DELETE FROM diagram').run()
    for (const set of [small, medium, large]) {
      for (const b of set.boxes) element.run(b.id, b.type, b.name, JSON.stringify({ technology: 'Service' }))
      for (const [from, to, label] of set.links) relationship.run(`${from}-${to}`, 'uses', from, to, JSON.stringify(label ? { label } : {}))
    }
    for (const [id, name, set] of [['small', 'Small', small], ['hand', 'Hand placed', small], ['medium', 'Medium', medium], ['large', 'Large', large]]) {
      diagram.run(id, 'architecture', name)
      for (const b of set.boxes) node.run(id, b.id, b.x, b.y, 160, 80)
    }
    for (const [id, name, people, cases, links] of [['cases', 'Use cases small', PEOPLE, CASES, CASE_LINKS], ['bigcases', 'Use cases big', big.actors, big.cases, big.links]]) {
      diagram.run(id, 'usecase', name)
      const key = (n) => `${id}-${n.replace(/ /g, '_')}`
      for (const [n, x, y] of people) { element.run(key(n), 'actor', n, '{}'); node.run(id, key(n), x, y, 80, 100) }
      for (const [n, x, y] of cases) { element.run(key(n), 'use_case', n, '{}'); node.run(id, key(n), x, y, 160, 80) }
      links.forEach(([a, b, type, label], i) => { relationship.run(`${id}-${i}`, type, key(a), key(b), JSON.stringify(label ? { label } : {})); look.run(id, `${id}-${i}`, id === 'cases' && i === 0 ? JSON.stringify({ elbow: true }) : '{}') })
    }
    // Things a person set by hand, to see what Arrange keeps.
    look.run('hand', 's0-s2', JSON.stringify({ fromAnchor: { side: 'bottom', offset: 0.25 } }))
    look.run('hand', 's2-s3', JSON.stringify({ elbowAt: 0.2 }))
    look.run('hand', 's2-s4', JSON.stringify({ labelAt: 0.8, labelWidth: 60 }))
  })()
  db.close()
}


/* =========================
   The app
   ========================= */

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'aekumi-baseline-'))
const file = path.join(folder, 'baseline.aekumi')
await makeProject(file)
const app = await _electron.launch({ executablePath: String(electronPath), args: ['.', file, `--user-data-dir=${path.join(folder, 'settings')}`] })
const page = await app.firstWindow()
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1400, 900))

const pause = (ms) => page.waitForTimeout(ms)
const say = async (text) => {
  if (!show) return
  await page.evaluate((t) => {
    let dot = document.getElementById('demo-dot')
    if (!dot) {
      dot = Object.assign(document.createElement('div'), { id: 'demo-dot' })
      dot.style.cssText = 'position:fixed;z-index:99999;width:18px;height:18px;margin:-9px;border-radius:50%;background:#d00a;border:2px solid #fff;pointer-events:none;left:-50px'
      const note = Object.assign(document.createElement('div'), { id: 'demo-note' })
      note.style.cssText = 'position:fixed;z-index:99999;left:50%;bottom:40px;transform:translateX(-50%);padding:8px 16px;background:#222;color:#fff;font-size:15px;border-radius:6px;pointer-events:none'
      document.body.append(dot, note)
      window.addEventListener('pointermove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px` }, true)
    }
    document.getElementById('demo-note').textContent = t
  }, text)
  await pause(1200)
}
const open = async (name, lines) => {
  const begun = Date.now()
  await page.locator('.sidebar').getByRole('button', { name, exact: true }).first().click()
  await page.waitForFunction((n) => document.querySelectorAll('.react-flow__edge-path').length === n, lines, { timeout: 60000 })
  const ms = Date.now() - begun
  await pause(600)
  await page.keyboard.press('Control+1')
  await pause(600)
  return ms
}

// What is drawn, in diagram units, so the zoom does not matter.
const drawing = async (hand = []) => {
  const found = await page.evaluate(() => {
    const view = document.querySelector('.react-flow__viewport')
    const { a: zoom } = new DOMMatrix(view.style.transform)
    const origin = view.getBoundingClientRect()
    const rect = (e) => {
      const r = e.getBoundingClientRect()
      return { x: (r.left - origin.left) / zoom, y: (r.top - origin.top) / zoom, width: r.width / zoom, height: r.height / zoom }
    }
    return {
      boxes: [...document.querySelectorAll('.react-flow__node')].map((n) => ({ id: n.dataset.id, ...rect(n) })),
      lines: [...document.querySelectorAll('.react-flow__edge')].map((e) => {
        const line = e.querySelector('.react-flow__edge-path')
        const length = line.getTotalLength()
        const points = Array.from({ length: Math.ceil(length / 2) + 1 }, (_, i) => line.getPointAtLength(Math.min(length, i * 2))).map((p) => ({ x: p.x, y: p.y }))
        const [, from, to] = e.getAttribute('aria-label').match(/Edge from (\S+) to (\S+)/)
        return { id: e.dataset.id, from, to, d: line.getAttribute('d'), points }
      }),
      labels: [...document.querySelectorAll('.line-label:not(.line-end-text)')].map((e) => ({ text: e.textContent.replace(/\n/g, ' '), ...rect(e) })),
    }
  })
  const lineOfText = (text) => `s${LINKS.find((l) => l[2] === text)?.[0]}-s${LINKS.find((l) => l[2] === text)?.[1]}`
  return {
    boxes: found.boxes,
    lines: found.lines.map((l) => ({ ...l, hand: hand.includes(l.id), points: simplify(l.points) })),
    labels: found.labels.map((l) => ({ ...l, line: lineOfText(l.text), hand: hand.includes(lineOfText(l.text)) })),
  }
}

const drag = async (from, dx, dy, finish) => {
  await page.mouse.move(from.x, from.y, { steps: show ? 20 : 1 })
  if (show) await pause(400)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: show ? 60 : 12 })
  await pause(200)
  const during = finish ? await finish() : null
  await page.mouse.up()
  await pause(400)
  return during
}
const box = (id) => page.locator(`.react-flow__node[data-id="${id}"]`)
const grip = async (id) => { const b = await box(id).boundingBox(); return { x: b.x + b.width / 2, y: b.y + 10 } }
const boundsOf = async (locator) => Object.fromEntries(Object.entries(await locator.boundingBox()).map(([k, v]) => [k, Math.round(v)]))
const placeOf = (id) => box(id).evaluate((n) => { const m = new DOMMatrix(n.style.transform); return { x: m.e, y: m.f } })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const undo = async () => { await page.getByRole('button', { name: 'Undo', exact: true }).click(); await pause(500) }
const clear = async () => { await page.keyboard.press('Escape'); await pause(200) }
const arrange = async (direction) => {
  await clear()
  await page.getByRole('button', { name: 'Arrange direction', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: direction }).or(page.getByRole('menuitem', { name: direction })).or(page.getByRole('menuitemradio', { name: direction })).first().click()
  await pause(900)
  await page.keyboard.press('Control+1')
  await pause(600)
}

const results = { counts: {}, facts: {}, times: {} }


/* =========================
   What is wrong with the drawing
   ========================= */

await open('Small', LINKS.length)
const shot = async (name) => process.env.SHOTS && page.locator('.react-flow').screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) })
await say('Counting problems as opened')
const asOpened = await drawing()
assert.equal(asOpened.labels.length, LINKS.length, 'every line name should be found')
results.counts.opened = countProblems(asOpened)
await shot('opened')
await say('Arrange, left to right')
await arrange('Left to right')
results.counts.leftToRight = countProblems(await drawing())
await shot('left-to-right')
await say('Arrange, top to bottom')
await arrange('Top to bottom')
results.counts.topToBottom = countProblems(await drawing())
await shot('top-to-bottom')
await undo()
await undo()
await say('Distribute the whole diagram, both ways')
await clear()
await page.keyboard.press('Control+a')
await pause(300)
const distributeAll = async (direction) => {
  await page.getByRole('button', { name: 'Distribute', exact: true }).click()
  await page.getByRole('menuitem', { name: direction }).first().click()
  await pause(700)
}
await distributeAll('Horizontally')
await distributeAll('Vertically')
results.counts.distributedAll = countProblems(await drawing())
await shot('distributed')
await undo()
await undo()
await say('Distribute both ways in one step')
await page.keyboard.press('Control+a')
await pause(300)
const beforeBoth = (await drawing()).boxes.map((b) => [b.id, Math.round(b.x), Math.round(b.y)])
await distributeAll('Both')
results.counts.distributedBoth = countProblems(await drawing())
await undo()
results.facts.distributeBothIsOneStep = same((await drawing()).boxes.map((b) => [b.id, Math.round(b.x), Math.round(b.y)]), beforeBoth)
await say('Arrange, top to bottom, and then distribute both ways')
await arrange('Top to bottom')
await page.keyboard.press('Control+a')
await pause(300)
await distributeAll('Both')
results.counts.arrangedThenDistributed = countProblems(await drawing())
await shot('arranged-then-distributed')
await undo()
await undo()
await say('Distribute three boxes, with a box that is not picked between them')
await clear()
for (const [i, id] of ['s3', 's4', 's6'].entries()) {
  if (i) await page.keyboard.down('Shift')
  await page.mouse.click((await grip(id)).x, (await grip(id)).y)
  if (i) await page.keyboard.up('Shift')
}
await distributeAll('Horizontally')
results.counts.distributedSome = countProblems(await drawing())
await shot('distributed-some')
await undo()
await say('Arrange Selection, beside boxes that are not picked')
await clear()
for (const [i, id] of ['s2', 's4', 's5', 's7'].entries()) {
  if (i) await page.keyboard.down('Shift')
  await page.mouse.click((await grip(id)).x, (await grip(id)).y)
  if (i) await page.keyboard.up('Shift')
}
await page.getByRole('button', { name: 'Arrange Selection', exact: true }).click()
await pause(900)
results.counts.selectionArranged = countProblems(await drawing())
await shot('selection-arranged')
await undo()


/* =========================
   Dragging and resizing
   ========================= */

await say('Dragging a box')
const before = await drawing()
const started = await placeOf('s4')
const shown = await drag(await grip('s4'), 90, -55, async () => ({ place: await placeOf('s4'), drawing: await drawing() }))
const kept = await placeOf('s4')
results.facts.boxStaysAsShown = same(shown.place, kept)
results.facts.boxOnGrid = kept.x % 10 === 0 && kept.y % 10 === 0
const away = before.lines.filter((l) => l.from !== 's4' && l.to !== 's4')
results.facts.otherLinesChangedWhileDragging = away.filter((l) => shown.drawing.lines.find((x) => x.id === l.id)?.d !== l.d).length
results.facts.otherNamesMovedWhileDragging = before.labels.filter((l) => away.some((a) => a.id === l.line))
  .filter((l) => { const now = shown.drawing.labels.find((x) => x.text === l.text); return Math.hypot(now.x - l.x, now.y - l.y) > 2 }).length
results.counts.afterDrag = countProblems(await drawing())
await shot('after-drag')
await undo()
results.facts.oneUndoForADrag = same(await placeOf('s4'), started)

await say('Escape while dragging')
await drag(await grip('s4'), 120, 40, () => page.keyboard.press('Escape'))
results.facts.escapeCancelsADrag = same(await placeOf('s4'), started)

await say('Lining up with another box')
// To within a few units of level with the box at s3.
const zoom = await page.locator('.react-flow__viewport').evaluate((v) => new DOMMatrix(v.style.transform).a)
results.facts.guidesShown = await drag(await grip('s4'), 0, ((await placeOf('s3')).y + 4 - started.y) * zoom, () => page.locator('.guide-line').count())
await undo()

await say('Being pulled into line when zoomed out')
for (let i = 0; i < 2; i += 1) await page.keyboard.press('Control+-')
await pause(600)
const small = await page.locator('.react-flow__viewport').evaluate((v) => new DOMMatrix(v.style.transform).a)
// The pointer is moved down a pixel at a time, less than a grid step each, until the box jumps two steps, which only being pulled can do.
const hold = await grip('s4')
await page.mouse.move(hold.x, hold.y)
await page.mouse.down()
let pulled = await placeOf('s4')
results.facts.pulledIntoLine = false
for (let y = hold.y + 1; y < hold.y + 200 && !results.facts.pulledIntoLine; y += 1) {
  await page.mouse.move(hold.x, y)
  await pause(20)
  const now = await placeOf('s4')
  results.facts.pulledIntoLine = y > hold.y + 10 && now.y - pulled.y >= 20
  pulled = now
}
await page.mouse.up()
await pause(400)
results.facts.pulledBoxStaysAsShown = same(pulled, await placeOf('s4'))
await undo()
await page.keyboard.press('Control+1')
await pause(600)

await say('Resizing a box')
await clear()
await page.mouse.click((await grip('s9')).x, (await grip('s9')).y)
const corner = page.locator('.react-flow__node[data-id="s9"] .react-flow__resize-control.handle.bottom.right')
results.facts.resizeHandlePixels = (await boundsOf(corner)).width
const cornerAt = await boundsOf(corner)
const sized = await drag({ x: cornerAt.x + cornerAt.width / 2, y: cornerAt.y + cornerAt.height / 2 }, 70, 40, () => boundsOf(box('s9')))
results.facts.sizeStaysAsShown = same(sized, await boundsOf(box('s9')))
await undo()


/* =========================
   Lines
   ========================= */

await say('Picking a line')
await clear()
const onLine = await page.locator('.react-flow__edge[data-id="s9-s4"] .react-flow__edge-path').evaluate((line) => {
  const p = line.getPointAtLength(line.getTotalLength() * 0.2).matrixTransform(line.getScreenCTM())
  return { x: p.x, y: p.y }
})
await page.mouse.click(onLine.x, onLine.y)
await pause(400)
results.facts.lineEndHandlePixels = (await page.locator('.line-end-handle').count()) ? (await boundsOf(page.locator('.line-end-handle').first())).width : 0
results.facts.bendHandles = await page.locator('.elbow-segment').count()
await say('Adding a bend to the line')
const bendSpot = () => page.locator('.bend-handle:not(.add)').evaluateAll((all) => all.map((h) => (h.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(-2)))
const lineShape = () => page.locator('.react-flow__edge[data-id="s9-s4"] .react-flow__edge-path').getAttribute('d')
results.facts.bendAddHandles = await page.locator('.bend-handle.add').count()
const shapeBefore = await lineShape()
const addHandle = await boundsOf(page.locator('.bend-handle.add').first())
const addAt = { x: addHandle.x + addHandle.width / 2, y: addHandle.y + addHandle.height / 2 }
const bending = await drag(addAt, 60, -30, async () => ({ shape: await lineShape(), spots: await bendSpot() }))
const bentShape = await lineShape()
results.facts.bendMakesLine = bending.spots.length === 1 && bending.shape !== shapeBefore
results.facts.bendStaysAsShown = same(bending.spots, await bendSpot()) && bending.shape === bentShape
results.facts.bendOnGrid = bending.spots.every(([x, y]) => x % 10 === 0 && y % 10 === 0)
await pause(1100) // Changes to one line within a second are one step.
await page.locator('.bend-handle:not(.add)').first().dblclick()
await pause(400)
results.facts.bendDoubleClickRemoves = (await bendSpot()).length === 0 && (await lineShape()) === shapeBefore
results.facts.bendDoubleClickNoNameBox = (await page.locator('.line-name-edit').count()) === 0
await undo()
// With both boxes moved together the bends go with them: the line keeps its size and moves a step.
const sizeOfLine = () => page.locator('.react-flow__edge[data-id="s9-s4"] .react-flow__edge-path').evaluate((e) => { const b = e.getBBox(); return [b.x, b.width] })
const wasAt = await sizeOfLine()
await clear()
await page.mouse.click((await grip('s9')).x, (await grip('s9')).y)
await page.keyboard.down('Shift')
await page.mouse.click((await grip('s4')).x, (await grip('s4')).y)
await page.keyboard.up('Shift')
await page.keyboard.press('ArrowRight')
await pause(400)
const nowAt = await sizeOfLine()
results.facts.bendsGoWithBoxes = Math.abs(nowAt[0] - wasAt[0] - 10) < 0.5 && Math.abs(nowAt[1] - wasAt[1]) < 0.5
await undo()
await undo()
results.facts.bendOneUndo = (await lineShape()) === shapeBefore && (await bendSpot()).length === 0
await clear()
await page.mouse.click(onLine.x, onLine.y)
await pause(300)
await drag(addAt, 60, -30, () => page.keyboard.press('Escape'))
results.facts.bendEscapeCancels = (await lineShape()) === shapeBefore && (await bendSpot()).length === 0
await clear()
await page.mouse.click(onLine.x, onLine.y)
await pause(300)
await say('Right-click on a line')
await page.mouse.click(onLine.x, onLine.y, { button: 'right' })
await pause(400)
results.facts.lineHasAMenu = (await page.locator('[role="menu"]').count()) > 0
await clear()
await say('Double-click on a line, to type its name')
await page.mouse.dblclick(onLine.x, onLine.y)
await pause(400)
results.facts.lineNameTypedInPlace = await page.evaluate(() => !!document.activeElement?.closest('.react-flow input, .react-flow textarea, .react-flow [contenteditable]'))
await page.keyboard.type('ab')
await page.keyboard.press('Backspace')
await pause(300)
results.facts.backspaceKeepsLine = (await page.locator('.react-flow__edge[data-id="s9-s4"]').count()) === 1
await page.getByRole('textbox', { name: 'Edit name', exact: true }).press('Escape') // Leaves the name as it was.
await pause(300)
results.facts.escapeLeavesName = (await page.locator('.line-name-edit').count()) === 0
await clear()
await page.mouse.move(20, 20)

await say('Hovering a box to draw a line')
await box('s7').hover()
await pause(300)
const dots = page.locator('.react-flow__node[data-id="s7"] .react-flow__handle')
results.facts.connectionDotPixels = (await boundsOf(dots.first())).width
results.facts.connectionDotsPerBox = await dots.count()


/* =========================
   The canvas
   ========================= */

const viewNow = () => page.locator('.react-flow__viewport').getAttribute('style')
await say('Zooming with the wheel')
const at = await grip('s5')
await page.mouse.move(at.x, at.y)
await page.mouse.wheel(0, -240)
await pause(500)
const zoomed = await grip('s5')
results.facts.zoomKeepsThePointerPlacePixels = Math.round(Math.hypot(zoomed.x - at.x, zoomed.y - at.y))
await page.keyboard.press('Control+1')
await pause(500)

await say('Dragging a box to the edge of the canvas')
const canvas = await page.locator('.react-flow').boundingBox()
const from = await grip('s13')
const still = await viewNow()
results.facts.canvasScrollsAtTheEdge = await drag(from, canvas.x + canvas.width - 5 - from.x, 0, async () => { await pause(600); return (await viewNow()) !== still })
await undo()
await page.keyboard.press('Control+1')
await pause(500)


/* =========================
   Picking and keys
   ========================= */

const picked = () => page.locator('.react-flow__node.selected').count()
await say('Drawing a box round several boxes')
await clear()
const first = await box('s0').boundingBox()
const last = await box('s4').boundingBox()
await drag({ x: first.x - 15, y: first.y - 15 }, last.x + last.width + 10 - first.x + 15, last.y + last.height + 10 - first.y + 15)
results.facts.boxesPickedByDrawingRoundThem = await picked()
await say('Arrow key nudges what is picked')
const whereWas = await placeOf('s0')
await page.keyboard.press('ArrowRight')
await pause(300)
results.facts.arrowKeyMoves = (await placeOf('s0')).x - whereWas.x
await undo()
await say('Ctrl+G, to group')
const pickAgain = async () => {
  await clear()
  await drag({ x: first.x - 15, y: first.y - 15 }, last.x + last.width + 10 - first.x + 15, last.y + last.height + 10 - first.y + 15)
  await pause(300)
}
await pickAgain()
const inGroup = await picked()
await page.keyboard.press('Control+g')
await pause(400)
results.facts.ctrlGGroups = (await page.getByRole('button', { name: 'Ungroup', exact: true }).count()) === 1
await clear()
await box('s0').click()
await pause(300)
results.facts.groupPicksTogether = inGroup > 1 && (await picked()) === inGroup
await say('Dragging a group')
const g0 = await placeOf('s0')
const g1 = await placeOf('s2')
await drag(await grip('s0'), 60, 40)
const m0 = await placeOf('s0')
const m1 = await placeOf('s2')
results.facts.groupMovesTogether = m0.x !== g0.x && m0.x - g0.x === m1.x - g1.x && m0.y - g0.y === m1.y - g1.y
await undo()
await say('Ungroup and Group with the buttons')
await page.getByRole('button', { name: 'Ungroup', exact: true }).click()
await pause(300)
await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }) // The button has the focus, so Escape would not reach the canvas.
await pause(200)
await box('s0').click()
await pause(300)
results.facts.ungroupFrees = (await picked()) === 1
await pickAgain()
await page.getByRole('button', { name: 'Group', exact: true }).click()
await pause(300)
results.facts.groupButtonWorks = (await page.getByRole('button', { name: 'Ungroup', exact: true }).count()) === 1
await clear()
await say('Right-click on a box')
await clear()
const menuAt = await grip('s2')
await page.mouse.click(menuAt.x, menuAt.y, { button: 'right' })
await pause(300)
results.facts.boxMenu = await page.locator('[role="menu"] [role^="menuitem"]').allInnerTexts()
await clear()


/* =========================
   What Arrange keeps
   ========================= */

await clear()
await say('Arrange on a diagram with things set by hand')
await open('Hand placed', LINKS.length)
const hand = ['s0-s2', 's2-s3', 's2-s4']
results.counts.handOpened = countProblems(await drawing(hand))
await arrange('Left to right')
results.counts.handArranged = countProblems(await drawing(hand))
await undo()


/* =========================
   Tidy
   ========================= */

const tidy = async () => {
  await clear()
  await page.getByRole('button', { name: 'Arrange direction', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Tidy lines only' }).click()
  await pause(100)
  await page.waitForFunction(() => !document.querySelector('[aria-label="Arrange direction"]').disabled, null, { timeout: 120000 })
  await pause(600)
}
const shapes = async () => JSON.stringify((await drawing()).lines.map((l) => [l.id, l.d]).sort())
const places = async () => JSON.stringify((await drawing()).boxes.map((b) => [b.id, Math.round(b.x), Math.round(b.y)]).sort())

await say('Tidy a diagram as it was left')
await open('Small', LINKS.length)
const leftAs = await shapes()
const leftPlaces = await places()
await tidy()
results.counts.tidiedOpened = countProblems(await drawing())
results.facts.tidyMovesNoBox = (await places()) === leftPlaces
await shot('tidied')
const tidiedAs = await shapes()
await tidy()
results.facts.tidyAgainChangesNothing = (await shapes()) === tidiedAs
await undo()
results.facts.tidyIsOneUndo = (await shapes()) === leftAs
await page.keyboard.press('Control+y')
await pause(500)
results.facts.tidyRedoIsOneStep = (await shapes()) === tidiedAs
await undo()

await say('Arrange also tidies, in one step')
await open('Small', LINKS.length)
const beforeArrange = await shapes()
const placesBeforeArrange = await places()
await arrange('Left to right')
results.counts.arrangedAndTidied = countProblems(await drawing())
results.facts.arrangeChangedBoxesAndLines = (await places()) !== placesBeforeArrange && (await shapes()) !== beforeArrange
await undo()
results.facts.arrangeWithTidyIsOneUndo = (await places()) === placesBeforeArrange && (await shapes()) === beforeArrange

await say('Tidy a diagram with things set by hand')
await open('Hand placed', LINKS.length)
const handLines = async () => Object.fromEntries((await drawing(hand)).lines.map((l) => [l.id, l.d]))
const handBefore = await handLines()
await tidy()
const handAfter = await handLines()
results.counts.handTidied = countProblems(await drawing(hand))
results.facts.tidyKeepsHandBend = handAfter['s2-s3'] === handBefore['s2-s3']
results.facts.tidyKeepsHandName = handAfter['s2-s4'] === handBefore['s2-s4']
results.facts.tidyKeepsHandEnd = handAfter['s0-s2'].split(/[ L]/)[0] === handBefore['s0-s2'].split(/[ L]/)[0]
results.facts.tidyChangedHandDiagram = JSON.stringify(handAfter) !== JSON.stringify(handBefore)
await undo()


/* =========================
   Large diagrams
   ========================= */

for (const [name, key, lines] of [['Small', 'boxes14', LINKS.length], ['Medium', 'boxes100', grid('m', 100, 10).links.length], ['Large', 'boxes300', grid('l', 300, 20).links.length]]) {
  await say(`Timing ${name.toLowerCase()} diagram`)
  const openMs = await open(name, lines)
  assert.equal(await page.locator('.line-label').count(), lines, 'every line should have its name')
  await page.evaluate(() => {
    window.frames_ = []
    let last = performance.now()
    const tick = (now) => { window.frames_.push(now - last); last = now; window.ticking = requestAnimationFrame(tick) }
    window.ticking = requestAnimationFrame(tick)
  })
  const id = { boxes14: 's4', boxes100: 'm55', boxes300: 'l150' }[key]
  if (key === 'boxes100') {
    // A box in a row of evenly spaced boxes, dragged a little to the side, is pulled back to the middle and the equal gaps are marked.
    const home = await placeOf(id)
    // A few pixels on the screen, which is near enough to be pulled back.
    results.facts.equalGapsShown = (await drag(await grip(id), 5, 0, () => page.locator('.gap-mark').count())) >= 2
    results.facts.equalGapKeepsPlace = same(await placeOf(id), home)
  }
  const start = await grip(id)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const begun = Date.now()
  for (let i = 1; i <= 30; i += 1) await page.mouse.move(start.x + i * 3, start.y + i)
  const moveMs = Math.round((Date.now() - begun) / 30)
  await pause(100)
  await page.mouse.up()
  const frames = await page.evaluate(() => { cancelAnimationFrame(window.ticking); return window.frames_.sort((a, b) => a - b) })
  results.times[key] = { openMs, perMoveMs: moveMs, worstFrameMs: Math.round(frames.at(-1) ?? 0) }
  await undo()
}

// How long Tidy takes on a large diagram, and whether the screen keeps drawing while it works.
for (const [name, key, lines] of [['Medium', 'boxes100', grid('m', 100, 10).links.length], ['Large', 'boxes300', grid('l', 300, 20).links.length]]) {
  await say(`Tidy on the ${name.toLowerCase()} diagram`)
  await open(name, lines)
  await page.evaluate(() => {
    window.frames_ = []
    let last = performance.now()
    const tick = (now) => { window.frames_.push(now - last); last = now; window.ticking = requestAnimationFrame(tick) }
    window.ticking = requestAnimationFrame(tick)
  })
  const begun = Date.now()
  await tidy()
  const tidyMs = Date.now() - begun - 700
  const frames = await page.evaluate(() => { cancelAnimationFrame(window.ticking); return window.frames_.sort((a, b) => a - b) })
  results.times[`tidy${key}`] = { tidyMs, worstFrameMs: Math.round(frames.at(-1) ?? 0) }
  // Nothing was changed, and so there is nothing to undo, when the message says so.
  if ((await page.getByText('Nothing to tidy.').count()) === 0) await undo()
}


/* =========================
   Use case diagrams
   ========================= */

for (const [name, id, links, ceilingKey] of [['Use cases small', 'cases', CASE_LINKS, 'useCaseArranged'], ['Use cases big', 'bigcases', bigUseCases().links, 'useCaseBigArranged']]) {
  await open(name, links.length)
  const useCaseDrawing = async () => {
    const found = await drawing()
    const byText = Object.fromEntries(links.map((l, i) => [l[3], `${id}-${i}`]))
    return { ...found, labels: found.labels.map((l) => ({ ...l, line: byText[l.text] ?? '?' })) }
  }
  const places = async () => JSON.stringify((await useCaseDrawing()).boxes.map((b) => [b.id, Math.round(b.x), Math.round(b.y)]).sort())
  await say(`${name}: as opened`)
  const opened = await useCaseDrawing()
  // The first line of the small diagram was set to bend at right angles by hand, and every other line is straight to begin with.
  const straight = (d) => d.lines.filter((l) => l.id !== 'cases-0').every((l) => !/[HVQ]/.test(l.d))
  results.facts[`${id}LinesStraight`] = straight(opened)
  if (id === 'cases') results.counts.useCaseOpened = countProblems(opened)
  const first = await places()
  await say(`${name}: Arrange Diagram`)
  await clear()
  await page.getByRole('button', { name: 'Arrange Diagram', exact: true }).click()
  await pause(900)
  await page.keyboard.press('Control+1')
  await pause(600)
  const arranged = await useCaseDrawing()
  results.counts[ceilingKey] = countProblems(arranged)
  results.facts[`${id}LinesStraight`] &&= straight(arranged)
  await shot(`${id}-arranged`)
  const arrangedAt = await places()
  await undo()
  results.facts[`${id}ArrangeUndoRedo`] = (await places()) === first
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await pause(500)
  results.facts[`${id}ArrangeUndoRedo`] &&= (await places()) === arrangedAt
  await say(`${name}: dragging one box`)
  const target = (await useCaseDrawing()).boxes[1].id
  const others = JSON.stringify((await useCaseDrawing()).boxes.filter((b) => b.id !== target).map((b) => [b.id, Math.round(b.x), Math.round(b.y)]).sort())
  await drag(await grip(target), 90, -40)
  results.facts[`${id}DragMovesOnlyThatBox`] = JSON.stringify((await useCaseDrawing()).boxes.filter((b) => b.id !== target).map((b) => [b.id, Math.round(b.x), Math.round(b.y)]).sort()) === others
  results.facts[`${id}LinesStraight`] &&= straight(await useCaseDrawing())
  await undo()
  await undo()
}

await app.close()


/* =========================
   What Arrange kept of the hand-set lines
   ========================= */

const db = new Database(file, { readonly: true })
const db2 = new Database(file, { readonly: true })
const looks = Object.fromEntries(db.prepare("SELECT relationship_id, properties FROM diagram_relationship WHERE diagram_id = 'hand'").all().map((r) => [r.relationship_id, JSON.parse(r.properties)]))
const handElbow = JSON.parse(db.prepare("SELECT properties FROM diagram_relationship WHERE diagram_id = 'cases' AND relationship_id = 'cases-0'").get().properties)
db.close()
const grouped = db2.prepare('SELECT COUNT(DISTINCT group_id) AS groups, COUNT(*) AS boxes FROM diagram_node WHERE group_id IS NOT NULL').get()
db2.close()
results.facts.casesHandElbowKept = handElbow.elbow === true
results.facts.groupIsStored = grouped.groups === 1 && grouped.boxes >= 2
results.facts.arrangeKeepsHandPlacedEnd = !!looks['s0-s2']?.fromAnchor
results.facts.arrangeKeepsHandPlacedBend = looks['s2-s3']?.elbowAt === 0.2
results.facts.arrangeKeepsHandPlacedName = looks['s2-s4']?.labelAt === 0.8
fs.rmSync(folder, { recursive: true, force: true })

console.log(JSON.stringify(results, null, 2))
const worse = Object.entries(CEILING).flatMap(([state, limits]) => Object.entries(limits).filter(([what, most]) => results.counts[state][what] > most).map(([what, most]) => `${state}.${what} is ${results.counts[state][what]}, at most ${most}`))
assert.deepEqual(worse, [], 'the drawing got worse')
for (const fact of ['boxStaysAsShown', 'boxOnGrid', 'oneUndoForADrag', 'escapeCancelsADrag', 'sizeStaysAsShown', 'arrangeKeepsHandPlacedBend', 'arrangeKeepsHandPlacedName', 'arrangeKeepsHandPlacedEnd', 'pulledIntoLine', 'pulledBoxStaysAsShown', 'bendMakesLine', 'bendStaysAsShown', 'bendOnGrid', 'bendOneUndo', 'bendEscapeCancels', 'bendsGoWithBoxes', 'bendDoubleClickRemoves', 'bendDoubleClickNoNameBox', 'equalGapsShown', 'equalGapKeepsPlace', 'groupPicksTogether', 'groupMovesTogether', 'ungroupFrees', 'groupButtonWorks', 'groupIsStored', 'ctrlGGroups', 'distributeBothIsOneStep', 'casesLinesStraight', 'casesHandElbowKept', 'bigcasesLinesStraight', 'casesArrangeUndoRedo', 'bigcasesArrangeUndoRedo', 'casesDragMovesOnlyThatBox', 'bigcasesDragMovesOnlyThatBox', 'lineHasAMenu', 'lineNameTypedInPlace', 'backspaceKeepsLine', 'escapeLeavesName', 'tidyMovesNoBox', 'tidyAgainChangesNothing', 'tidyIsOneUndo', 'tidyRedoIsOneStep', 'tidyKeepsHandBend', 'tidyKeepsHandName', 'tidyKeepsHandEnd', 'arrangeChangedBoxesAndLines', 'arrangeWithTidyIsOneUndo', 'tidyChangedHandDiagram']) assert.equal(results.facts[fact], true, fact)
console.log('baseline passed')
