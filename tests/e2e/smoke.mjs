// Creates a project, edits it, closes the app, reopens it and checks the data survived.
import Database from 'better-sqlite3'
import { _electron } from 'playwright-core'
import electronPath from 'electron'
import { check as assert, runSections, section, startup } from './runner.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Test windows are drawn off the screen, so running the tests never takes over the screen, and their animations still run, which they do not in a hidden
// window. Set SHOW_WINDOWS=1 to watch them, or AEKUMI_HIDE_WINDOW=1 to hide them.
if (!process.env.SHOW_WINDOWS && !process.env.AEKUMI_HIDE_WINDOW) process.env.AEKUMI_HIDE_WINDOW = 'offscreen'

// Every window that is opened has the times it lost the focus written down, because a right-click menu closes when that happens, and a
// test that runs while the window is not in front can fail for that reason alone. The apps that are open are kept, so a section that stops
// part-way does not leave one behind.
const openApps = new Set()
const openApp = _electron.launch.bind(_electron)
_electron.launch = async (options) => {
  const begun = Date.now()
  const started = await openApp(options)
  openApps.add(started)
  started.on('close', () => openApps.delete(started))
  await started.evaluate(({ app }) => {
    globalThis.lostFocus = []
    app.on('browser-window-blur', () => globalThis.lostFocus.push(Date.now()))
  })
  // Nothing has been chosen yet in a new settings folder, so the panel is open and the board has no sidebar. The tests are written for the panel
  // closed and the board with its sidebar, so that is chosen first. The layout from nothing chosen is checked by the shell section.
  if (options.args.includes(settingsFlag)) {
    const first = await started.firstWindow()
    if (await first.evaluate(() => localStorage.getItem('aekumi.layout') === null)) {
      await first.evaluate(() => {
        localStorage.setItem('aekumi.layout', JSON.stringify({ version: 1, sides: { left: { panels: ['diagrams'], width: 216, visible: true }, right: { panels: ['palette', 'properties'], width: 272, visible: false } } }))
        localStorage.setItem('aekumi.boardSidebarOpen', 'on')
      })
      await first.reload()
    }
  }
  startup.count++
  startup.ms += Date.now() - begun
  return started
}

// Says what the window was like: whether it has the focus and is visible now, and when it lost the focus, if it did.
const describeWindow = async () => {
  try {
    const now = await page.evaluate(() => `window focused: ${document.hasFocus()}, visibility: ${document.visibilityState}`)
    const lost = await app.evaluate(() => globalThis.lostFocus.map((time) => Date.now() - time))
    return `${now}, lost the focus ${lost.length} times${lost.length ? `, the last ${(lost.at(-1) / 1000).toFixed(1)} seconds ago` : ''}`
  } catch {
    return 'window state unknown'
  }
}

// Keeps checking for up to three seconds, so a test never reads the screen before it has caught up.
const eventually = async (check, message) => {
  for (let i = 0; i < 30; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.fail(`${message} (${await describeWindow()})`)
}

// What a section works in. Each has a folder for its files and a settings folder of its own, made before it runs.
let file = ''
let settingsDir = ''
let settingsFlag = ''
const before = () => {
  file = path.join(os.tmpdir(), `aekumi-smoke-${Date.now()}.aekumi`)
  settingsDir = path.join(os.tmpdir(), `aekumi-settings-${Date.now()}`)
  settingsFlag = `--user-data-dir=${settingsDir}`
}
// Closes what a section left open.
const after = async () => {
  await Promise.all([...openApps].map((open) => Promise.race([open.close().catch(() => {}), new Promise((done) => setTimeout(done, 5000))])))
  openApps.clear()
}
const launch = async () => {
  const app = await _electron.launch({ executablePath: String(electronPath), args: ['.', file, settingsFlag] })
  return { app, page: await app.firstWindow() }
}

let app, page


/* =========================
   Helpers
   ========================= */

// Diagrams are added from the + in the sidebar, and everything else from the Add button's menu.
const addDiagramFromMenu = async (label) => {
  await page.getByRole('button', { name: 'Add diagram' }).click()
  await page.getByRole('menuitem', { name: label }).click()
}
const addFromMenu = async (label) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: label, exact: true }).click()
}

// The menus are behind the logo: open it, then choose File, Edit or View.
// What the right-click menu that is open shows, top to bottom: each item's name, and '-' for a line between groups.
const menuShape = () => page.locator('.context-menu').last().evaluate((menu) => [...menu.children].map((li) => (li.classList.contains('menu-separator') ? '-' : li.querySelector('.menu-text > span').textContent)))
const menuShortcut = (name) => page.locator('.context-menu').last().locator('.menu-item', { has: page.locator('.menu-text > span', { hasText: new RegExp(`^${name}$`) }) }).locator('.menu-shortcut').textContent()
// Every menu is in groups with a line between them, and none starts or ends with a line or has two together.
const assertGroups = (shape, label) => {
  assert.notEqual(shape[0], '-', `${label}: should not start with a line`)
  assert.notEqual(shape.at(-1), '-', `${label}: should not end with a line`)
  assert.ok(shape.every((item, i) => item !== '-' || shape[i - 1] !== '-'), `${label}: should not have two lines together`)
}
const openMenu = async (name) => {
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('menuitem', { name }).click()
}
// Deleting from the model or a diagram asks first. This answers the question and returns its text.
const confirmDelete = async (button = 'Delete') => {
  const dialog = page.locator('.dialog')
  await dialog.waitFor()
  const text = await dialog.innerText()
  if (button === 'Delete') assert.equal(await dialog.getByRole('button', { name: 'Delete', exact: true }).evaluate((el) => el.classList.contains('button-danger-solid')), true, 'the Delete button should be red')
  await dialog.getByRole('button', { name: button, exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  return text
}
const menuClick = (id) => app.evaluate(({ Menu }, id) => Menu.getApplicationMenu().getMenuItemById(id).click(), id)
// Picks a mode in Settings (System, Light or Dark) and goes back to the project.
const setMode = async (name) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance', exact: true }).click()
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: 'Back to project' }).click()
  await page.mouse.move(700, 500) // Away from the menus, which open under the pointer.
}

// The view commands: zoom in, zoom out, actual size, fit to window and zoom to selection. Each one is tried on its own, from a view
// where it has something to do, by its keys and by its View menu item, so a command that does nothing is noticed.
const viewStyle = () => page.locator('.react-flow__viewport').getAttribute('style')
const viewScale = async () => Number((await viewStyle()).match(/scale\(([\d.]+)\)/)[1])
const VIEW_COMMANDS = { zoomIn: ['Control+=', 'Zoom in'], zoomOut: ['Control+-', 'Zoom out'], actualSize: ['Control+0', 'Actual size'], fit: ['Control+1', 'Fit to window'], selection: ['Control+2', 'Zoom to selection'] }
const runView = async (command, via) => {
  if (via === 'keys') await page.keyboard.press(VIEW_COMMANDS[command][0])
  else {
    await openMenu('View')
    await page.getByRole('menuitem', { name: new RegExp(`^${VIEW_COMMANDS[command][1]}`) }).click()
  }
  // The view moves when the next frame is drawn, which a window that is not on screen can be slow to do.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}
const assertViewCommands = async (name, { content, pick, picked, projectFile }) => {
  const before = fs.readFileSync(projectFile)
  const errors = []
  const onError = (e) => errors.push(e.message)
  page.on('pageerror', onError)
  for (const via of ['keys', 'menu']) {
    const label = `${name} by ${via}`
    await runView('actualSize', via)
    assert.equal(await viewScale(), 1, `${label}: actual size should show the diagram at 100%`)
    await runView('zoomIn', via)
    const zoomedIn = await viewScale()
    assert.ok(zoomedIn > 1, `${label}: zoom in should zoom in, but the zoom is ${zoomedIn}`)
    await runView('zoomOut', via)
    assert.ok((await viewScale()) < zoomedIn, `${label}: zoom out should zoom out`)
    await runView('actualSize', via)
    await runView('zoomOut', via)
    assert.ok((await viewScale()) < 1, `${label}: zoom out from 100% should go below 100%`)
    // Fit, from a view that is zoomed in too far to see everything. What is drawn is all inside the pane afterwards.
    for (let i = 0; i < 5; i++) await runView('zoomIn', via)
    const zoomedFar = await viewScale()
    await runView('fit', via)
    const fitScale = await viewScale()
    assert.ok(fitScale < zoomedFar, `${label}: fit should zoom out from ${zoomedFar}, but the zoom is ${fitScale}`)
    const pane = await page.locator('.react-flow__pane').boundingBox()
    for (let i = 0; i < (await content.count()); i++) {
      const box = await content.nth(i).boundingBox()
      assert.ok(box.x >= pane.x - 2 && box.y >= pane.y - 2 && box.x + box.width <= pane.x + pane.width + 2 && box.y + box.height <= pane.y + pane.height + 2, `${label}: fit should bring all of the diagram into view`)
    }
    // With nothing picked, zoom to selection is the same as fit.
    await page.keyboard.press('Escape')
    const fitStyle = await viewStyle()
    await runView('selection', via)
    assert.equal(await viewStyle(), fitStyle, `${label}: zoom to selection with nothing picked should fit the diagram`)
    // With something picked, it zooms in on it and puts it in the middle.
    await pick()
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await runView('selection', via)
    assert.ok((await viewScale()) > fitScale, `${label}: zoom to selection should zoom in on what is picked`)
    const box = await picked().boundingBox()
    const middle = await page.locator('.react-flow__pane').boundingBox()
    assert.ok(Math.abs(box.x + box.width / 2 - (middle.x + middle.width / 2)) < 60 && Math.abs(box.y + box.height / 2 - (middle.y + middle.height / 2)) < 120, `${label}: what is picked should be in the middle of the view`)
    await page.keyboard.press('Escape')
  }
  // The zoom has limits: down to 20% and up to 200%.
  await runView('actualSize', 'keys')
  for (let i = 0; i < 30; i++) await page.keyboard.press('Control+-')
  assert.ok(Math.abs((await viewScale()) - 0.2) < 0.001, `${name}: the zoom should stop at 20%, but it is ${await viewScale()}`)
  for (let i = 0; i < 40; i++) await page.keyboard.press('Control+=')
  assert.ok(Math.abs((await viewScale()) - 2) < 0.001, `${name}: the zoom should stop at 200%, but it is ${await viewScale()}`)
  // The wheel zooms around the pointer: what is under it stays under it.
  await runView('fit', 'keys')
  const target = await content.first().boundingBox()
  const aim = { x: target.x + target.width / 2, y: target.y + target.height / 2 }
  const scaleBefore = await viewScale()
  await page.mouse.move(aim.x, aim.y)
  await page.mouse.wheel(0, -240)
  await page.waitForTimeout(300)
  assert.ok((await viewScale()) > scaleBefore, `${name}: the wheel should zoom in`)
  const after = await content.first().boundingBox()
  assert.ok(Math.abs(after.x + after.width / 2 - aim.x) < 4 && Math.abs(after.y + after.height / 2 - aim.y) < 4, `${name}: the wheel should zoom around the pointer`)
  await runView('fit', 'keys')
  // Looking at the diagram is not editing it: the project file is the same, and no error came up.
  await page.waitForTimeout(300)
  assert.equal(Buffer.compare(fs.readFileSync(projectFile), before), 0, `${name}: zooming should not change the project`)
  page.off('pageerror', onError)
  assert.deepEqual(errors, [], `${name}: zooming should not cause an error`)
}

// A diagram with nothing in it can be zoomed and fitted without an error, and the view stays a real place and zoom.
const assertEmptyView = async (name) => {
  const errors = []
  const onError = (e) => errors.push(e.message)
  page.on('pageerror', onError)
  for (const key of ['Control+1', 'Control+2', 'Control+=', 'Control+-', 'Control+0', 'Control+1']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(100)
    assert.match(await viewStyle(), /^transform: translate\(-?[\d.]+px, -?[\d.]+px\) scale\([\d.]+\);$/, `${name}: ${key} should leave a real view`)
  }
  page.off('pageerror', onError)
  assert.deepEqual(errors, [], `${name}: zooming should not cause an error`)
}

const nodeOf = (name) => page.locator('.react-flow__node').filter({ hasText: name })

// Drags in small steps, which React Flow needs to notice the movement.
const centre = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const dragTo = async (from, to) => {
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }) // A selected box has no dots to start from, so nothing is selected.
  const a = await centre(from)
  const b = await centre(to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 15 })
  await page.mouse.up()
}

// A box that is dragged moves a whole number of steps, never a fraction, and is picked by the press that starts the drag.
const STEP = 10
const assertSteppedDrag = async (locator, name) => {
  const place = () => locator.evaluate((e) => (e.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(0, 2))
  const [x0, y0] = await place()
  const start = await centre(locator)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 37, start.y + 23, { steps: 12 })
  const [mx, my] = await place()
  await page.mouse.up()
  const [x1, y1] = await place()
  for (const v of [mx, my, x1, y1]) assert.equal(v % STEP, 0, `${name} should stay on the grid, but is at ${v}`)
  assert.ok(x1 !== x0 && y1 !== y0, `${name} should have moved`)
  await eventually(async () => (await locator.locator('.arrow').first().evaluate((e) => getComputedStyle(e).opacity)) === '1', `${name} should show its arrows once picked`)
  await page.locator('section.diagram[data-picked="1"]').waitFor() // The diagram reports what is picked, for whatever shows it.
}


/* =========================
   Sections
   ========================= */

section('core', ['quick'], async () => {
  // Run 1: new file, add a class, edit it, show it in a second diagram.
  ;({ app, page } = await launch())
  // The window's menu has no keys of its own for zooming, so Electron cannot take them before the diagrams see them. The tests send
  // keys straight to the page, which skips the window's menu, so this is checked here.
  const accelerators = await app.evaluate(({ Menu }) => {
    const found = []
    const walk = (items) => items.forEach((item) => {
      if (item.accelerator) found.push(String(item.accelerator))
      if (item.submenu) walk(item.submenu.items)
    })
    walk(Menu.getApplicationMenu().items)
    return found
  })
  assert.deepEqual(accelerators.filter((a) => /^(CmdOrCtrl|CommandOrControl|Ctrl|Control|Cmd|Command)\+(0|1|2|=|-|Plus|numadd|numsub)$/i.test(a)), [], 'no menu key should take the zoom keys')
  const sidebar = page.locator('.sidebar')
  await addFromMenu('Add class')

  // A new class opens with its name selected, so typing replaces it.
  await page.getByLabel('Edit name').fill('Order')
  await page.keyboard.press('Enter')
  await page.locator('.class-node').getByText('Order').waitFor()

  // The grid is on by default.
  await page.locator('.page-grid').waitFor()

  // Undo and redo go through the Edit menu.
  await menuClick('undo')
  await page.locator('.class-node').getByText('NewClass').waitFor()
  await menuClick('redo')
  await page.locator('.class-node').getByText('Order').waitFor()
  await assertViewCommands('a class diagram', {
    content: page.locator('.react-flow__node'),
    pick: async () => { await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); await page.locator('.class-node').click() },
    picked: () => page.locator('.react-flow__node.selected'),
    projectFile: file,
  })

  // With snapping off, a dragged box still moves a whole step at a time from where it started.
  await openMenu('View')
  await page.getByRole('menuitemcheckbox', { name: 'Snap to grid', exact: true }).click()
  const shift = async () => {
    const place = () => page.locator('.react-flow__node').first().evaluate((e) => (e.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(0, 2))
    const [x0, y0] = await place()
    const box = await page.locator('.class-node').first().boundingBox()
    const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x + 33, grab.y + 27, { steps: 12 })
    // It is a whole number of steps while it is dragged, not only when it is dropped.
    const [mx, my] = await place()
    assert.ok((mx - x0) % 10 === 0 && (my - y0) % 10 === 0, `a box should move whole steps while it is dragged, but moved ${mx - x0}, ${my - y0}`)
    await page.mouse.up()
    const [x1, y1] = await place()
    return [x1 - x0, y1 - y0]
  }
  const [moveX, moveY] = await shift()
  assert.ok(moveX !== 0 && moveY !== 0 && moveX % 10 === 0 && moveY % 10 === 0, `a drag should move whole steps, but moved ${moveX}, ${moveY}`)
  await openMenu('View')
  await page.getByRole('menuitemcheckbox', { name: 'Snap to grid', exact: true }).click()

  // Clicking the attributes of the selected class starts a new line. Enter saves it, and Enter on a blank line finishes.
  await page.locator('.class-attributes').click()
  await page.getByLabel('Edit attribute').fill('id: string')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')

  // Deleting from the model and undoing restores the class with its attribute.
  await page.locator('.class-node').click({ button: 'right' })
  {
    // The menu of a box: editing, then what is particular to the kind, then where it is used, and last what takes it away.
    const shape = await menuShape()
    assertGroups(shape, 'the menu of a class')
    assert.deepEqual(shape.slice(0, 4), ['Rename', 'Cut', 'Copy', 'Duplicate'])
    assert.deepEqual(shape.slice(-4), ['Show usages', '-', 'Remove from diagram', 'Delete from model'], 'the menu of a class should end with where it is used, then what takes it away')
    assert.equal(await menuShortcut('Rename'), 'F2')
  }
  const deleteItem = page.getByRole('menuitem', { name: /^Delete from model/ })
  assert.match(await deleteItem.textContent(), /On Class diagram 1/)
  await deleteItem.click()
  {
    const asked = await confirmDelete('Cancel')
    assert.match(asked, /Delete Order from the model\?/, 'the question should name the element')
    assert.match(asked, /removed from Class diagram 1/, 'the question should say where it is removed from')
    assert.equal(await page.locator('.class-node').count(), 1, 'Cancel should keep the element')
  }
  await page.locator('.class-node').click({ button: 'right' })
  await deleteItem.click()
  await confirmDelete()
  await page.locator('.class-node').waitFor({ state: 'detached' })
  await menuClick('undo')
  await page.locator('.class-node').getByText('id: string').waitFor()

  await addDiagramFromMenu('Class diagram')
  await addFromMenu(/^Add Order/) // Existing elements also show the word Existing.
  await page.locator('.class-node').getByText('id: string').waitFor()

  // Sidebar: rename a diagram, and add then delete another.
  await sidebar.getByRole('button', { name: 'Class diagram 2', exact: true }).dblclick()
  await page.getByLabel('Diagram name').fill('Orders')
  await page.keyboard.press('Enter')
  await sidebar.getByRole('button', { name: 'Orders', exact: true }).waitFor()
  await addDiagramFromMenu('Class diagram')
  await sidebar.getByRole('button', { name: 'Class diagram 3', exact: true }).click({ button: 'right' })
  {
    const shape = await menuShape()
    assertGroups(shape, 'the menu of a diagram in the sidebar')
    assert.deepEqual(shape, ['Rename', '-', 'Delete'])
  }
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  assert.match(await confirmDelete(), /Delete Class diagram 3\?/, 'the question should name the diagram')
  await sidebar.getByRole('button', { name: 'Class diagram 3', exact: true }).waitFor({ state: 'detached' })
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().waitFor() // It is listed under each diagram it is on.

  // An element is renamed in the sidebar by a double-click or by Rename in its menu. Escape keeps the old name, and a blank name is not saved.
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().dblclick()
  await page.getByLabel('Element name').fill('Purchase')
  await page.keyboard.press('Escape')
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().waitFor()
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().dblclick()
  await page.getByLabel('Element name').fill('')
  await page.keyboard.press('Enter')
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().waitFor()
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().dblclick()
  await page.getByLabel('Element name').fill('Purchase')
  await page.keyboard.press('Enter')
  await sidebar.getByRole('button', { name: 'Purchase', exact: true }).first().waitFor()
  assert.equal(await sidebar.getByRole('button', { name: 'Order', exact: true }).count(), 0, 'the new name should show under every diagram')
  await sidebar.getByRole('button', { name: 'Purchase', exact: true }).first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  await page.getByLabel('Element name').fill('Order')
  await page.keyboard.press('Enter')
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().waitFor()

  // Show usages lists the diagrams an element is on and marks the one that is open. Choosing another opens it with the element picked,
  // from a box on a diagram and from the element in the sidebar.
  {
    const diagramRow = (name) => sidebar.getByRole('button', { name, exact: true }).first().locator('xpath=ancestor::*[contains(@class, "row")][1]')
    await sidebar.getByRole('button', { name: 'Orders', exact: true }).click()
    await page.locator('.class-node').waitFor()
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await page.locator('.class-node').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Show usages', exact: true }).click()
    // Diagrams are kept in the order of their ids, which are random, so the order is not checked.
    assert.deepEqual(await page.locator('.submenu [role^="menuitem"]').allInnerTexts().then((t) => t.map((x) => x.trim()).sort()), ['Class diagram 1', 'Orders'], 'Show usages should list every diagram the element is on')
    assert.equal(await page.getByRole('menuitemradio', { name: 'Orders', exact: true }).getAttribute('aria-checked'), 'true', 'the open diagram should be marked')
    assert.equal(await page.getByRole('menuitemradio', { name: 'Class diagram 1', exact: true }).getAttribute('aria-checked'), 'false')
    await page.getByRole('menuitemradio', { name: 'Class diagram 1', exact: true }).click()
    await page.locator('section.diagram[data-picked="1"]').waitFor()
    assert.equal(await page.locator('.react-flow__node.selected').count(), 1, 'the element should be picked in the diagram it was shown in')
    // From the sidebar, the element opens in the diagram that was chosen.
    await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Show usages', exact: true }).click()
    await page.getByRole('menuitemradio', { name: 'Orders', exact: true }).click()
    await eventually(async () => (await page.locator('section.diagram[data-picked="1"]').count()) === 1, 'the element should be picked after it is shown from the sidebar')
    assert.equal(await page.locator('.react-flow__node.selected').count(), 1)
  }

  // Board: add a task, link it to Order, and move it by status and by drag.
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await page.getByRole('button', { name: 'Add task to Backlog' }).click()
  await page.getByLabel('Title').fill('Build checkout')
  await page.getByLabel('Link element').selectOption({ label: 'Order' })
  await page.getByRole('region', { name: 'Backlog' }).locator('.chip', { hasText: 'Order' }).waitFor()
  await page.getByLabel('Status').selectOption({ label: 'Ready' })
  const card = page.getByRole('region', { name: 'Ready' }).getByRole('button', { name: /Build checkout/ })
  await card.dragTo(page.getByRole('region', { name: 'In Progress' }))
  const inProgress = page.getByRole('region', { name: 'In Progress' })
  await inProgress.getByRole('button', { name: /Build checkout/ }).waitFor()

  // A card dropped on the top half of another goes above it, in the same column.
  await page.getByRole('button', { name: 'Add task to In Progress' }).click()
  await page.getByLabel('Title').fill('Pay')
  const titles = () => inProgress.locator('.card-title').allInnerTexts()
  await eventually(async () => (await titles()).join() === 'Build checkout,Pay', 'a new task should go at the end of its column')
  await inProgress.locator('.card', { hasText: 'Pay' }).dragTo(inProgress.locator('.card', { hasText: 'Build checkout' }), { targetPosition: { x: 20, y: 4 } })
  await eventually(async () => (await titles()).join() === 'Pay,Build checkout', 'a card dropped on the top of another should go above it')
  assert.equal(await page.locator('.card-drop').count(), 0, 'the drop line should go away after the drop')

  // From the model side, the element lists its task and opens it.
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click()
  await page.locator('.class-node').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Build checkout/ }).click()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Build checkout')

  // Show usages also lists the tasks an element is linked to, and choosing one opens it on the board.
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click()
  await page.locator('.class-node').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show usages', exact: true }).click()
  const usedBy = page.locator('.submenu').getByRole('menuitem', { name: /Build checkout/ })
  assert.match(await usedBy.innerText(), /Task/, 'a linked task should be listed as a task')
  await usedBy.click()
  await page.getByRole('region', { name: 'In Progress' }).waitFor()
  assert.equal(await page.getByLabel('Title').inputValue(), 'Build checkout', 'choosing the task should open it')
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click()
  await page.locator('.class-node').waitFor()

  // The properties panel lists the tasks of the element too, and choosing one opens it on the board. It is closed again afterwards, since
  // it stays as it was left.
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  {
    const taskLink = page.locator('section[data-panel="properties"]').getByRole('button', { name: /Build checkout/ })
    await taskLink.waitFor()
    assert.match(await taskLink.innerText(), /Task/, 'a linked task should be listed as a task')
    await taskLink.click()
    await page.getByRole('region', { name: 'In Progress' }).waitFor()
    assert.equal(await page.getByLabel('Title').inputValue(), 'Build checkout')
  }
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click()
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  await page.locator('section[data-panel="properties"]').waitFor({ state: 'detached' })

  // Deleting the element drops the link; undo brings it back.
  await sidebar.getByRole('button', { name: 'Order', exact: true }).first().click()
  await page.locator('.class-node').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Delete from model/ }).click()
  assert.match(await confirmDelete(), /1 task is kept/, 'the question should say that the task stays')
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await inProgress.getByRole('button', { name: /Build checkout/ }).waitFor()
  assert.equal(await inProgress.locator('.chip').count(), 0)
  await menuClick('undo')
  await inProgress.locator('.chip', { hasText: 'Order' }).waitFor()

  // Export as template (the save dialog is replaced so the test can answer it).
  const specFile = file.replace('.aekumi', '.template.json')
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, specFile)
  await menuClick('export')
  for (let i = 0; i < 50 && !fs.existsSync(specFile); i++) await new Promise((r) => setTimeout(r, 100))
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'))
  assert.deepEqual([spec.format, spec.version, spec.elements.length], ['aekumi-template', 1, 1])
  assert.equal(spec.elements[0].name, 'Order')
  assert.deepEqual(spec.diagrams.map((d) => [d.name, d.elements.length]), [['Class diagram 1', 1], ['Orders', 1]])
  fs.rmSync(specFile)

  // File > Close project returns to the welcome screen and frees the lock.
  await menuClick('close')
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal(fs.existsSync(`${file}.lock`), false, 'lock file should be removed on close')

  // The project is listed under Recent with when it was last changed, and its menu takes it off the list.
  {
    const row = page.locator('.recent li').filter({ hasText: path.basename(file, '.aekumi') })
    assert.match(await row.locator('.recent-time').innerText(), /just now|minute/, 'a recent project should say when it was changed')
    await row.locator('button').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Remove from list', exact: true }).click()
    await row.waitFor({ state: 'detached' })
  }

  // A project file dropped on the home screen is opened.
  {
    const input = (await page.evaluateHandle(() => document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file' })))).asElement()
    await input.setInputFiles(file)
    await input.evaluate((i) => {
      const data = new DataTransfer()
      data.items.add(i.files[0])
      i.remove()
      const welcome = document.querySelector('.welcome')
      for (const type of ['dragover', 'drop']) welcome.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }))
    })
    await page.locator('.sidebar').getByRole('button', { name: 'Orders', exact: true }).waitFor()
    await menuClick('close')
    await page.getByRole('button', { name: 'New project' }).waitFor()
  }

  // File > Open project brings it back.
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, file)
  await menuClick('open')
  await page.locator('.sidebar').getByRole('button', { name: 'Orders', exact: true }).waitFor()

  // A lock that a crash left behind does not stop a project from opening. A lock that may be real still asks: one from another computer, and
  // one from a process that is running.
  {
    const appPid = await app.evaluate(() => process.pid)
    const holderOf = () => fs.readFileSync(`${file}.lock`, 'utf8')
    const welcome = async () => {
      await menuClick('close')
      await page.getByRole('button', { name: 'New project' }).waitFor()
    }
    const askedAbout = async (lock) => {
      fs.writeFileSync(`${file}.lock`, lock)
      await menuClick('open')
      await page.locator('.dialog').waitFor()
      assert.ok((await page.locator('.dialog').innerText()).includes(`Already open on ${lock}`), 'the question should say who has the project open')
    }
    await welcome()
    fs.writeFileSync(`${file}.lock`, `${os.hostname()} (pid 2147483646)`)
    await menuClick('open')
    await page.locator('.sidebar').getByRole('button', { name: 'Orders', exact: true }).waitFor()
    assert.equal(await page.locator('.dialog').count(), 0, 'a lock left behind by a crash should not ask')
    assert.equal(holderOf(), `${os.hostname()} (pid ${appPid})`, 'the project should be locked by this app again')
    await welcome()
    // From another computer.
    await askedAbout('OTHER-COMPUTER (pid 1)')
    await page.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'New project' }).count(), 1, 'Cancel should leave the project closed')
    assert.equal(holderOf(), 'OTHER-COMPUTER (pid 1)', 'the lock of another computer should be left as it was')
    // From a process on this computer that is running: this test.
    await askedAbout(`${os.hostname()} (pid ${process.pid})`)
    await page.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'New project' }).count(), 1, 'Cancel should leave the project closed')
    // A lock that is not understood.
    await askedAbout('whoever')
    await page.locator('.dialog').getByRole('button', { name: 'Open anyway', exact: true }).click()
    await page.locator('.sidebar').getByRole('button', { name: 'Orders', exact: true }).waitFor()
  }
  await app.close()

  // Run 2: reopen the same file.
  ;({ app, page } = await launch())
  await page.locator('.sidebar').getByRole('button', { name: 'Orders', exact: true }).click()
  await page.locator('.class-node').getByText('Order').waitFor()
  await page.locator('.sidebar').getByRole('button', { name: 'Class diagram 1', exact: true }).click()
  await page.locator('.class-node').getByText('id: string').waitFor()
  assert.equal(await page.locator('.sidebar').getByRole('button', { name: 'Class diagram 3', exact: true }).count(), 0)
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await page.getByRole('region', { name: 'In Progress' }).locator('.chip', { hasText: 'Order' }).waitFor()
  await app.close()

  fs.rmSync(file)
})

section('architecture', [], async () => {
  // Architecture diagram: add building blocks, draw an allowed connection, and refuse a disallowed one.
  const archFile = path.join(os.tmpdir(), `aekumi-arch-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', archFile, settingsFlag] })
  page = await app.firstWindow()
  await addDiagramFromMenu('Architecture diagram')
  await assertEmptyView('an empty architecture diagram')
  await addFromMenu('Add container')
  await addFromMenu('Add datastore')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input')) // The newest element is open for naming.
  await page.keyboard.press('Escape')

  // Move the datastore away so the two nodes do not overlap. It is the datastore that has to move, and the container has to stay.
  const placeOf = (name) => nodeOf(name).evaluate((e) => (e.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(0, 2))
  const datastoreBefore = await placeOf('New datastore')
  const containerBefore = await placeOf('New container')
  const datastore = await centre(nodeOf('New datastore'))
  await page.mouse.move(datastore.x, datastore.y)
  await page.mouse.down()
  await page.mouse.move(datastore.x + 350, datastore.y + 200, { steps: 15 })
  await page.mouse.up()
  await eventually(async () => {
    const [x, y] = await placeOf('New datastore')
    return x > datastoreBefore[0] && y > datastoreBefore[1]
  }, 'the datastore should have been moved')
  assert.deepEqual(await placeOf('New container'), containerBefore, 'the container should not have moved')
  await eventually(async () => {
    const a = await nodeOf('New container').boundingBox()
    const b = await nodeOf('New datastore').boundingBox()
    return b.x >= a.x + a.width || b.y >= a.y + a.height
  }, 'the datastore should have been dragged clear of the container')

  await nodeOf('New container').click()
  await nodeOf('New container').locator('.arch-technology').dblclick()
  await page.getByLabel('Edit technology').fill('React')
  await page.keyboard.press('Enter')
  await nodeOf('New container').getByText('React').waitFor()
  await assertSteppedDrag(nodeOf('New container'), 'an architecture box')

  // The arrow keys move what is picked a step (a grid square with Shift) and are saved, select all picks everything, duplicate
  // makes copies that are picked, and cut and paste put the same box back.
  const containerPlace = () => nodeOf('New container').evaluate((e) => (e.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(0, 2))
  const [arrowX, arrowY] = await containerPlace()
  await page.keyboard.press('ArrowRight')
  await eventually(async () => (await containerPlace())[0] === arrowX + 10, 'an arrow key should move the box one step')
  await page.keyboard.press('Shift+ArrowDown')
  await eventually(async () => (await containerPlace())[1] === arrowY + 40, 'Shift and an arrow key should move the box a grid square')
  await menuClick('undo') // Keys pressed one after the other are one undo step.
  await eventually(async () => (await containerPlace()).join() === [arrowX, arrowY].join(), 'the arrow key moves should undo')
  await page.keyboard.press('Control+a')
  await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 2, 'select all should pick every box')
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }) // Clears the selection.
  await nodeOf('New container').click()
  await page.keyboard.press('Control+d')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 3, 'duplicate should make a copy')
  await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 1, 'the copy should be the one that is picked')
  await page.keyboard.press('Delete')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 2, 'the copy should be removed')
  await nodeOf('New container').click()
  const beforeCut = await containerPlace()
  await page.keyboard.press('Control+x')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 1, 'cut should take the box off the diagram')
  await page.keyboard.press('Control+v')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 2, 'paste should put the same box back')
  await eventually(async () => (await containerPlace()).join() === [beforeCut[0] + 40, beforeCut[1] + 40].join(), 'the box should come back where it was, a grid square over')
  // Escape puts away what is picked, Shift keeps a dragged box to one direction, and Space and drag moves the view.
  await page.keyboard.press('Control+a')
  await page.locator('section.diagram[data-picked="2"]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('section.diagram[data-picked="0"]').waitFor()
  const [levelX, levelY] = await containerPlace()
  const levelBox = await nodeOf('New container').boundingBox()
  await page.mouse.move(levelBox.x + levelBox.width / 2, levelBox.y + levelBox.height / 2)
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(levelBox.x + levelBox.width / 2 + 80, levelBox.y + levelBox.height / 2 + 30, { steps: 12 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await eventually(async () => (await containerPlace())[0] > levelX, 'a box dragged with Shift should still move along')
  assert.equal((await containerPlace())[1], levelY, 'a box dragged with Shift should keep to one direction')
  await menuClick('undo')
  const spaceViewBefore = await page.locator('.react-flow__viewport').getAttribute('style')
  await page.keyboard.down('Space')
  await page.mouse.move(levelBox.x + 40, levelBox.y + 260)
  await page.mouse.down()
  await page.mouse.move(levelBox.x + 100, levelBox.y + 300, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.up('Space')
  await eventually(async () => (await page.locator('.react-flow__viewport').getAttribute('style')) !== spaceViewBefore, 'Space and drag should move the view')
  await page.waitForTimeout(300) // The view settles before the next steps.
  // Zooming from the keyboard: in, out, actual size, fit and zoom to what is picked. A diagram that is left and come back to shows
  // the view it was left at.
  {
    await assertViewCommands('an architecture diagram', {
      content: page.locator('.react-flow__node'),
      pick: async () => { await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); await nodeOf('New container').click() },
      picked: () => page.locator('.react-flow__node.selected'),
      projectFile: archFile,
    })
    // A diagram much bigger than the window fits down to the lowest zoom, which is 20%, and no further.
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await nodeOf('New container').click()
    for (let i = 0; i < 150; i++) await page.keyboard.press('Shift+ArrowRight')
    await runView('fit', 'keys')
    assert.ok(Math.abs((await viewScale()) - 0.2) < 0.001, `a very large diagram should fit down to 20%, but the zoom is ${await viewScale()}`)
    for (let i = 0; i < 150; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await runView('fit', 'keys')
    await runView('actualSize', 'keys')
    await runView('zoomIn', 'keys')
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await page.waitForTimeout(300)
    const leftAt = await page.locator('.react-flow__viewport').getAttribute('style')
    await page.locator('.sidebar').getByRole('button', { name: 'Class diagram 1', exact: true }).click()
    await page.locator('.react-flow__node').first().waitFor({ state: 'detached' }).catch(() => {})
    await page.waitForTimeout(500)
    await page.locator('.sidebar').getByRole('button', { name: /^Architecture \d+$/ }).click()
    await nodeOf('New container').waitFor()
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.react-flow__viewport').getAttribute('style'), leftAt, 'a diagram should show the view it was left at')
    await page.keyboard.press('Control+1') // Back to the whole diagram for the steps that follow.
    await page.waitForTimeout(300)
  }
  // A small slip sideways before a clear move up does not decide the direction Shift keeps to.
  {
    const [slipX, slipY] = await containerPlace()
    const box = await nodeOf('New container').boundingBox()
    const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(grab.x, grab.y)
    await page.keyboard.down('Shift')
    await page.mouse.down()
    await page.mouse.move(grab.x + 6, grab.y, { steps: 3 })
    await page.mouse.move(grab.x + 6, grab.y + 70, { steps: 10 })
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await eventually(async () => (await containerPlace())[1] > slipY, 'the box should move down')
    assert.equal((await containerPlace())[0], slipX, 'a small slip sideways should not decide the direction')
    await menuClick('undo')
    await eventually(async () => (await containerPlace()).join() === [slipX, slipY].join(), 'the undo should put the box back')
  }

  // Escape stops a drag: the box goes back, and nothing is saved. Escape also stops a line that is being drawn.
  {
    const [stayX, stayY] = await containerPlace()
    const box = await nodeOf('New container').boundingBox()
    const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x + 90, grab.y + 60, { steps: 8 })
    await page.keyboard.press('Escape')
    await page.mouse.move(grab.x + 120, grab.y + 80, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.deepEqual(await containerPlace(), [stayX, stayY], 'Escape should leave the box where it was')
    const from = await centre(nodeOf('New container').locator('.anchor[data-handleid="right-0.5"]'))
    const to = await centre(nodeOf('New datastore'))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 10 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await page.locator('.react-flow__edge').count(), 0, 'Escape should stop a line that is being drawn')
  }

  // Space types a space while a name is being edited, and does not move the view. Space is let go of when the window loses focus.
  {
    const viewNow = await page.locator('.react-flow__viewport').getAttribute('style')
    await nodeOf('New container').locator('.arch-technology').dblclick()
    await page.keyboard.type('a b')
    await page.keyboard.press('Enter')
    await nodeOf('New container').getByText('a b').waitFor()
    assert.equal(await page.locator('.react-flow__viewport').getAttribute('style'), viewNow, 'a space typed in a name should not move the view')
    await page.keyboard.down('Space')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    const pane = await page.locator('.react-flow__pane').boundingBox()
    await page.mouse.move(pane.x + 300, pane.y + pane.height - 160)
    await page.mouse.down()
    await page.mouse.move(pane.x + 370, pane.y + pane.height - 130, { steps: 6 })
    await page.mouse.up()
    await page.keyboard.up('Space')
    assert.equal(await page.locator('.react-flow__viewport').getAttribute('style'), viewNow, 'Space should be let go of when the window loses focus')
  }

  // Picking several works: Shift and click, a box dragged over empty space, and dragging the group moves them together.
  {
    const pane = await page.locator('.react-flow__pane').boundingBox()
    await page.mouse.click(pane.x + 8, pane.y + 8)
    await page.locator('section.diagram[data-picked="0"]').waitFor()
    await nodeOf('New container').click()
    await page.keyboard.down('Shift')
    await nodeOf('New datastore').click()
    await page.keyboard.up('Shift')
    await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 2, 'Shift and click should pick both boxes')
    const both = async () => (await page.locator('.react-flow__node').evaluateAll((els) => els.map((e) => e.style.transform)))
    const firstPlaces = await both()
    const box = await nodeOf('New container').boundingBox()
    const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x + 50, grab.y + 30, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    const movedPlaces = await both()
    assert.ok(movedPlaces.every((place, i) => place !== firstPlaces[i]), 'dragging one of the picked boxes should move them both')
    await menuClick('undo')
    await page.mouse.click(pane.x + 8, pane.y + 8)
    await page.locator('section.diagram[data-picked="0"]').waitFor()
    await page.mouse.move(pane.x + 8, pane.y + 8)
    await page.mouse.down()
    await page.mouse.move(pane.x + pane.width - 8, pane.y + pane.height - 8, { steps: 10 })
    await page.mouse.up()
    await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 2, 'a box dragged over empty space should pick the boxes in it')
    await page.mouse.click(pane.x + 8, pane.y + 8)
  }
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }) // Clears the selection.

  const sourceHandle = (name) => nodeOf(name).locator('.anchor[data-handleid="right-0.5"]')
  const targetHandle = (name) => nodeOf(name).locator('.anchor[data-handleid="left-0.5"]')
  // A line that is drawn where the rules do not allow it shows that while it is held: the dot it is over turns red with a pointer that
  // says no, the line is red and dashed, and a few words say why. Where it is allowed none of that shows. Letting go changes nothing.
  {
    const danger = await page.evaluate(() => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--danger)'
      document.body.append(probe)
      const colour = getComputedStyle(probe).color
      probe.remove()
      return colour
    })
    const hold = async (from, to) => {
      await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
      const a = await centre(from)
      const b = await centre(to)
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 15 })
      await page.waitForTimeout(150)
    }
    const tip = page.locator('.refusal-tip')
    const connectionPath = page.locator('.react-flow__connection path[fill="none"]').first()
    const dotColour = (dot) => dot.evaluate((el) => getComputedStyle(el, '::before').backgroundColor)
    const edges = () => page.locator('.react-flow__edge').count()

    // Over a dot that is refused.
    const refusedDot = targetHandle('New container')
    await hold(sourceHandle('New datastore'), refusedDot)
    assert.equal(await tip.innerText(), 'A datastore cannot use anything', 'a refused dot should say why')
    await eventually(async () => (await dotColour(refusedDot)) === danger, 'the refused dot should be red') // The colour fades in, and a hidden window is slow to draw it.
    assert.equal(await refusedDot.evaluate((el) => getComputedStyle(el).cursor), 'not-allowed', 'the refused dot should show the not-allowed pointer')
    assert.equal(await connectionPath.getAttribute('stroke-dasharray'), '4 3', 'the line over a refused dot should be dashed')
    await page.keyboard.down('Control') // Ctrl drops a line on the edge of a box, so no dot is marked, but the rules still refuse the box.
    await eventually(async () => (await dotColour(refusedDot)) !== danger, 'no dot should be marked red while Ctrl is held')
    await page.keyboard.up('Control')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await edges(), 0, 'a refused line should not be made')
    assert.equal(await tip.count(), 0, 'the reason should go when the line is let go')

    // Over the body of a box that is refused.
    await hold(sourceHandle('New datastore'), nodeOf('New container').locator('.arch-name'))
    assert.equal(await tip.innerText(), 'A datastore cannot use anything', 'a refused box should say why')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await edges(), 0, 'a line dropped on a refused box should not be made')

    // Over a dot that is allowed, and over its own box.
    const allowedDot = targetHandle('New datastore')
    await hold(sourceHandle('New container'), allowedDot)
    assert.equal(await tip.count(), 0, 'an allowed dot should show no reason')
    assert.notEqual(await dotColour(allowedDot), danger, 'an allowed dot should not be red')
    assert.equal(await connectionPath.getAttribute('stroke-dasharray'), null, 'the line over an allowed dot should not be dashed')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await edges(), 0, 'Escape should still stop a line that is being drawn')

    // A box joined to itself is refused for anything that is not a class, and the reason says so.
    await hold(sourceHandle('New container'), nodeOf('New container').locator('.anchor[data-handleid="bottom-0.5"]'))
    assert.equal(await tip.innerText(), 'Only a class can be joined to itself', 'a box that is not a class cannot be joined to itself')
    assert.equal(await connectionPath.getAttribute('stroke-dasharray'), '4 3', 'the line should be dashed and red over its own box')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await edges(), 0, 'no line should be made from a box to itself')
  }

  await dragTo(sourceHandle('New datastore'), targetHandle('New container')) // Not allowed: datastores use nothing.
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.react-flow__edge').count(), 0)
  await dragTo(sourceHandle('New container'), targetHandle('New datastore')) // Allowed: a container uses a datastore.
  await page.locator('.react-flow__edge').waitFor({ state: 'attached' }) // A straight line has no width, so it never counts as visible.
  await eventually(async () => ((await page.locator('.react-flow__edge-path').first().getAttribute('d')) ?? '').length > 10, 'the line should be drawn')

  // A second line between other crosses of the same two boxes is drawn beside the first one.
  await dragTo(nodeOf('New container').locator('.anchor[data-handleid="right-0.25"]'), nodeOf('New datastore').locator('.anchor[data-handleid="left-0.25"]'))
  await eventually(async () => (await page.locator('.react-flow__edge-path').count()) === 2, 'the second line should be drawn')
  const paths = await page.locator('.react-flow__edge-path').evaluateAll((els) => els.map((el) => el.getAttribute('d')))
  assert.notEqual(paths[0], paths[1], 'two lines between the same boxes should not lie on top of each other')

  // A line can be selected by clicking it, deleted with Delete, and brought back with Undo.
  const onLine = (index) =>
    page.locator('.react-flow__edge-path').nth(index).evaluate((path) => {
      const point = path.getPointAtLength(path.getTotalLength() / 2)
      const screen = path.ownerSVGElement.getScreenCTM()
      return { x: point.x * screen.a + screen.e, y: point.y * screen.d + screen.f }
    })
  const firstLine = await onLine(0)
  await page.mouse.click(firstLine.x, firstLine.y)
  await eventually(async () => (await page.locator('.react-flow__edge.selected').count()) === 1, 'clicking a line should select it')
  await page.keyboard.press('Delete')
  await eventually(async () => (await page.locator('.react-flow__edge-path').count()) === 1, 'Delete should remove the selected line')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.react-flow__edge-path').count()) === 2, 'Undo should bring the line back')

  // Deleting a box takes it off this diagram, and the lines on it stay in the model. One Undo brings back the box and both its lines.
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await nodeOf('New datastore').click()
  await page.keyboard.press('Delete')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 1 && (await page.locator('.react-flow__edge-path').count()) === 0, 'Delete should take the box and its lines off the screen')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.react-flow__node').count()) === 2, 'one Undo should bring the box back')
  await eventually(async () => (await page.locator('.react-flow__edge-path').count()) === 2, 'the same Undo should bring back both its lines')

  // The parts of an elbow line can be dragged to move where it bends, and Straight takes them away.
  const elbowLine = await onLine(0)
  await page.mouse.click(elbowLine.x, elbowLine.y)
  const elbowHandle = page.locator('.elbow-segment[data-part="middle"]')
  await elbowHandle.waitFor()
  // The selected line is looked up by its state, because a selected line is drawn last and so is no longer the first one.
  const selectedPath = page.locator('.react-flow__edge.selected .react-flow__edge-path')
  const elbowBefore = await selectedPath.getAttribute('d')
  // Dragging the middle part across the line moves the bend, and dragging it along the line slides the ends to other
  // crosses and keeps them there. Which way is which depends on how the line runs, so it is dragged both ways.
  const dragHandle = async (dx, dy) => {
    const grip = await elbowHandle.boundingBox()
    const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(300)
  }
  await dragHandle(40, 0)
  await dragHandle(0, 60)
  await eventually(async () => (await selectedPath.getAttribute('d')) !== elbowBefore, 'dragging the line should change it')
  await page.getByRole('button', { name: 'Straight' }).click()
  await elbowHandle.waitFor({ state: 'detached' })
  await app.close()

  const archDb = new Database(archFile, { readonly: true })
  assert.deepEqual(archDb.prepare('SELECT type FROM relationship').all(), [{ type: 'uses' }, { type: 'uses' }])
  const archKept = archDb.prepare('SELECT properties FROM diagram_relationship').all().map((row) => JSON.parse(row.properties))
  assert.ok(archKept.some((l) => l.fromAnchor && l.toAnchor), 'sliding a line along should keep the crosses its ends moved to')
  // The copy that duplicate made was taken off the diagram, and the model keeps it. Cut and paste made no new element.
  assert.deepEqual(archDb.prepare('SELECT type FROM element ORDER BY type').all().map((r) => r.type), ['container', 'container', 'datastore'])
  assert.equal(archDb.prepare("SELECT type FROM diagram WHERE name LIKE 'Architecture%'").get().type, 'architecture')
  archDb.close()
  fs.rmSync(archFile)
})

section('usecase', [], async () => {
  // Use case diagram: an actor and a use case are joined by a plain association, and a system boundary takes no lines.
  const useCaseFile = path.join(os.tmpdir(), `aekumi-usecase-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', useCaseFile, settingsFlag] })
  page = await app.firstWindow()
  await addDiagramFromMenu('Use case diagram')
  await addFromMenu('Add actor')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await addFromMenu('Add use case')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await addFromMenu('Add system boundary')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await page.locator('.usecase-node.system_boundary').waitFor()
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }) // A selected boundary has resize strips along its edges, which can lie over a use case.
  await assertViewCommands('a use case diagram', {
    content: page.locator('.react-flow__node'),
    pick: async () => { await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } }); const at = await centre(nodeOf('New actor')); await page.mouse.click(at.x, at.y) },
    picked: () => page.locator('.react-flow__node.selected'),
    projectFile: useCaseFile,
  })
  // A boundary is picked up by its frame as well as its name, and the space inside it still belongs to the diagram.
  const frame = await page.locator('.usecase-node.system_boundary').boundingBox()
  await page.mouse.click(frame.x + 1, frame.y + frame.height / 2)
  await page.locator('.usecase-node.system_boundary.selected').waitFor()
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await page.locator('.usecase-node.system_boundary.selected').waitFor({ state: 'detached' })
  await page.mouse.click(frame.x + frame.width - 30, frame.y + 15)
  await page.locator('.usecase-node.system_boundary.selected').waitFor() // The title bar, away from the name.
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  const oval = await centre(nodeOf('New use case'))
  await page.mouse.move(oval.x, oval.y)
  await page.mouse.down()
  await page.mouse.move(oval.x + 260, oval.y + 140, { steps: 15 })
  await page.mouse.up()
  await dragTo(nodeOf('New actor').locator('.anchor[data-handleid="right-0.5"]'), nodeOf('New use case').locator('.anchor[data-handleid="left-0.5"]'))
  await page.locator('.react-flow__edge').waitFor({ state: 'attached' })
  await dragTo(nodeOf('New use case').locator('.anchor[data-handleid="right-0.5"]'), page.locator('.usecase-node.system_boundary .usecase-name')) // A boundary takes no lines.
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.react-flow__edge').count(), 1)
  await assertSteppedDrag(nodeOf('New actor'), 'a use case diagram actor')

  // Lines on a use case diagram are straight to begin with. Choosing Elbow bends them, and Undo and Redo go between the two.
  {
    const lineShape = () => page.locator('.react-flow__edge-path').first().getAttribute('d')
    assert.ok(!/[HVQ]/.test((await lineShape()) ?? ''), 'a use case line should be straight to begin with')
    await page.locator('.react-flow__edge-path').first().click({ force: true })
    await page.getByRole('button', { name: 'Elbow', exact: true }).click()
    await eventually(async () => /[HVQ]/.test((await lineShape()) ?? ''), 'Elbow should bend the line')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await eventually(async () => !/[HVQ]/.test((await lineShape()) ?? ''), 'Undo should make the line straight again')
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await eventually(async () => /[HVQ]/.test((await lineShape()) ?? ''), 'Redo should bend the line again')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await eventually(async () => !/[HVQ]/.test((await lineShape()) ?? ''))
  }

  // An actor is 54 by 64 and is resized with its shape kept: the figure grows with the box and the name stays under it at its own size. Undo and Redo
  // bring back the size, and it is kept in the file.
  {
    const actorBox = () => nodeOf('New actor').locator('.usecase-node.actor').boundingBox()
    const nameSize = () => nodeOf('New actor').locator('.usecase-name').evaluate((el) => getComputedStyle(el).fontSize)
    const first = await actorBox()
    assert.deepEqual([Math.round(first.width), Math.round(first.height)], [54, 64], 'an actor should start 54 by 64')
    const fontBefore = await nameSize()
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await nodeOf('New actor').click({ position: { x: 20, y: 20 } })
    const handle = await page.locator('.react-flow__node.selected .react-flow__resize-control.handle.bottom.right').boundingBox()
    const grip = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(grip.x + 50, grip.y + 20, { steps: 10 })
    await page.mouse.up()
    await eventually(async () => (await actorBox()).width > 80, 'dragging a corner should make the actor bigger')
    const grown = await actorBox()
    assert.ok(Math.abs(grown.width / grown.height - 54 / 64) < 0.03, 'an actor should keep its shape when it is resized')
    assert.equal(await nameSize(), fontBefore, 'the name should keep its size')
    const figure = await nodeOf('New actor').locator('.actor-figure').boundingBox()
    assert.ok(figure.height > 100, 'the figure should grow with the box')
    const nameTop = await nodeOf('New actor').locator('.usecase-name').boundingBox()
    assert.ok(nameTop.y >= grown.y + grown.height - 2, 'the name should stay under the figure')
    await menuClick('undo')
    await eventually(async () => Math.round((await actorBox()).width) === 54, 'Undo should bring back the size')
    await menuClick('redo')
    await eventually(async () => (await actorBox()).width > 80, 'Redo should make it bigger again')
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  }

  // A class diagram can follow the use case diagram. It suggests a boundary class for the actor and a control class for
  // the use case, and accepting them draws the class diagram with the line between them.
  await page.locator('.sidebar').getByRole('button', { name: /^Use case \d+$/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Create class diagram' }).click()
  await page.locator('.suggested-node').first().waitFor()
  assert.equal(await page.locator('.suggested-node').count(), 2)
  await page.getByRole('button', { name: /^Dismiss/ }).first().click() // A dismissed suggestion is gone, and Undo brings it back.
  await eventually(async () => (await page.locator('.suggested-node').count()) === 1, 'a dismissed suggestion should go')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.suggested-node').count()) === 2, 'Undo should bring the suggestion back')
  await page.getByRole('button', { name: 'Accept all' }).click()
  await eventually(async () => (await page.locator('.class-node:not(.suggested-node)').count()) === 2, 'accepting should make the two classes')
  await eventually(async () => (await page.locator('.react-flow__edge').count()) === 1, 'the classes should be joined as the actor and use case were')
  assert.equal(await page.locator('.suggested-node').count(), 0)

  // A sequence diagram can be made from the use case, from the sidebar. It uses the classes that were accepted, so none are made twice.
  await page.locator('.sidebar').getByText('New use case', { exact: true }).first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Create sequence diagram' }).click()
  await page.locator('.seq-head').nth(2).waitFor()
  assert.equal(await page.locator('.seq-head').count(), 3)
  await eventually(async () => (await page.locator('.seq-message').count()) === 4, 'the actor calls the page, the page calls the controller, and both answer')
  await app.close()

  const useCaseDb = new Database(useCaseFile, { readonly: true })
  const actorSize = useCaseDb.prepare("SELECT n.width, n.height FROM diagram_node n JOIN element e ON e.id = n.element_id WHERE e.type = 'actor' AND n.width IS NOT NULL").get()
  assert.ok(actorSize && actorSize.width > 80 && Math.abs(actorSize.width / actorSize.height - 54 / 64) < 0.03, 'the size of the actor should be saved')
  assert.deepEqual(useCaseDb.prepare('SELECT type FROM element ORDER BY type').all().map((r) => r.type), ['actor', 'class', 'class', 'system_boundary', 'use_case'])
  const followed = useCaseDb.prepare('SELECT id FROM diagram WHERE type = \'usecase\'').get().id
  assert.equal(useCaseDb.prepare('SELECT source_id FROM diagram WHERE type = \'class\' AND source_id IS NOT NULL').get().source_id, followed)
  assert.equal(useCaseDb.prepare('SELECT COUNT(*) AS n FROM relationship').get().n, 2)
  assert.equal(useCaseDb.prepare("SELECT COUNT(*) AS n FROM diagram WHERE type = 'sequence'").get().n, 1)
  const useCaseLine = useCaseDb.prepare("SELECT r.type, l.properties FROM relationship r JOIN diagram_relationship l ON l.relationship_id = r.id WHERE r.type = 'association' AND l.diagram_id = ?").get(followed)
  assert.equal(useCaseLine.type, 'association')
  assert.equal(JSON.parse(useCaseLine.properties).endEnd, 'none') // The plain line is plain on the use case diagram it was drawn on.
  useCaseDb.close()
  fs.rmSync(useCaseFile)
})

section('sequence', [], async () => {
  // Sequence diagram: classes go across the top, and a message drawn between two of them fills in the class it is sent to.
  const sequenceFile = path.join(os.tmpdir(), `aekumi-sequence-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', sequenceFile, settingsFlag] })
  page = await app.firstWindow()
  await addDiagramFromMenu('Sequence diagram')
  await assertEmptyView('an empty sequence diagram')
  assert.equal(await page.locator('.react-flow__attribution').count(), 0, 'the React Flow attribution should not be on the sequence canvas')
  await addFromMenu('Add class')
  await addFromMenu('Add class')
  await page.locator('.seq-head').nth(1).waitFor()
  // A new lifeline opens with its whole name picked, so typing replaces it.
  await eventually(() => page.evaluate(() => !!String(getSelection()) && String(getSelection()) === document.activeElement?.textContent), 'a new lifeline should open with its name picked')
  await page.keyboard.press('Escape')
  await assertViewCommands('a sequence diagram', {
    content: page.locator('.sequence-page'),
    pick: async () => { const at = await centre(page.locator('.seq-lifeline > line.seq-hit').first()); await page.mouse.click(at.x, at.y) },
    picked: () => page.locator('.seq-frame rect').first(),
    projectFile: sequenceFile,
  })
  await page.waitForTimeout(300) // The view settles before it is dragged.
  const lifelineLines = page.locator('.seq-lifeline > line.seq-hit')
  // Ctrl and drag moves the view, also when it starts on a lifeline.
  const sequenceViewBefore = await page.locator('.react-flow__viewport').getAttribute('style')
  const panFrom = await centre(lifelineLines.nth(0))
  await page.keyboard.down('Control')
  await page.mouse.move(panFrom.x, panFrom.y)
  await page.mouse.down()
  await page.mouse.move(panFrom.x + 60, panFrom.y + 40, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  await eventually(async () => (await page.locator('.react-flow__viewport').getAttribute('style')) !== sequenceViewBefore, 'Ctrl and drag should move the sequence diagram')
  // A lifeline box jumps whole steps while it is dragged and is picked, with the whole of the lifeline, when its line is pressed.
  const headBox = () => page.locator('.seq-head rect').first().evaluate((e) => [Number(e.getAttribute('x')), Number(e.getAttribute('y'))])
  const [headX0, headY0] = await headBox()
  const headStart = await centre(page.locator('.seq-head').first())
  await page.mouse.move(headStart.x, headStart.y)
  await page.mouse.down()
  await page.mouse.move(headStart.x + 37, headStart.y + 23, { steps: 12 })
  const [headMidX, headMidY] = await headBox()
  await page.mouse.up()
  const [headX1, headY1] = await headBox()
  for (const v of [headMidX, headMidY, headX1, headY1]) assert.equal(v % STEP, 0, `a lifeline box should stay on the grid, but is at ${v}`)
  assert.ok(headX1 !== headX0 && headY1 !== headY0, 'a lifeline box should have moved')
  // Escape stops a drag, and the box is left where it was.
  const headNow = await centre(page.locator('.seq-head').first())
  await page.mouse.move(headNow.x, headNow.y)
  await page.mouse.down()
  await page.mouse.move(headNow.x + 120, headNow.y + 60, { steps: 8 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  const [headX2, headY2] = await headBox()
  assert.deepEqual([headX2, headY2], [headX1, headY1], 'Escape should leave the box where it was')
  // The zoom keys work here too.
  const sequenceScale = async () => Number((await page.locator('.react-flow__viewport').getAttribute('style')).match(/scale\(([\d.]+)\)/)[1])
  await page.keyboard.press('Control+=')
  await eventually(async () => (await sequenceScale()) > 1, 'Ctrl+= should zoom a sequence diagram in')
  await page.keyboard.press('Control+0')
  await eventually(async () => (await sequenceScale()) === 1, 'Ctrl+0 should show a sequence diagram at its actual size')
  const lineAt = await centre(lifelineLines.nth(0))
  await page.mouse.click(lineAt.x, lineAt.y)
  await page.locator('.seq-head.chosen').waitFor()
  assert.equal(await page.locator('.seq-frame .seq-size').count(), 7, 'a picked lifeline should have points at its corners, the middle of its sides and the end of its line')
  // Pulling the point in the middle of the right side makes the box wider, by whole steps.
  const frameWidth = () => page.locator('.seq-frame rect').first().evaluate((e) => Number(e.getAttribute('width')))
  const frameBefore = await frameWidth()
  const sidePoint = await centre(page.locator('.seq-size.across').nth(1))
  await page.mouse.move(sidePoint.x, sidePoint.y)
  await page.mouse.down()
  await page.mouse.move(sidePoint.x + 43, sidePoint.y, { steps: 10 })
  await page.mouse.up()
  await eventually(async () => (await frameWidth()) > frameBefore, 'the box should be wider')
  assert.equal((await frameWidth()) % 10, 0)
  await page.locator('section.diagram[data-picked="1"]').waitFor()
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await page.locator('section.diagram[data-picked="0"]').waitFor()
  const sender = await centre(lifelineLines.nth(0))
  const receiver = await centre(lifelineLines.nth(1))
  await page.mouse.move(sender.x, sender.y)
  await page.waitForTimeout(300) // The arrows that show where a message can start are drawn first, beside the lifeline.
  const arrow = await centre(page.locator('.seq-ghost path').first())
  await page.mouse.move(arrow.x, arrow.y)
  await page.mouse.down()
  await page.mouse.move(receiver.x, sender.y + 20, { steps: 10 })
  await page.mouse.up()
  await page.locator('.seq-message').waitFor({ state: 'attached' }) // The message is made as it is dropped, with no name, so it is a line with no height.
  await page.locator('.seq-message').dblclick({ force: true })
  await page.getByLabel('Message').fill('notify(): void')
  await page.keyboard.press('Enter')
  // The menu of a lifeline has the same groups as the menu of a box on the other diagrams.
  await page.locator('.seq-head').first().click({ button: 'right' })
  {
    const shape = await menuShape()
    assertGroups(shape, 'the menu of a lifeline')
    assert.deepEqual(shape, ['Rename', '-', 'Show usages', '-', 'Remove from diagram', 'Delete from model'])
  }
  await page.keyboard.press('Escape')
  // Empty space has a menu too, with what Add offers and Select all, and a bar has none of its own.
  await page.locator('.sequence-page').click({ button: 'right', position: { x: 600, y: 500 } })
  {
    const shape = await menuShape()
    assertGroups(shape, 'the menu of empty space in a sequence diagram')
    assert.ok(shape.includes('Add class') && shape.includes('Add actor'), 'empty space should offer to add a class or actor')
  }
  await page.keyboard.press('Escape')
  await page.locator('.seq-message').click({ button: 'right' })
  assert.equal(await menuShortcut('Delete'), 'Delete', 'the menu of a message should show its key')
  await page.getByRole('menuitem', { name: 'Add return' }).click() // A call can be answered with a return.
  await eventually(async () => (await page.locator('.seq-message').count()) === 2, 'a return should be added under the call')
  await page.keyboard.press('Escape')
  // Select all picks every message, and an arrow key moves what is picked a step, as one undo step.
  await page.keyboard.press('Control+a')
  await page.locator('section.diagram[data-picked="2"]').waitFor()
  const messageLine = () => page.locator('.seq-arrow').first().getAttribute('d')
  const lineBefore = await messageLine()
  await page.keyboard.press('ArrowDown')
  await eventually(async () => (await messageLine()) !== lineBefore, 'an arrow key should move the picked messages')
  await menuClick('undo')
  await eventually(async () => (await messageLine()) === lineBefore, 'the move should undo in one step')
  // A message can be asynchronous: a solid line with an open arrowhead, where a call has a filled one and a return is dashed. Choosing
  // it again makes it a call, and Undo puts it back.
  {
    const first = page.locator('.seq-message').first()
    const arrow = first.locator('.seq-arrow')
    const dashes = () => arrow.evaluate((el) => getComputedStyle(el).strokeDasharray)
    assert.equal(await arrow.getAttribute('marker-end'), 'url(#seq-call)', 'a call has a filled arrowhead')
    await page.keyboard.press('Escape')
    await first.click({ button: 'right', force: true })
    await page.getByRole('menuitemradio', { name: 'Asynchronous', exact: true }).click()
    await eventually(async () => (await first.getAttribute('class')).includes('async'), 'the message should become asynchronous')
    assert.equal(await arrow.getAttribute('marker-end'), 'url(#seq-return)', 'an asynchronous message has an open arrowhead')
    assert.equal(await dashes(), 'none', 'an asynchronous message is a solid line')
    await first.click({ button: 'right', force: true })
    assert.equal(await page.getByRole('menuitemradio', { name: 'Asynchronous', exact: true }).getAttribute('aria-checked'), 'true')
    await page.getByRole('menuitemradio', { name: 'Asynchronous', exact: true }).click()
    await eventually(async () => !(await first.getAttribute('class')).includes('async'), 'choosing it again should make it a call')
    assert.equal(await arrow.getAttribute('marker-end'), 'url(#seq-call)')
    await page.keyboard.press('Escape')
    await first.click({ button: 'right', force: true })
    await page.getByRole('menuitemradio', { name: 'Asynchronous', exact: true }).click()
    await eventually(async () => (await first.getAttribute('class')).includes('async'), 'it should be asynchronous again')
    await menuClick('undo')
    await eventually(async () => !(await first.getAttribute('class')).includes('async'), 'one Undo should put the call back')
    await page.keyboard.press('Escape')
  }
  // The end of a picked message can be dragged to another lifeline. The words stay, and one Undo puts the message back, and Redo again.
  {
    await addFromMenu('Add class')
    await page.locator('.seq-head').nth(2).waitFor()
    await page.keyboard.press('Escape')
    const first = page.locator('.seq-message').first()
    const arrow = first.locator('.seq-arrow')
    const pathBefore = await arrow.getAttribute('d')
    const wordsBefore = await page.locator('.seq-label').allInnerTexts()
    const lifeline = (i) => page.locator('.seq-lifeline > line.seq-hit').nth(i)
    const endOf = async (d) => Number(d.match(/H(-?[\d.]+)/)[1])
    await first.click({ force: true })
    const handle = page.locator('.seq-message.selected .seq-end').nth(1)
    await handle.waitFor()
    assert.equal(await page.locator('.seq-message.selected .seq-end').count(), 2, 'a picked message has a handle at each end')
    const from = await centre(handle)
    const target = await centre(lifeline(2))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(target.x, from.y, { steps: 12 })
    await page.mouse.up()
    const lifelineX = Number(await lifeline(2).getAttribute('x1'))
    await eventually(async () => Math.abs((await endOf(await arrow.getAttribute('d'))) - lifelineX) < 1, 'the end should be joined to the lifeline it was dropped on')
    assert.deepEqual(await page.locator('.seq-label').allInnerTexts(), wordsBefore, 'the words should stay')
    await menuClick('undo')
    await eventually(async () => (await arrow.getAttribute('d')) === pathBefore, 'one Undo should put the message back')
    await menuClick('redo')
    await eventually(async () => Math.abs((await endOf(await arrow.getAttribute('d'))) - lifelineX) < 1, 'Redo should join it again')
    await menuClick('undo')
    await eventually(async () => (await arrow.getAttribute('d')) === pathBefore, 'Undo should put it back again')
    // Let go anywhere but a lifeline and the message is left as it was.
    await first.click({ force: true })
    const again = await centre(page.locator('.seq-message.selected .seq-end').nth(1))
    await page.mouse.move(again.x, again.y)
    await page.mouse.down()
    await page.mouse.move(again.x + 70, again.y + 60, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.equal(await arrow.getAttribute('d'), pathBefore, 'a drop that is not on a lifeline should leave the message as it was')
    await page.keyboard.press('Escape')
  }
  // Several messages move together. Shift and click adds a message to what is picked, or takes it out. Dragging one of several picked takes
  // the others with it, by the same distance, and one Undo puts them all back.
  {
    const messages = page.locator('.seq-message')
    const yOf = async (i) => Number((await messages.nth(i).locator('.seq-arrow').getAttribute('d')).match(/M[-\d.]+,([-\d.]+)/)[1])
    const hit = (i) => centre(messages.nth(i).locator('.seq-hit'))
    const withShift = async (point) => {
      await page.keyboard.down('Shift')
      await page.mouse.click(point.x, point.y)
      await page.keyboard.up('Shift')
    }
    await page.keyboard.press('Escape')
    const before = [await yOf(0), await yOf(1)]
    const first = await hit(0)
    const second = await hit(1)
    await page.mouse.click(first.x, first.y)
    await page.locator('section.diagram[data-picked="1"]').waitFor()
    await withShift(second)
    await page.locator('section.diagram[data-picked="2"]').waitFor()
    await withShift(second)
    await page.locator('section.diagram[data-picked="1"]').waitFor()
    await withShift(second)
    await page.locator('section.diagram[data-picked="2"]').waitFor()
    await page.mouse.move(first.x, first.y)
    await page.mouse.down()
    await page.mouse.move(first.x, first.y + 90, { steps: 10 })
    await eventually(async () => (await yOf(1)) > before[1] + 20, 'the other picked message should follow while it is dragged')
    await page.mouse.up()
    await eventually(async () => (await yOf(0)) > before[0] + 20, 'the messages should be moved down')
    const moved = [await yOf(0), await yOf(1)]
    assert.equal(moved[0] - before[0], moved[1] - before[1], 'both messages should move by the same distance')
    assert.equal(await page.locator('section.diagram[data-picked="2"]').count(), 1, 'both should still be picked')
    await menuClick('undo')
    await eventually(async () => (await yOf(0)) === before[0] && (await yOf(1)) === before[1], 'one Undo should put both back')
    // Escape in the middle of the drag leaves them where they were.
    await page.mouse.move(first.x, first.y)
    await page.mouse.down()
    await page.mouse.move(first.x, first.y + 60, { steps: 6 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.deepEqual([await yOf(0), await yOf(1)], before, 'Escape should stop the drag')
    // A message that is not one of those picked is dragged alone.
    await page.keyboard.press('Escape')
    await page.mouse.click(first.x, first.y)
    await page.mouse.move(first.x, first.y)
    await page.mouse.down()
    await page.mouse.move(first.x, first.y + 90, { steps: 10 })
    await page.mouse.up()
    await eventually(async () => (await yOf(0)) > before[0] + 20, 'a single message should still be dragged')
    assert.equal(await yOf(1), before[1], 'the other message should stay')
    await menuClick('undo')
    await eventually(async () => (await yOf(0)) === before[0], 'one Undo should put it back')
    await page.keyboard.press('Escape')
  }
  // Dragging any picked item, a message or a bar, moves everything that is picked, by the same distance. Dragging one that is not picked
  // moves only that item. Escape stops the drag, and one Undo puts everything back.
  {
    const messages = page.locator('.seq-message')
    const bar = page.locator('.seq-bar')
    const yOf = async (i) => Number((await messages.nth(i).locator('.seq-arrow').getAttribute('d')).match(/M[-\d.]+,([-\d.]+)/)[1])
    const barTop = async () => Number(await bar.getAttribute('y'))
    const all = async () => [await yOf(0), await yOf(1), await barTop()]
    // A point of the bar that nothing else lies over, so a press picks the bar.
    const onBar = () => bar.evaluate((el) => {
      const box = el.getBoundingClientRect()
      for (let y = 3; y < box.height - 3; y += 3) {
        const at = { x: box.x + box.width / 2, y: box.y + y }
        if (document.elementsFromPoint(at.x, at.y)[0] === el) return at
      }
      return null
    })
    const dragBy = async (from, dy, steps = 10) => {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x, from.y + dy, { steps })
    }
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Add activation bar', exact: true }).click()
    await bar.waitFor()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+a')
    await page.locator('section.diagram[data-picked="3"]').waitFor() // The two messages and the bar.
    const before = await all()
    const grab = await onBar()
    await dragBy(grab, 90)
    await eventually(async () => (await yOf(0)) > before[0] + 20, 'the messages should follow the bar that is dragged')
    await page.mouse.up()
    await eventually(async () => (await barTop()) > before[2] + 20, 'the bar should be moved down')
    const moved = await all()
    assert.deepEqual(moved.map((y, i) => y - before[i]), [moved[0] - before[0], moved[0] - before[0], moved[0] - before[0]], 'everything picked should move by the same distance')
    assert.equal(await page.locator('section.diagram[data-picked="3"]').count(), 1, 'all of it should still be picked')
    await menuClick('undo')
    await eventually(async () => (await all()).every((y, i) => y === before[i]), 'one Undo should put everything back')
    // Escape in the middle of the drag leaves everything where it was.
    const again = await onBar()
    await dragBy(again, 60, 6)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.deepEqual(await all(), before, 'Escape should stop the drag')
    // A bar that is not picked is dragged alone, and a message that is not picked is dragged alone.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)
    const alone = await onBar()
    await dragBy(alone, 90)
    await page.mouse.up()
    await eventually(async () => (await barTop()) > before[2] + 20, 'a bar that is not picked should be dragged')
    assert.deepEqual([await yOf(0), await yOf(1)], [before[0], before[1]], 'the messages should stay when only the bar is dragged')
    await menuClick('undo')
    await eventually(async () => (await barTop()) === before[2], 'one Undo should put the bar back')
    await page.keyboard.press('Control+a')
    await page.locator('section.diagram[data-picked="3"]').waitFor()
    const loose = await centre(messages.nth(0).locator('.seq-hit'))
    await page.keyboard.press('Escape')
    await page.mouse.click(loose.x, loose.y)
    await dragBy(loose, 90)
    await page.mouse.up()
    await eventually(async () => (await yOf(0)) > before[0] + 20, 'a message that is not picked should be dragged')
    assert.deepEqual([await yOf(1), await barTop()], [before[1], before[2]], 'the others should stay when only one is dragged')
    await menuClick('undo')
    await eventually(async () => (await all()).every((y, i) => y === before[i]), 'one Undo should put it back')
    await menuClick('undo') // The bar that was added for this.
    await page.keyboard.press('Escape')
  }
  // Fragments: alt, loop and opt, from Add. A new one wraps the messages that are picked, its condition is typed in at once, and it can be
  // moved, resized and edited. What is inside it stays where it is, it never gets smaller than the least size, and the dividing line of an
  // alt stays inside it. Ctrl+A picks it, a box dragged over empty space picks it only when it holds the whole of it, and deleting it leaves
  // what is inside.
  {
    const fragments = page.locator('.seq-fragment')
    // They are drawn largest first with the picked one last, so a fragment is found by the order it was made in.
    const fragmentAt = (i) => page.locator(`.seq-fragment[data-number="${i}"]`)
    const messages = page.locator('.seq-message')
    const addFragmentOf = async (kind) => {
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Fragment', exact: true }).click()
      await page.getByRole('menuitem', { name: kind, exact: true }).click()
    }
    const box = (i) => fragmentAt(i).locator('.seq-fragment-box').evaluate((el) => ({ x: Number(el.getAttribute('x')), y: Number(el.getAttribute('y')), width: Number(el.getAttribute('width')), height: Number(el.getAttribute('height')) }))
    const screenBox = (i) => fragmentAt(i).locator('.seq-fragment-box').boundingBox()
    const dividerY = (i) => fragmentAt(i).locator('.seq-fragment-else').evaluate((el) => Number(el.getAttribute('y1')))
    const messageYs = async () => (await messages.evaluateAll((els) => els.map((el) => el.querySelector('.seq-arrow').getAttribute('d')))).map((d) => Number(d.match(/M[-\d.]+,([-\d.]+)/)[1]))
    const scaleOf = async () => (await screenBox(0)).width / (await box(0)).width
    const dragBy = async (from, dx, dy, steps = 10) => {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + dx, from.y + dy, { steps })
    }
    const withShift = async (point) => {
      await page.keyboard.down('Shift')
      await page.mouse.click(point.x, point.y)
      await page.keyboard.up('Shift')
    }
    const topEdge = async (i, fraction = 0.7) => {
      const b = await screenBox(i)
      return { x: b.x + b.width * fraction, y: b.y }
    }
    const text = (i) => fragmentAt(i).locator('text').allTextContents()

    // An alt wraps the two messages that are picked, and its condition is typed in at once.
    await page.keyboard.press('Escape')
    const ys = await messageYs()
    const first = await centre(messages.nth(0).locator('.seq-hit'))
    const second = await centre(messages.nth(1).locator('.seq-hit'))
    await page.mouse.click(first.x, first.y)
    await withShift(second)
    await page.locator('section.diagram[data-picked="2"]').waitFor()
    await addFragmentOf('Alt')
    await page.getByLabel('Condition', { exact: true }).fill('in stock')
    await page.keyboard.press('Enter')
    await eventually(async () => (await fragments.count()) === 1, 'a fragment should be added')
    assert.deepEqual(await text(0), ['alt', '[in stock]', '[else]'], 'an alt shows its keyword, its condition and the text of its second part')
    const wrapped = await box(0)
    assert.ok(ys.every((y) => y > wrapped.y && y < wrapped.y + wrapped.height), 'the fragment should wrap the messages that were picked')
    assert.deepEqual(await messageYs(), ys, 'adding a fragment should not move the messages')
    assert.equal(await fragmentAt(0).evaluate((el) => el.classList.contains('selected')), true, 'the new fragment should be picked')
    const scale = await scaleOf()

    // The condition is edited by double-clicking the tab, and the text of the second part by double-clicking it.
    await page.keyboard.press('Escape')
    await fragmentAt(0).locator('.seq-fragment-tab').dblclick()
    await page.getByLabel('Condition', { exact: true }).fill('sold out')
    assert.ok(!(await text(0)).includes('[in stock]'), 'the condition that is being typed in should not be drawn as well')
    await page.keyboard.press('Enter')
    await eventually(async () => (await text(0)).includes('[sold out]'), 'double-clicking the tab should edit the condition')
    const elseText = await centre(fragmentAt(0).locator('text', { hasText: '[else]' }))
    await page.mouse.dblclick(elseText.x, elseText.y)
    await page.getByLabel('Else condition').fill('in stock')
    await page.keyboard.press('Enter')
    await eventually(async () => (await text(0)).includes('[in stock]'), 'double-clicking the text of the second part should edit it')

    // Moved by its border, it goes alone: the messages inside stay. One Undo puts it back, and Escape stops the drag.
    const before = await box(0)
    await page.keyboard.press('Escape')
    await dragBy(await topEdge(0), 0, 60 * 1)
    await page.mouse.up()
    await eventually(async () => (await box(0)).y > before.y + 20, 'dragging the border should move the fragment')
    assert.deepEqual(await messageYs(), ys, 'what is inside should stay where it is')
    assert.equal((await box(0)).height, before.height, 'moving should not change the size')
    await menuClick('undo')
    await eventually(async () => (await box(0)).y === before.y, 'one Undo should put the fragment back')
    await dragBy(await topEdge(0), 0, 60)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.equal((await box(0)).y, before.y, 'Escape should stop the drag')

    // Resized by its handles, never below the least size.
    await fragmentAt(0).locator('.seq-fragment-tab').click()
    const handles = page.locator('.seq-fragment.selected .seq-size')
    assert.equal(await handles.count(), 8, 'a picked fragment has a handle on each corner and side')
    await dragBy(await centre(handles.nth(7)), 40 * scale, 30 * scale)
    await page.mouse.up()
    await eventually(async () => (await box(0)).width > before.width + 20, 'the corner handle should make the fragment bigger')
    await menuClick('undo')
    await eventually(async () => (await box(0)).width === before.width, 'one Undo should put the size back')
    await dragBy(await centre(handles.nth(0)), 5000 * scale, 5000 * scale, 6)
    await page.mouse.up()
    await page.waitForTimeout(200)
    const small = await box(0)
    assert.ok(small.width >= 120 && small.height >= 80, `a fragment should never be smaller than 120 by 80, but is ${small.width} by ${small.height}`)
    assert.ok((await dividerY(0)) >= small.y + 30 && (await dividerY(0)) <= small.y + small.height - 30, 'the dividing line should stay inside after the fragment is made small')
    await menuClick('undo')
    await eventually(async () => (await box(0)).width === before.width, 'Undo should put the size back again')

    // The dividing line of an alt is dragged up and down, and stays a least part from the top and bottom.
    const line = () => centre(fragmentAt(0).locator('.seq-fragment-else-hit'))
    const lineBefore = await dividerY(0)
    await dragBy(await line(), 0, -5000 * scale, 6)
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.ok((await dividerY(0)) >= before.y + 30, 'the line should not go above the least part')
    await menuClick('undo')
    await eventually(async () => (await dividerY(0)) === lineBefore, 'Undo should put the line back')
    await dragBy(await line(), 0, 5000 * scale, 6)
    await page.mouse.up()
    await page.waitForTimeout(200)
    assert.ok((await dividerY(0)) <= before.y + before.height - 30, 'the line should not go below the least part')
    await menuClick('undo')
    await eventually(async () => (await dividerY(0)) === lineBefore, 'Undo should put the line back again')

    // A loop and an opt, with nothing picked, go across the lifelines, one under the other, and have no dividing line.
    await page.keyboard.press('Escape')
    await addFragmentOf('Loop')
    await page.getByLabel('Condition', { exact: true }).fill('each item')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await addFragmentOf('Opt')
    await page.keyboard.press('Escape')
    await eventually(async () => (await fragments.count()) === 3, 'a loop and an opt should be added')
    assert.deepEqual(await text(1), ['loop', '[each item]'])
    assert.deepEqual(await text(2), ['opt'])
    assert.equal(await fragmentAt(1).locator('.seq-fragment-else').count(), 0, 'a loop has no dividing line')
    assert.notEqual((await box(1)).y, (await box(2)).y, 'fragments added one after the other should not lie exactly over each other')

    // Ctrl+A picks fragments as well, and dragging one of several that are picked moves all of them, the messages as well.
    await page.keyboard.press('Control+a')
    await page.locator('section.diagram[data-picked="5"]').waitFor() // Two messages and three fragments.
    const groupBefore = [await box(0), await box(1), await box(2)]
    const yBefore = await messageYs()
    await dragBy(await topEdge(1), 0, 50 * scale)
    await page.mouse.up()
    await eventually(async () => (await box(1)).y > groupBefore[1].y + 10, 'the fragments should be moved down')
    const moved = [await box(0), await box(1), await box(2)]
    const delta = moved[1].y - groupBefore[1].y
    assert.deepEqual(moved.map((b, i) => b.y - groupBefore[i].y), [delta, delta, delta], 'every fragment should move by the same distance')
    assert.deepEqual((await messageYs()).map((y, i) => y - yBefore[i]), [delta, delta], 'the messages should move with them')
    await menuClick('undo')
    await eventually(async () => (await box(1)).y === groupBefore[1].y, 'one Undo should put everything back')

    // A box dragged over empty space picks a fragment only when it holds the whole of it.
    await page.keyboard.press('Escape')
    const b1 = await screenBox(1)
    const pane = await page.locator('.react-flow__pane').boundingBox()
    const start = { x: Math.max(pane.x + 6, b1.x - 30), y: b1.y - 25 }
    await dragBy(start, b1.x + b1.width * 0.5 - start.x, b1.y + b1.height * 0.5 - start.y)
    await page.mouse.up()
    await page.waitForTimeout(150)
    assert.equal(await fragmentAt(1).evaluate((el) => el.classList.contains('selected')), false, 'a box that holds only part of a fragment should not pick it')
    await page.keyboard.press('Escape')
    await dragBy(start, b1.x + b1.width + 30 - start.x, b1.y + b1.height + 30 - start.y)
    await page.mouse.up()
    await eventually(async () => await fragmentAt(1).evaluate((el) => el.classList.contains('selected')), 'a box that holds the whole of a fragment should pick it')

    // Deleting a fragment leaves what is inside it, and Undo brings it back.
    await page.keyboard.press('Escape')
    await fragmentAt(2).locator('.seq-fragment-tab').click()
    await page.keyboard.press('Delete')
    await eventually(async () => (await fragments.count()) === 2, 'Delete should take the fragment that is picked')
    assert.equal(await messages.count(), 2, 'the messages should stay when a fragment is deleted')
    await menuClick('undo')
    await eventually(async () => (await fragments.count()) === 3, 'one Undo should bring the fragment back')
    // The right-click menu of a fragment.
    await fragmentAt(2).locator('.seq-fragment-tab').click({ button: 'right' })
    assert.deepEqual(await menuShape(), ['Edit condition', '-', 'Delete'], 'the menu of an opt')
    await page.keyboard.press('Escape')
    await fragmentAt(0).locator('.seq-fragment-tab').click({ button: 'right' })
    assert.deepEqual(await menuShape(), ['Edit condition', 'Edit else condition', '-', 'Delete'], 'the menu of an alt')
    await page.getByRole('menuitem', { name: /^Delete/ }).click()
    await eventually(async () => (await fragments.count()) === 2, 'Delete in the menu should take the fragment')
    await menuClick('undo')
    await eventually(async () => (await fragments.count()) === 3, 'Undo should bring it back')

    // The properties panel has the condition, and the second condition for an alt.
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    {
      const panel = page.locator('section[data-panel="properties"]')
      await page.keyboard.press('Escape')
      await fragmentAt(0).locator('.seq-fragment-tab').click()
      await panel.getByText('Alt fragment', { exact: true }).waitFor()
      assert.equal(await panel.getByLabel('Condition', { exact: true }).inputValue(), 'sold out')
      await panel.getByLabel('Condition', { exact: true }).fill('in stock')
      await eventually(async () => (await text(0)).includes('[in stock]'), 'typing the condition in the panel should change the fragment')
      await panel.getByLabel('Else condition').fill('sold out')
      await eventually(async () => (await text(0)).includes('[sold out]'), 'typing the else condition in the panel should change the fragment')
      await fragmentAt(1).locator('.seq-fragment-tab').click()
      await panel.getByText('Loop fragment', { exact: true }).waitFor()
      assert.equal(await panel.getByLabel('Else condition').count(), 0, 'a loop has no second condition')
    }
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await page.locator('section[data-panel="properties"]').waitFor({ state: 'detached' })

    // Only the alt is kept, and the file holds it.
    await page.keyboard.press('Escape')
    await fragmentAt(2).locator('.seq-fragment-tab').click()
    await withShift(await topEdge(1))
    await page.keyboard.press('Delete')
    await eventually(async () => (await fragments.count()) === 1, 'the loop and the opt should be deleted')
    assert.equal(await messages.count(), 2)
    await page.keyboard.press('Escape')

    // A fragment inside another, sharing its top and left edges, so both tabs are in the same corner. The smaller is drawn on top, the picked one
    // is drawn last, and both can be picked and edited.
    {
      const order = () => fragments.evaluateAll((els) => els.map((el) => el.dataset.number))
      const tabText = (i) => fragmentAt(i).locator('text').allTextContents()
      await page.mouse.click((await centre(messages.nth(0).locator('.seq-hit'))).x, (await centre(messages.nth(0).locator('.seq-hit'))).y)
      await addFragmentOf('Opt')
      await page.getByLabel('Condition', { exact: true }).fill('inner')
      await page.keyboard.press('Enter')
      await eventually(async () => (await fragments.count()) === 2, 'the inner fragment should be added')
      const outer = await box(0)
      const inner = await box(1)
      assert.ok(inner.x === outer.x && inner.y === outer.y && inner.height < outer.height, 'the inner fragment should share the top left corner and be smaller')
      await page.keyboard.press('Escape')
      assert.deepEqual(await order(), ['0', '1'], 'the larger fragment should be drawn first and the smaller on top')

      // Pressing the shared corner picks the one on top, and the border where only the larger one is picks the larger one, which is then drawn last.
      await fragmentAt(1).locator('.seq-fragment-tab').click()
      await eventually(async () => (await fragmentAt(1).evaluate((el) => el.classList.contains('selected'))), 'the smaller fragment should be picked by its tab')
      await page.keyboard.press('Escape')
      const bottom = await screenBox(0)
      await page.mouse.click(bottom.x + bottom.width * 0.7, bottom.y + bottom.height)
      await eventually(async () => (await fragmentAt(0).evaluate((el) => el.classList.contains('selected'))), 'the larger fragment should be picked by its bottom border')
      assert.deepEqual(await order(), ['1', '0'], 'the picked fragment should be drawn last')

      // The larger one is on top now, so its tab can be edited, and when it is left the smaller one can be edited too.
      await fragmentAt(0).locator('.seq-fragment-tab').dblclick()
      await page.getByLabel('Condition', { exact: true }).fill('outer')
      await page.keyboard.press('Enter')
      await eventually(async () => (await tabText(0)).includes('[outer]'), 'the larger fragment should be edited')
      await page.keyboard.press('Escape')
      await fragmentAt(1).locator('.seq-fragment-tab').dblclick()
      await page.getByLabel('Condition', { exact: true }).fill('inner two')
      await page.keyboard.press('Enter')
      await eventually(async () => (await tabText(1)).includes('[inner two]'), 'the smaller fragment should be edited')
      assert.ok((await tabText(0)).includes('[outer]'), 'editing the smaller fragment should leave the larger as it was')
      await page.keyboard.press('Escape')
      await fragmentAt(1).locator('.seq-fragment-tab').click()
      await page.keyboard.press('Delete')
      await eventually(async () => (await fragments.count()) === 1, 'the inner fragment should be deleted')
      await page.keyboard.press('Escape')
      await fragmentAt(0).locator('.seq-fragment-tab').dblclick()
      await page.getByLabel('Condition', { exact: true }).fill('in stock')
      await page.keyboard.press('Enter')
      await eventually(async () => (await tabText(0)).includes('[in stock]'), 'the larger fragment has its condition back')
      await page.keyboard.press('Escape')
    }
  }
  // The properties panel says what kind of thing a picked message or bar is.
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  {
    const panel = page.locator('section[data-panel="properties"]')
    await page.keyboard.press('Escape')
    await page.locator('.seq-message').first().click({ force: true })
    await panel.getByText('Message', { exact: true }).waitFor()
    assert.equal(await panel.getByText('Nothing selected').count(), 0, 'a picked message should not say nothing is selected')
    // Its words, its kind, its operation and the lifelines it joins are in the panel, and changing them is one Undo step.
    {
      const words = panel.getByLabel('Text', { exact: true })
      const before = await words.inputValue()
      assert.ok(before.length > 0, 'the panel should show the words of the message')
      assert.match(await panel.locator('.panel-ends').innerText(), /^\S.* → \S.*$/, 'the panel should say which lifelines the message joins')
      assert.equal(await panel.getByLabel('Kind').inputValue(), 'call')
      await words.fill(`${before}X`)
      await page.keyboard.press('Enter')
      await eventually(async () => (await page.locator('.seq-message').first().textContent()).includes(`${before}X`), 'the words should change on the diagram')
      await menuClick('undo')
      await eventually(async () => !(await page.locator('.seq-message').first().textContent()).includes(`${before}X`), 'Undo should put the words back')
      await page.locator('.seq-message').first().click({ force: true })
      await panel.getByLabel('Kind').selectOption('async')
      await eventually(async () => (await page.locator('.seq-message.async').count()) === 1 || (await panel.getByLabel('Kind').inputValue()) === 'async', 'the kind should change')
      await menuClick('undo')
      await page.locator('.seq-message').first().click({ force: true })
      await eventually(async () => (await panel.getByLabel('Kind').inputValue()) === 'call', 'Undo should put the kind back')
    }
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Add activation bar', exact: true }).click()
    await panel.getByText('Activation bar', { exact: true }).waitFor()
    await menuClick('undo')
    await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  await page.locator('section[data-panel="properties"]').waitFor({ state: 'detached' })
  // Delete from model on the lifeline that receives the messages takes the lifeline, leaves the messages where they were, and one Undo
  // brings it all back. The checks of the project file below show that it was saved the same way.
  await page.keyboard.press('Escape')
  const lifelinesBefore = await page.locator('.seq-head').count()
  await page.locator('.seq-head').nth(1).click({ button: 'right' })
  const gone = page.getByRole('menuitem', { name: /^Delete from model/ })
  assert.match(await gone.innerText(), /On Sequence/, 'the menu should say where the element is used')
  await gone.click()
  await confirmDelete()
  await eventually(async () => (await page.locator('.seq-head').count()) === lifelinesBefore - 1, 'the lifeline should be deleted')
  assert.equal(await page.locator('.seq-message').count(), 2, 'the messages should stay')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.seq-head').count()) === lifelinesBefore, 'one Undo should bring the lifeline back')
  await eventually(async () => (await messageLine()) === lineBefore, 'the message should be on the lifeline again')
  assert.equal(await page.locator('.seq-message').count(), 2)
  // Taking the operations off the class that receives a call leaves the call as it was, drawn and worded the same, and one Undo brings
  // the operation back. The checks of the project file below show that the call names the operation again.
  const wordsOf = () => page.locator('.seq-label').allInnerTexts()
  const wordsBefore = await wordsOf()
  await addDiagramFromMenu('Class diagram')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Add NewClass/ }).nth(1).click() // The second class is the one that receives the call.
  await page.locator('.class-node').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Remove operations', exact: true }).click()
  await page.locator('.sidebar').getByRole('button', { name: /^Sequence \d+$/ }).click()
  await page.locator('.seq-message').first().waitFor({ state: 'attached' })
  assert.deepEqual(await wordsOf(), wordsBefore, 'the call should keep its words when the operation is taken off the class')
  assert.equal(await page.locator('.seq-message').count(), 2, 'the messages should stay')
  await menuClick('undo')
  await page.waitForTimeout(300)
  assert.deepEqual(await wordsOf(), wordsBefore)
  await app.close()

  const sequenceDb = new Database(sequenceFile, { readonly: true })
  const sequence = sequenceDb.prepare("SELECT messages, bars FROM diagram WHERE type = 'sequence'").get()
  const sent = JSON.parse(sequence.messages)
  assert.deepEqual(sent.map((m) => m.kind), ['call', 'return'])
  assert.equal(JSON.parse(sequence.bars).length, 0, 'a message should not add a bar')
  const savedFragments = JSON.parse(sequenceDb.prepare("SELECT fragments FROM diagram WHERE type = 'sequence'").get().fragments)
  assert.equal(savedFragments.length, 1, 'the alt should be saved')
  assert.deepEqual([savedFragments[0].kind, savedFragments[0].condition, savedFragments[0].elseCondition], ['alt', 'in stock', 'sold out'])
  assert.ok(savedFragments[0].elseAt > savedFragments[0].top && savedFragments[0].elseAt < savedFragments[0].bottom)
  const operations = sequenceDb.prepare("SELECT properties FROM element WHERE type = 'class'").all().flatMap((r) => JSON.parse(r.properties).operations)
  assert.deepEqual(operations.map((o) => [o.name, o.type]), [['notify', 'void']], 'the call should have made the operation on the class that got it')
  assert.equal(sent[0].operationId, operations[0].id)
  sequenceDb.close()

  fs.rmSync(sequenceFile)
})

section('untitled', [], async () => {
  // Untitled project: New project asks for no location, and only Save picks one.
  const dataDir = path.join(os.tmpdir(), `aekumi-userdata-${Date.now()}`)
  const untitledDir = path.join(dataDir, 'untitled')
  const savedFile = path.join(os.tmpdir(), `aekumi-saved-${Date.now()}.aekumi`)
  const copyFile = path.join(os.tmpdir(), `aekumi-copy-${Date.now()}.aekumi`)
  const launchClean = async () => {
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', `--user-data-dir=${dataDir}`] })
    page = await app.firstWindow()
  }
  const answer = (button) => page.getByRole('alertdialog').getByRole('button', { name: button }).click()
  const leftover = () => (fs.existsSync(untitledDir) ? fs.readdirSync(untitledDir).length : 0)
  const addClassNode = async () => {
    await addFromMenu('Add class')
    await page.locator('.class-node').waitFor()
  }

  await launchClean()
  await page.getByRole('button', { name: 'New project' }).click()
  await page.waitForFunction(() => document.title === 'Untitled - Aekumi')
  assert.equal(leftover(), 1)

  // The Inter font comes with the app, so the text looks the same on every machine.
  assert.equal(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('14px "Inter Variable"'))), true)

  // With no changes, closing does not ask and removes the temporary file.
  await menuClick('close')
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal(leftover(), 0)

  // With changes, Cancel keeps working and Don't Save discards.
  await page.getByRole('button', { name: 'New project' }).click()
  await addClassNode()
  await menuClick('close')
  await page.getByRole('alertdialog', { name: 'Save changes to Untitled?' }).waitFor()
  await answer('Cancel')
  await page.locator('.class-node').waitFor()
  await menuClick('close') // Escape answers Cancel too.
  await page.getByRole('alertdialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('alertdialog').waitFor({ state: 'detached' })
  await page.locator('.class-node').waitFor()
  await menuClick('close')
  await answer("Don't Save")
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal(leftover(), 0)

  // Save moves the project to the chosen file, and undo still works afterwards.
  await page.getByRole('button', { name: 'New project' }).click()
  await addClassNode()
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, savedFile)
  await openMenu('File')
  await page.getByRole('menuitem', { name: /^Save(?! as)/ }).click()
  await page.waitForFunction((t) => document.title === t, `${path.basename(savedFile, '.aekumi')} - Aekumi`)
  assert.equal(fs.existsSync(`${savedFile}.lock`), true)
  assert.equal(leftover(), 0)
  await menuClick('undo')
  await page.locator('.class-node').waitFor({ state: 'detached' })
  await menuClick('redo')
  await page.locator('.class-node').waitFor()

  // Save as copies the project to a new file and carries on in the copy. The old file stays and is unlocked.
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, copyFile)
  await openMenu('File')
  await page.getByRole('menuitem', { name: /^Save as/ }).click()
  await page.waitForFunction((t) => document.title === t, `${path.basename(copyFile, '.aekumi')} - Aekumi`)
  assert.equal(fs.existsSync(copyFile), true)
  assert.equal(fs.existsSync(`${copyFile}.lock`), true)
  assert.equal(fs.existsSync(`${savedFile}.lock`), false)
  assert.equal(fs.existsSync(savedFile), true)
  await page.locator('.class-node').waitFor()

  // Home lists the projects that were opened or saved, and clicking one opens it.
  await menuClick('close')
  await page.getByRole('button', { name: 'New project' }).waitFor()
  await page.getByRole('button', { name: path.basename(savedFile, '.aekumi') }).waitFor()
  await page.getByRole('button', { name: path.basename(copyFile, '.aekumi') }).click()
  await page.waitForFunction((t) => document.title === t, `${path.basename(copyFile, '.aekumi')} - Aekumi`)
  await page.locator('.class-node').waitFor()
  await app.close()
  fs.rmSync(copyFile)

  const savedDb = new Database(savedFile, { readonly: true })
  assert.equal(savedDb.prepare('SELECT COUNT(*) AS n FROM element').get().n, 1)
  savedDb.close()
  fs.rmSync(savedFile)

  // Closing the window with unsaved work asks first, and Don't Save leaves nothing behind.
  await launchClean()
  await page.getByRole('button', { name: 'New project' }).click()
  await addClassNode()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()) // Like clicking the window's close button.
  // The click closes the window, so Playwright may report the page as gone; that is the expected result.
  await Promise.all([app.waitForEvent('close'), answer("Don't Save").catch(() => {})])
  assert.equal(leftover(), 0)

  // Ends the app and everything it started the hard way, like a crash, and waits until it has really gone. Killing only
  // the main process leaves the others running for a while, and they keep the project file open.
  const crash = async () => {
    const main = app.process()
    const gone = new Promise((resolve) => main.once('exit', resolve))
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(main.pid), '/T', '/F'])
    else main.kill('SIGKILL')
    await gone
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  // A crash leaves the untitled project behind. Home offers to restore it, and an empty one is not offered.
  await launchClean()
  await page.getByRole('button', { name: 'New project' }).click()
  await addClassNode()
  await crash()
  assert.equal(leftover(), 1)
  await launchClean()
  await page.getByRole('button', { name: 'Restore' }).click()
  await page.locator('.class-node').waitFor()
  await page.waitForFunction(() => document.title === 'Untitled - Aekumi')
  await crash() // Crashes again before it was saved, and the project is offered again.
  await launchClean()
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.getByRole('button', { name: 'Restore' }).waitFor({ state: 'detached' })
  assert.equal(leftover(), 0)
  await app.close()
  fs.rmSync(dataDir, { recursive: true, force: true })
  fs.rmSync(settingsDir, { recursive: true, force: true })
})

section('savefail', [], async () => {
  // A file that cannot be written: the change stays on screen, a banner says so, and closing asks first.
  ;({ app, page } = await launch())
  const answer = (button) => page.getByRole('alertdialog').getByRole('button', { name: button }).click()
  let banner, nodes
  const find = () => {
    banner = page.locator('.save-banner')
    nodes = page.locator('.class-node')
  }
  find()

  await addFromMenu('Add class')
  await nodes.first().waitFor()
  assert.equal(await banner.count(), 0, 'there should be no banner while writing works')

  // From here on the main process refuses to write, until the flag is turned off. The real handler is kept, so writing can work again.
  await app.evaluate(({ ipcMain }) => {
    const real = ipcMain._invokeHandlers.get('project:write')
    if (!real) throw new Error('the write handler was not found')
    globalThis.failWrites = true
    ipcMain.removeHandler('project:write')
    ipcMain.handle('project:write', (event, ops) => {
      if (globalThis.failWrites) throw new Error('SQLITE_FULL')
      return real(event, ops)
    })
  })
  await addFromMenu('Add class')
  await banner.waitFor()
  assert.match(await banner.innerText(), /Changes are not saved\.\s*The disk is full\./)
  assert.equal(await nodes.count(), 2, 'the change should stay on screen')

  // Retry while it still fails keeps the banner.
  await banner.getByRole('button', { name: 'Retry' }).click()
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await banner.count(), 1)

  // Closing the project asks first, and Cancel keeps everything.
  await menuClick('close')
  await page.getByRole('alertdialog', { name: 'Some changes are not saved' }).waitFor()
  await answer('Cancel')
  await page.getByRole('alertdialog').waitFor({ state: 'detached' })
  assert.equal(await nodes.count(), 2)
  assert.equal(await banner.count(), 1)

  // So does the window's close button.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await page.getByRole('alertdialog', { name: 'Some changes are not saved' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('alertdialog').waitFor({ state: 'detached' })
  assert.equal(await nodes.count(), 2)

  // When writing works again, Retry writes the held change and the banner goes.
  await app.evaluate(() => { globalThis.failWrites = false })
  await banner.getByRole('button', { name: 'Retry' }).click()
  await banner.waitFor({ state: 'detached' })
  await app.close()
  const saved = new Database(file, { readonly: true })
  assert.equal(saved.prepare('SELECT COUNT(*) AS n FROM element').get().n, 2, 'the held change should be in the file')
  saved.close()

  // Leave anyway closes the project and drops what was not saved.
  ;({ app, page } = await launch())
  find()
  await nodes.first().waitFor()
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('project:write')
    ipcMain.handle('project:write', () => { throw new Error('SQLITE_FULL') })
  })
  await addFromMenu('Add class')
  await banner.waitFor()
  await menuClick('close')
  await answer('Leave anyway')
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal(await banner.count(), 0, 'the banner should go when the project is closed')
  await app.close()
  const after = new Database(file, { readonly: true })
  assert.equal(after.prepare('SELECT COUNT(*) AS n FROM element').get().n, 2, 'what was left behind should not be in the file')
  after.close()
  fs.rmSync(file, { force: true })
  fs.rmSync(`${file}.lock`, { force: true })
  fs.rmSync(settingsDir, { recursive: true, force: true })
})

section('toolbar', ['quick'], async () => {
  // Toolbar: the app's own menus and Undo and Redo buttons, the keyboard shortcuts, and the themed window.
  const toolbarFile = path.join(os.tmpdir(), `aekumi-toolbar-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', toolbarFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  const windowState = await app.evaluate(({ BrowserWindow, nativeTheme }) => ({
    theme: nativeTheme.themeSource,
    nativeMenuBarShown: BrowserWindow.getAllWindows()[0].isMenuBarVisible(),
  }))
  assert.deepEqual(windowState, { theme: 'system', nativeMenuBarShown: false })
})

section('tooltips', [], async () => {
  const toolbarFile = path.join(os.tmpdir(), `aekumi-toolbar-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', toolbarFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await page.locator('.sidebar').waitFor() // The project is open when the sidebar is there.
  // Tooltips: one themed tooltip, after a short wait for the pointer and at once for the keyboard. Buttons that are switched off have one too, with the shortcut
  // next to the name. It goes away with Escape, while a button is pressed and while a menu is open, and there are no native ones beside it.
  {
    const tip = page.locator('.tooltip')
    const away = () => page.mouse.move(600, 500)
    const over = async (locator) => {
      const b = await locator.boundingBox()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
    }
    assert.equal(await page.locator('[title]').count(), 0, 'nothing should have a native tooltip')
    const undo = page.getByRole('button', { name: 'Undo' })
    assert.equal(await undo.isDisabled(), true)
    await over(undo)
    await page.waitForTimeout(80)
    assert.equal(await tip.count(), 0, 'the tooltip should wait a little')
    await tip.waitFor()
    assert.equal(await tip.locator('.tooltip-shortcut').innerText(), 'Ctrl+Z', 'a button that is switched off should be described, with its shortcut')
    assert.ok((await tip.innerText()).startsWith('Undo'))
    // From one button to the next, the next is described at once, without the wait.
    await over(page.getByRole('button', { name: 'Redo' }))
    await page.locator('.tooltip', { hasText: 'Redo' }).waitFor({ timeout: 120 })
    assert.equal(await tip.locator('.tooltip-shortcut').innerText(), 'Ctrl+Y')
    await page.keyboard.press('Escape')
    assert.equal(await tip.count(), 0, 'Escape should put the tooltip away')
    await away()

    // The button in the title bar is described in full, inside the window.
    await over(page.getByRole('button', { name: 'Settings', exact: true }))
    await tip.waitFor()
    assert.ok((await tip.innerText()).includes('Ctrl+,'))
    const shownAt = await tip.boundingBox()
    const size = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
    assert.ok(shownAt.x >= 0 && shownAt.y >= 0 && shownAt.x + shownAt.width <= size.width && shownAt.y + shownAt.height <= size.height, 'a tooltip in the title bar should not be cut off')
    assert.equal(await page.getByRole('button', { name: 'Settings', exact: true }).getAttribute('title'), null)
    await away()
    await tip.waitFor({ state: 'detached' })

    // A row in the sidebar says what it is and its whole name.
    const row = page.locator('.sidebar .row-text').first()
    await over(row)
    await tip.waitFor()
    assert.ok(/^(Class|Architecture|Use case|Sequence) diagram: /.test(await tip.innerText()), 'a diagram row should say what kind of diagram it is')
    await away()
    await tip.waitFor({ state: 'detached' })

    // The search finds by the type as well as the name, in any order of the words.
    const search = page.getByLabel('Search', { exact: true })
    await search.fill('class')
    assert.equal(await page.locator('.sidebar-empty').count(), 0, 'the search should find classes by their type')
    await search.fill('diagram class')
    assert.equal(await page.locator('.sidebar-empty').count(), 0, 'the words of a search can be in any order')
    await search.fill('class zzzz')
    await page.locator('.sidebar-empty').waitFor()
    await search.fill('')
    await page.locator('.sidebar-empty').waitFor({ state: 'detached' })

    // A button that is pressed or has a menu open is not described.
    await over(page.getByRole('button', { name: 'Board', exact: true }))
    await page.waitForTimeout(700)
    assert.equal(await tip.count(), 0, 'a button with words on it needs no tooltip')
    await over(page.getByRole('button', { name: 'Align' }))
    await tip.waitFor()
    assert.equal(await tip.innerText(), 'Align', 'a button with only a picture should be described by its name')
    await away()
    await openMenu('View')
    await over(page.getByRole('button', { name: 'Menu' }))
    await page.waitForTimeout(700)
    assert.equal(await tip.count(), 0, 'nothing should be described while a menu is open')
    await page.keyboard.press('Escape')
    await away()

    // The keyboard describes at once.
    // The Model and Board switch is between the menu and Settings, so the key is pressed from the switch.
    await page.getByRole('button', { name: 'Board', exact: true }).focus()
    await page.keyboard.press('Tab')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Settings')
    await tip.waitFor({ timeout: 1000 })
    assert.ok((await tip.innerText()).startsWith('Settings'), 'moving to a button with the keyboard should describe it at once')
    await page.keyboard.press('Escape')
    assert.equal(await tip.count(), 0)
    await page.mouse.click(600, 500)
  }

  // The title bar uses the app's own grey.
  await page.locator('.titlebar').waitFor()
  const colourOf = (selector) => page.evaluate((sel) => getComputedStyle(document.querySelector(sel)).backgroundColor, selector)
  const appGrey = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  assert.equal(await colourOf('.titlebar'), appGrey)

  // Undo and Redo buttons start disabled, and work once there is something to undo.
  assert.equal(await page.getByRole('button', { name: 'Undo' }).isDisabled(), true)
  await addFromMenu('Add class')
  await page.locator('.class-node').waitFor()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.locator('.class-node').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Redo' }).click()
  await page.locator('.class-node').waitFor()

  // The keyboard shortcuts still work with the native menu bar hidden. Real key presses need a visible,
  // focused window, so they are only pressed with SHOW_WINDOWS=1. Otherwise the shortcuts are checked as registered.
  if (process.env.SHOW_WINDOWS) {
    const pressKey = (key) => app.evaluate(({ BrowserWindow }, k) => {
      const window = BrowserWindow.getAllWindows()[0]
      window.focus()
      const contents = window.webContents
      contents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: ['control'] })
      contents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: ['control'] })
    }, key)
    await pressKey('z')
    await page.locator('.class-node').waitFor({ state: 'detached' })
    await pressKey('y')
    await page.locator('.class-node').waitFor()
  } else {
    const shortcuts = await app.evaluate(({ Menu }) =>
      ['new', 'open', 'save', 'close', 'undo', 'redo'].map((id) => Menu.getApplicationMenu().getMenuItemById(id).accelerator),
    )
    assert.deepEqual(shortcuts, ['CmdOrCtrl+N', 'CmdOrCtrl+O', 'CmdOrCtrl+S', 'CmdOrCtrl+W', 'CmdOrCtrl+Z', 'CmdOrCtrl+Shift+Z'])
  }
})

section('menus', [], async () => {
  const toolbarFile = path.join(os.tmpdir(), `aekumi-toolbar-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', toolbarFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await page.locator('.sidebar').waitFor() // The project is open when the sidebar is there.
  // View menu: the grid, with the keyboard to move through items.
  await openMenu('View')
  await page.getByRole('menuitemcheckbox', { name: 'Grid', exact: true }).click()
  await page.locator('.page-grid').waitFor({ state: 'detached' })
  await openMenu('View')
  await page.getByRole('menuitemcheckbox', { name: 'Grid', exact: true }).click()
  await page.locator('.page-grid').waitFor()
  // The mode can be switched to dark and back in Settings, which is a View menu item and has a button at the end of the title bar.
  await openMenu('View')
  assert.equal(await page.getByRole('menuitemcheckbox', { name: 'Dark theme' }).count(), 0, 'the View menu should not have a Dark theme item any more')
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Back to project' }).click()
  await page.mouse.move(700, 500)
  await setMode('Dark')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await setMode('Light')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await page.getByRole('button', { name: 'Menu' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.activeElement.textContent === 'File')
  await page.keyboard.press('ArrowRight') // Opens the File list.
  await page.waitForFunction(() => document.activeElement.textContent.startsWith('New project'))
  await page.keyboard.press('ArrowLeft') // Goes back to the name.
  await page.waitForFunction(() => document.activeElement.textContent === 'File')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight') // Opens the Edit list.
  await page.getByRole('menuitem', { name: /^Undo/ }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('menuitem', { name: /^Undo/ }).waitFor({ state: 'detached' })

  // File menu: Close project is enabled with a project open, and ends on Home with the menu still there.
  await openMenu('File')
  await page.getByRole('menuitem', { name: /^Close project/ }).click()
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Board', exact: true }).isVisible(), false) // The view switch is for projects.
  await openMenu('File')
  assert.equal(await page.getByRole('menuitem', { name: /^Save(?! as)/ }).isDisabled(), true)
  assert.equal(await page.getByRole('menuitem', { name: /^Close project/ }).isDisabled(), true)
  await app.close()
  fs.rmSync(toolbarFile, { force: true })
})

section('canvas', [], async () => {
  // Canvas: dragging selects and Ctrl+drag pans, a selected group moves as one undo step, and the sidebar resizes.
  const canvasFile = path.join(os.tmpdir(), `aekumi-canvas-${Date.now()}.aekumi`)
  const launchCanvas = async () => {
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', canvasFile, settingsFlag] })
    page = await app.firstWindow()
    await page.bringToFront() // Keys such as Ctrl only reach a window that has focus.
  }
  await launchCanvas()
  await addFromMenu('Add class')
  await addFromMenu('Add class')
  const classNodes = page.locator('.react-flow__node')
  await classNodes.nth(1).waitFor()
  assert.equal(await page.locator('.react-flow__attribution').count(), 0, 'the React Flow attribution should not be on the canvas')

  const paneBox = await page.locator('.react-flow__pane').boundingBox()
  const viewportStyle = () => page.locator('.react-flow__viewport').getAttribute('style')
  const dragMouse = async (from, to) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.mouse.up()
  }
  const middleOf = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  const leftEdges = async () => [(await classNodes.nth(0).boundingBox()).x, (await classNodes.nth(1).boundingBox()).x]
  await page.waitForTimeout(600) // Wait for the classes to be measured.
  const viewBefore = await viewportStyle()

  // Dragging on empty canvas draws a selection box around both classes and does not pan.
  await dragMouse({ x: paneBox.x + 20, y: paneBox.y + 20 }, { x: paneBox.x + paneBox.width - 60, y: paneBox.y + paneBox.height - 60 })
  await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 2, 'both classes should be selected')
  assert.equal(await viewportStyle(), viewBefore)

  // Dragging one of the selected classes moves both, and one Undo puts both back.
  const xBefore = await leftEdges()
  const grab = await middleOf(classNodes.nth(1))
  await dragMouse(grab, { x: grab.x + 80, y: grab.y })
  await eventually(async () => {
    const moved = (await leftEdges()).map((x, i) => x - xBefore[i])
    return moved.every((d) => d > 50) && Math.abs(moved[0] - moved[1]) <= 2
  }, 'both selected nodes should move together')
  await page.getByRole('button', { name: 'Undo' }).click()
  await eventually(async () => (await leftEdges()).every((x, i) => Math.abs(x - xBefore[i]) <= 2), 'one Undo should restore both nodes')

  // Ctrl+drag on empty canvas pans.
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.
  await page.keyboard.down('Control')
  await dragMouse({ x: paneBox.x + paneBox.width - 160, y: paneBox.y + 60 }, { x: paneBox.x + paneBox.width - 60, y: paneBox.y + 160 }) // Down and right, so the classes stay in view.
  await page.keyboard.up('Control')
  await eventually(async () => (await viewportStyle()) !== viewBefore, 'Ctrl+drag should pan the canvas')

  // Right-click menu: Rename, Remove from diagram (the element stays in the model), and Delete from model for an element on no diagram.
  const cornerOf = { button: 'right', position: { x: 20, y: 10 } } // The second class overlaps the first, so click clear of it.
  await classNodes.nth(0).click(cornerOf)
  await page.getByRole('menuitem', { name: /^Rename/ }).click()
  await page.getByLabel('Edit name').fill('Customer')
  await page.keyboard.press('Enter')
  await classNodes.nth(0).getByText('Customer').waitFor()
  await classNodes.nth(1).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Remove from diagram/ }).click()
  await eventually(async () => (await classNodes.count()) === 1, 'the class should leave the diagram')
  const orphanRow = page.locator('.sidebar li').filter({ hasText: 'NewClass' })
  await eventually(async () => (await orphanRow.count()) === 1, 'the element should stay in the Elements list') // Still in the model.
  await orphanRow.first().click({ button: 'right' })
  const orphanDelete = page.getByRole('menuitem', { name: /^Delete from model/ })
  assert.match(await orphanDelete.textContent(), /On no diagram/)
  await orphanDelete.click()
  await confirmDelete()
  await eventually(async () => (await orphanRow.count()) === 0, 'the element should be deleted from the model')

  // Editing a class: Tab walks down the name, the attributes and the operations, and ends on a blank row.
  await page.keyboard.press('Escape')
  await classNodes.nth(0).click({ position: { x: 20, y: 10 } })
  await page.keyboard.press('F2') // Renames the selected class.
  await page.getByLabel('Edit name').fill('Invoice')
  await page.keyboard.press('Tab') // To a new attribute, because there are none yet.

  // The hint in an empty row is clearly lighter than the text, and the row being typed on is tinted.
  const look = await page.getByLabel('Edit attribute').evaluate((el) => ({
    hint: getComputedStyle(el, '::before').color,
    text: getComputedStyle(el.closest('ul')).color,
    row: getComputedStyle(el.closest('li')).backgroundColor,
    focused: document.hasFocus(),
  }))
  const brightness = (rgb) => rgb.match(/\d+/g).slice(0, 3).reduce((total, n) => total + Number(n), 0)
  assert.ok(brightness(look.hint) > brightness(look.text) + 90, `the hint ${look.hint} should be lighter than the text ${look.text}`)
  if (look.focused) assert.notEqual(look.row, 'rgba(0, 0, 0, 0)', 'the row being typed on should be tinted') // A window without focus has no focused row.

  await page.getByLabel('Edit attribute').fill('id: string')
  await page.keyboard.press('Tab') // Saves it and opens another blank row.
  await page.getByLabel('Edit attribute').fill('total: number')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab') // A blank attribute row moves on to the operations.
  await page.getByLabel('Edit operation').waitFor()
  await page.keyboard.press('Tab') // A blank row at the very end goes on to the next class, which is this one when it is alone.
  await page.getByLabel('Edit operation').waitFor({ state: 'detached' })
  await page.getByLabel('Edit name').waitFor()
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.react-flow')), true, 'Tab should stay on the diagram')
  await page.keyboard.press('Escape')
  await classNodes.nth(0).getByText('id: string').waitFor()
  await classNodes.nth(0).getByText('total: number').waitFor()
  assert.equal(await classNodes.nth(0).locator('.class-attributes li').count(), 2)

  // Clicking the operations of the selected class starts a new line, and a visibility symbol is kept in front.
  await classNodes.nth(0).locator('.class-operations').click()
  await page.getByLabel('Edit operation').fill('+ add(item): void')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await classNodes.nth(0).getByText('+ add(item): void').waitFor()

  // Backspace on an empty attribute deletes it.
  await classNodes.nth(0).getByText('total: number').dblclick()
  await page.getByLabel('Edit attribute').fill('')
  await page.keyboard.press('Backspace')
  await classNodes.nth(0).getByText('total: number').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')

  // A class can be turned into a boundary, control or entity class from its right-click menu, and back to none.
  const rightClickClass = (name) => classNodes.nth(0).click({ button: 'right', position: { x: 20, y: 10 } }).then(() => page.getByRole('menuitem', { name }).click())
  await rightClickClass('Turn into')
  await page.getByRole('menuitemradio', { name: 'Boundary' }).click()
  await classNodes.nth(0).locator('.class-stereotype').getByText('«boundary»').waitFor()
  await rightClickClass('Turn into')
  await page.getByRole('menuitemradio', { name: 'None' }).click()
  await classNodes.nth(0).locator('.class-stereotype').waitFor({ state: 'detached' })

  // A class does not have to have attributes or operations. They can be removed from the right-click menu and added back.
  await rightClickClass('Remove operations')
  await classNodes.nth(0).locator('.class-operations').waitFor({ state: 'detached' })
  await classNodes.nth(0).locator('.class-attributes').waitFor()
  await rightClickClass('Add operations')
  await classNodes.nth(0).locator('.class-operations').waitFor()

  // Double-clicking an empty list starts a new line, even on a class that was not selected.
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.
  await classNodes.nth(0).locator('.class-operations').dblclick() // Empty, because the list was just added back.
  await page.getByLabel('Edit operation').waitFor()
  await page.keyboard.press('Escape')

  // Dragging a top corner inwards cannot make a class smaller than its content, and it does not move the class.
  await classNodes.nth(0).click({ position: { x: 20, y: 10 } })
  const topBefore = (await classNodes.nth(0).boundingBox()).y
  const topLeft = await middleOf(page.locator('.react-flow__resize-control.handle.top.left'))
  await dragMouse(topLeft, { x: topLeft.x + 30, y: topLeft.y + 40 })
  await page.waitForTimeout(300)
  assert.ok(Math.abs((await classNodes.nth(0).boundingBox()).y - topBefore) < 3, 'a class at its least height should stay where it is')

  // A selected class can be resized by its corners and edges, and one Undo puts it back.
  await classNodes.nth(0).click({ position: { x: 20, y: 10 } })
  const widthBefore = (await classNodes.nth(0).boundingBox()).width
  const corner = await middleOf(page.locator('.react-flow__resize-control.handle.bottom.right'))
  await dragMouse(corner, { x: corner.x + 80, y: corner.y + 40 })
  await eventually(async () => (await classNodes.nth(0).boundingBox()).width > widthBefore + 60, 'dragging a corner should make the class wider')
  await menuClick('undo')
  await eventually(async () => Math.abs((await classNodes.nth(0).boundingBox()).width - widthBefore) < 2, 'Undo should bring back the old size')

  // Clicking the name of a selected class renames it, and Escape leaves it as it was.
  await classNodes.nth(0).locator('.class-name').click()
  await page.getByLabel('Edit name').fill('ignored')
  await page.keyboard.press('Escape')
  await classNodes.nth(0).getByText('Invoice').waitFor()

  // Holding Ctrl ignores the anchors: the line ends where it is dropped on the edge of a class.
  await addFromMenu('Add class') // A second class to connect to.
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const dropOn = await classNodes.nth(1).boundingBox()
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection, because a selected box has no dots to start from.
  const startFrom = await middleOf(classNodes.nth(0).locator('.anchor[data-handleid="top-0.5"]'))
  await page.keyboard.down('Control')
  await dragMouse(startFrom, { x: dropOn.x + dropOn.width * 0.3, y: dropOn.y + dropOn.height - 5 })
  await page.keyboard.up('Control')
  await page.locator('.react-flow__edge').waitFor({ state: 'attached' }) // A straight line has no width, so it never counts as visible.

  // A selected line has a toolbar. Choosing a shape for an end can change the kind of line, and the rest changes how it looks.
  const linePath = page.locator('.react-flow__edge-path').first()
  await page.locator('.react-flow__edge').first().focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Start end' }).click()
  await page.getByRole('menuitemradio', { name: 'Filled diamond (Composition)' }).click()
  await eventually(async () => (await linePath.getAttribute('marker-start')) !== null, 'a composition should have a diamond at its start')
  await page.getByLabel('Width').fill('3')
  await eventually(async () => (await linePath.evaluate((el) => el.style.strokeWidth)) === '3', 'the width should change')

  await page.getByRole('button', { name: 'Straight' }).click() // Lines bend at right angles to begin with, so the button offers to make this one straight.
  await page.getByRole('button', { name: 'Elbow' }).click()
  await page.getByRole('button', { name: 'Straight' }).waitFor()
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.

  // An end of a selected line can be dragged onto another class, and one Undo puts it back.
  await addFromMenu('Add class')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const thirdClass = classNodes.nth(2)
  const thirdStart = await thirdClass.boundingBox()
  await dragMouse({ x: thirdStart.x + 20, y: thirdStart.y + 10 }, { x: paneBox.x + paneBox.width - 150, y: paneBox.y + paneBox.height - 100 })
  await page.waitForTimeout(300)
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.
  await page.locator('.react-flow__edge').first().focus() // The keyboard selects the line, whatever lies over it.
  await page.keyboard.press('Enter')
  const pickedPath = page.locator('.react-flow__edge.selected .react-flow__edge-path')
  await pickedPath.waitFor({ state: 'attached' })
  const pathBeforeMove = await pickedPath.getAttribute('d')
  const endGrip = await middleOf(page.locator('.line-end-handle').nth(1))
  const thirdNow = await thirdClass.boundingBox()
  // An end that is dragged onto the box at the other end of the line is allowed for a class: the line becomes a loop on that box, and one Undo puts it back.
  {
    const first = await classNodes.nth(0).boundingBox()
    const grip = await middleOf(page.locator('.line-end-handle').nth(1))
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    // A point of the first class that no other box lies over.
    const free = await classNodes.nth(0).evaluate((node) => {
      const box = node.closest('.react-flow__node').getBoundingClientRect()
      for (let y = 8; y < box.height; y += 8)
        for (let x = 8; x < box.width; x += 8) {
          const top = document.elementsFromPoint(box.x + x, box.y + y).find((el) => el.classList.contains('react-flow__node'))
          if (top === node.closest('.react-flow__node')) return { x: box.x + x, y: box.y + y }
        }
      return null
    })
    await page.mouse.move(free.x, free.y, { steps: 12 })
    await page.waitForTimeout(150)
    assert.equal(await page.locator('.refusal-tip').count(), 0, 'a class can be joined to itself, so nothing should be refused')
    assert.notEqual(await pickedPath.evaluate((el) => el.style.color), 'var(--danger)', 'the line should not be red')
    await page.mouse.up()
    await eventually(async () => (await pickedPath.getAttribute('d')) !== pathBeforeMove, 'the line should become a loop on the box')
    await menuClick('undo')
    await eventually(async () => (await pickedPath.getAttribute('d')) === pathBeforeMove, 'one Undo should put the line back')
  }
  // With Ctrl held, an end is drawn on the edge of the box exactly under the pointer, with nothing snapping to a cross. Ctrl can be pressed and let go
  // of while dragging, and the line follows at once. Let go with Ctrl held, the end stays where the preview was.
  {
    // A point inside the third class, away from every cross, and a little way in from its edge.
    const spot = await thirdClass.evaluate((node) => {
      const el = node.closest('.react-flow__node')
      const box = el.getBoundingClientRect()
      const crosses = [...el.querySelectorAll('.react-flow__handle[data-handleid]')].map((h) => { const r = h.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
      for (let y = 10; y < box.height - 10; y += 4)
        for (let x = 10; x < box.width - 10; x += 4) {
          const p = { x: box.x + x, y: box.y + y }
          const edge = Math.min(x, y, box.width - x, box.height - y)
          if (edge >= 10 && crosses.every((c) => Math.hypot(c.x - p.x, c.y - p.y) > 32) && document.elementsFromPoint(p.x, p.y).find((e) => e.classList.contains('react-flow__node')) === el) return p
        }
      return null
    })
    assert.ok(spot, 'there should be a place on the class that is not near a cross')
    // Without Ctrl, dropped on the class away from every cross, the end goes to the nearest cross, and the line is drawn there before it is let go.
    {
      const grip = await middleOf(page.locator('.line-end-handle').nth(1))
      await page.mouse.move(grip.x, grip.y)
      await page.mouse.down()
      await page.mouse.move(spot.x, spot.y, { steps: 12 })
      await page.waitForTimeout(150)
      const preview = await pickedPath.getAttribute('d')
      await page.mouse.up()
      await eventually(async () => (await pickedPath.getAttribute('d')) !== pathBeforeMove, 'the end should be joined to the nearest cross')
      assert.equal(await pickedPath.getAttribute('d'), preview, 'the line should be drawn where the end is placed before it is let go')
      await menuClick('undo')
      await eventually(async () => (await pickedPath.getAttribute('d')) === pathBeforeMove, 'one Undo should put the end back')
    }
    const grip = await middleOf(page.locator('.line-end-handle').nth(1))
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(spot.x, spot.y, { steps: 12 })
    await page.waitForTimeout(150)
    const snapped = await pickedPath.getAttribute('d')
    await page.keyboard.down('Control')
    await eventually(async () => (await pickedPath.getAttribute('d')) !== snapped, 'pressing Ctrl in the middle of a drag should put the end on the edge')
    const onEdge = await pickedPath.getAttribute('d')
    await page.keyboard.up('Control')
    await eventually(async () => (await pickedPath.getAttribute('d')) === snapped, 'letting go of Ctrl in the middle of a drag should bring back the normal end')
    await page.keyboard.down('Control')
    await eventually(async () => (await pickedPath.getAttribute('d')) === onEdge)
    await page.mouse.up()
    await page.keyboard.up('Control')
    await eventually(async () => (await pickedPath.getAttribute('d')) !== pathBeforeMove, 'the end should be joined where it was let go')
    await menuClick('undo')
    await eventually(async () => (await pickedPath.getAttribute('d')) === pathBeforeMove, 'one Undo should put the end back')
  }
  await dragMouse(endGrip, { x: thirdNow.x + thirdNow.width / 2, y: thirdNow.y + thirdNow.height / 2 })
  await eventually(async () => (await pickedPath.getAttribute('d')) !== pathBeforeMove, 'dragging the end of a line onto another class should join it there')
  await menuClick('undo')
  await eventually(async () => (await pickedPath.getAttribute('d')) === pathBeforeMove, 'Undo should put the end back')
  await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.

  // A class can have a line to itself, drawn as a loop round the outside. It is dragged out of a class and let go on the same class, far enough
  // that a slip is not a line. It has no elbow or reverse, is one of four kinds, follows the box, and its ends can be moved.
  {
    const edges = page.locator('.react-flow__edge')
    const node = classNodes.nth(2)
    const dot = (id) => node.locator(`.anchor[data-handleid="${id}"]`)
    const panel = page.locator('section[data-panel="properties"]')
    const before = await edges.count()
    const nodeId = await node.getAttribute('data-id')
    const loop = page.locator(`.react-flow__edge[aria-label="Edge from ${nodeId} to ${nodeId}"]`)
    const pathOf = () => loop.locator('.react-flow__edge-path')
    const hold = async (fromId, toPoint, steps = 10) => {
      await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection, so the dots can be reached.
      const from = await centre(dot(fromId))
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + 30, from.y - 30, { steps: 5 })
      await page.mouse.move(toPoint.x, toPoint.y, { steps })
    }

    // A slip, from one cross to the next one on the same side, is not a line.
    await hold('right-0.5', await centre(dot('right-0.25')))
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await edges.count(), before, 'a press that slips onto the next cross should not make a line')

    // Dragged from a cross to another cross of the same class, it is made, and goes round the outside.
    await hold('right-0.25', await centre(dot('top-0.75')))
    assert.equal(await page.locator('.refusal-tip').count(), 0, 'a class can be joined to itself, so nothing should be refused')
    await page.mouse.up()
    await eventually(async () => (await edges.count()) === before + 1, 'a line from a class to itself should be made')
    const outside = async () => {
      const line = await pathOf().boundingBox()
      const box = await node.boundingBox()
      return line.x + line.width > box.x + box.width + 10 && line.y < box.y - 10
    }
    assert.ok(await outside(), 'the line should go round the outside of the box')
    const loopPath = await pathOf().getAttribute('d')
    assert.ok((loopPath.match(/L/g) ?? []).length >= 3, 'a loop has right angles, so more than one corner')
    await menuClick('undo')
    await eventually(async () => (await edges.count()) === before, 'one Undo should take the line away')
    await menuClick('redo')
    await eventually(async () => (await edges.count()) === before + 1, 'Redo should bring it back')

    // Let go on the box itself, it ends on the cross nearest where it is dropped.
    await menuClick('undo')
    await eventually(async () => (await edges.count()) === before)
    const body = await node.boundingBox()
    await hold('bottom-0.5', { x: body.x + body.width - 12, y: body.y + body.height / 2 }, 14)
    await page.mouse.up()
    await eventually(async () => (await edges.count()) === before + 1, 'letting go on the box should make the line too')
    await menuClick('undo')
    await eventually(async () => (await edges.count()) === before)
    await menuClick('redo')
    await eventually(async () => (await edges.count()) === before + 1)

    // Picked, it has no elbow, and in the panel no right angles and no reverse, and is one of four kinds. Its text is drawn beside it.
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
    await loop.focus()
    await page.keyboard.press('Enter')
    await page.locator('.line-toolbar').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Elbow', exact: true }).count() + (await page.getByRole('button', { name: 'Straight', exact: true }).count()), 0, 'a loop is always at right angles')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await panel.getByLabel('Kind').waitFor()
    assert.deepEqual(await panel.getByLabel('Kind').locator('option').allTextContents(), ['Association', 'Aggregation', 'Composition', 'Dependency'], 'a class can join itself in four ways')
    assert.equal(await panel.getByLabel('Right angles').count(), 0)
    assert.equal(await panel.getByRole('button', { name: 'Reverse direction' }).isDisabled(), true, 'a line to itself has no other direction')
    await panel.getByLabel('Label', { exact: true }).fill('recurs here')
    await eventually(async () => (await page.locator('.line-label:not(.line-end-text)').allInnerTexts()).includes('recurs here'), 'the label should be drawn beside the loop')
    const label = await page.locator('.line-label:not(.line-end-text)', { hasText: 'recurs here' }).boundingBox()
    const box = await node.boundingBox()
    assert.ok(label.y + label.height / 2 < box.y || label.x > box.x + box.width, 'the label should be outside the box')
    // The numbers at the ends do not run into the label.
    await panel.getByLabel('Start multiplicity').fill('1')
    await panel.getByLabel('End multiplicity').fill('0..*')
    await eventually(async () => (await page.locator('.line-end-text', { hasText: '0..*' }).count()) >= 1, 'the numbers at the ends should be drawn')
    {
      const named = await page.locator('.line-label:not(.line-end-text)', { hasText: 'recurs here' }).boundingBox()
      for (const text of await page.locator('.line-end-text').all()) {
        const t = await text.boundingBox()
        assert.equal(named.x < t.x + t.width && t.x < named.x + named.width && named.y < t.y + t.height && t.y < named.y + named.height, false, 'the label of a loop should not cover a number at its end')
      }
    }
    await panel.getByLabel('Start multiplicity').fill('')
    await panel.getByLabel('End multiplicity').fill('')
    await panel.getByLabel('Label', { exact: true }).fill('')
    await panel.getByLabel('Kind').selectOption({ label: 'Composition' })
    await eventually(async () => (await pathOf().getAttribute('marker-start')) !== null, 'a composition has a diamond at its start')
    await menuClick('undo')
    await eventually(async () => (await pathOf().getAttribute('marker-start')) === null, 'Undo should put the kind back')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await panel.waitFor({ state: 'detached' })

    // An end can be moved to another cross of the same class, and one Undo puts it back.
    const shape = await pathOf().getAttribute('d')
    const grip = await middleOf(page.locator('.line-end-handle').nth(1))
    await dragMouse(grip, await centre(dot('left-0.5')))
    await eventually(async () => (await pathOf().getAttribute('d')) !== shape, 'an end should move to another cross of the box')
    await menuClick('undo')
    await eventually(async () => (await pathOf().getAttribute('d')) === shape, 'one Undo should put the end back')

    // An end cannot be moved onto the cross the other end is on, which would make the loop a flat line: it is refused, with the reason.
    {
      const keep = await pathOf().getAttribute('d')
      const fromCross = await centre(dot('bottom-0.5')) // The loop was drawn from the cross in the middle of the bottom.
      const toGrip = await middleOf(page.locator('.line-end-handle').nth(1))
      await page.mouse.move(toGrip.x, toGrip.y)
      await page.mouse.down()
      await page.mouse.move(fromCross.x, fromCross.y, { steps: 12 })
      await page.waitForTimeout(150)
      assert.equal(await page.locator('.refusal-tip').innerText(), 'Both ends cannot be on the same point', 'the cross of the other end should be refused, with the reason')
      await page.mouse.up()
      await page.waitForTimeout(300)
      assert.equal(await pathOf().getAttribute('d'), keep, 'the loop should be left as it was')
      assert.equal(await page.locator('.refusal-tip').count(), 0, 'the reason should go when the end is let go')
    }

    // It goes with the box.
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
    const loopBefore = await pathOf().boundingBox()
    const boxBefore = await node.boundingBox()
    const header = await centre(node.locator('.class-name'))
    await dragMouse(header, { x: header.x - 60, y: header.y + 50 })
    await eventually(async () => Math.abs((await node.boundingBox()).x - boxBefore.x) > 20, 'the box should move')
    const loopAfter = await pathOf().boundingBox()
    const boxAfter = await node.boundingBox()
    assert.ok(Math.abs(loopAfter.x - loopBefore.x - (boxAfter.x - boxBefore.x)) < 3 && Math.abs(loopAfter.y - loopBefore.y - (boxAfter.y - boxBefore.y)) < 3, 'the loop should move with the box')
    await menuClick('undo')
    await eventually(async () => Math.abs((await node.boundingBox()).x - boxBefore.x) < 1, 'one Undo should put the box back')
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
  }

  // A generalisation, or a realisation, joins two different classes. Dragging its end onto the class at the other end is refused: the line goes
  // red, says why, and is left as it was, a generalisation. It is not turned into an association.
  {
    // The line between two classes is found by its two ends, since the order of the lines on the page changes with what is picked, and a
    // loop could be the first one.
    const lineId = await page.evaluate(() => [...document.querySelectorAll('.react-flow__edge')].find((e) => { const ends = e.getAttribute('aria-label').match(/Edge from (.+) to (.+)/); return ends && ends[1] !== ends[2] })?.getAttribute('data-id'))
    const edge = page.locator(`.react-flow__edge[data-id="${lineId}"]`)
    const path = edge.locator('.react-flow__edge-path')
    const panel = page.locator('section[data-panel="properties"]')
    const freePoint = (i) => classNodes.nth(i).evaluate((node) => {
      const box = node.getBoundingClientRect()
      for (let y = 8; y < box.height; y += 8)
        for (let x = 8; x < box.width; x += 8) {
          const top = document.elementsFromPoint(box.x + x, box.y + y).find((el) => el.classList.contains('react-flow__node'))
          if (top === node) return { x: box.x + x, y: box.y + y }
        }
      return null
    })
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
    await edge.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await panel.getByLabel('Kind').selectOption({ label: 'Generalisation' })
    await panel.getByLabel('Kind').waitFor()
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await panel.waitFor({ state: 'detached' })
    const keep = await path.getAttribute('d')
    const grip = await middleOf(page.locator('.line-end-handle').nth(1))
    const other = await freePoint(0)
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(other.x, other.y, { steps: 12 })
    await page.waitForTimeout(150)
    assert.equal(await page.locator('.refusal-tip').innerText(), 'A generalisation cannot join a class to itself', 'a generalisation should say why it cannot join a class to itself')
    assert.equal(await path.evaluate((el) => el.style.color), 'var(--danger)', 'the line should be red over the class')
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert.equal(await path.getAttribute('d'), keep, 'the line should be left as it was')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    assert.equal(await panel.getByLabel('Kind').inputValue(), 'generalisation', 'it should still be a generalisation, and not an association')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await panel.waitFor({ state: 'detached' })
    await menuClick('undo') // The kind goes back to what it was.
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
  }

  // Align and Distribute sit in the toolbar after Undo and Redo. Align needs two boxes picked and Distribute three. Each one is a single
  // undo step, lines follow the boxes, and boxes line up by their edges and centres whatever their size.
  {
    const align = page.getByRole('button', { name: 'Align', exact: true })
    const distribute = page.getByRole('button', { name: 'Distribute', exact: true })
    const boxes = () => classNodes.evaluateAll((els) => els.map((el) => el.closest('.react-flow__node').getBoundingClientRect().toJSON()))
    const scale = async () => Number((await page.locator('.react-flow__viewport').getAttribute('style')).match(/scale\(([\d.]+)\)/)[1])
    const near = (a, b, tolerance, message) => assert.ok(Math.abs(a - b) <= tolerance, `${message}: ${a} and ${b} differ by more than ${tolerance}`)
    const arrangeBy = async (button, item) => {
      await button.click()
      await page.getByRole('menuitem', { name: item, exact: true }).click()
      await page.waitForTimeout(250)
    }
    const linePath = () => page.locator('.react-flow__edge-path').first().getAttribute('d')

    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.
    assert.equal((await align.isDisabled()) && (await distribute.isDisabled()), true, 'both should be off with nothing picked')
    // A point of a box that no other box lies over, so a click picks that box.
    const freePoint = (i) => classNodes.nth(i).evaluate((node) => {
      const box = node.getBoundingClientRect()
      for (let y = 8; y < box.height; y += 8)
        for (let x = 8; x < box.width; x += 8) {
          const top = document.elementsFromPoint(box.x + x, box.y + y).find((el) => el.classList.contains('react-flow__node'))
          if (top === node) return { x: box.x + x, y: box.y + y }
        }
      return null
    })
    const pick = async (i, modifiers = []) => {
      const at = await freePoint(i)
      await page.keyboard.down('Shift') // Held only when adding to what is picked.
      await page.keyboard.up('Shift')
      if (modifiers.length) await page.keyboard.down('Shift')
      await page.mouse.click(at.x, at.y)
      if (modifiers.length) await page.keyboard.up('Shift')
    }
    await pick(0)
    assert.equal(await align.isDisabled(), true, 'Align needs two boxes picked')
    await pick(1, ['Shift'])
    await eventually(async () => !(await align.isDisabled()), 'Align should be on with two boxes picked')
    assert.equal(await distribute.isDisabled(), true, 'Distribute needs three boxes picked')
    await pick(2, ['Shift'])
    await eventually(async () => !(await distribute.isDisabled()), 'Distribute should be on with three boxes picked')

    // Each way of lining up, by the size of the boxes. Positions are on a grid of 10, so an edge can be half a step out.
    const k = await scale()
    const slack = 5 * k + 1.5
    const pathBefore = await linePath()
    const original = await boxes()
    await arrangeBy(align, 'Left')
    let now = await boxes()
    for (const b of now) near(b.left, Math.min(...original.map((o) => o.left)), slack, 'Left should line the left edges up')
    assert.notEqual(await linePath(), pathBefore, 'the line should follow the boxes')
    await menuClick('undo')
    await eventually(async () => (await boxes()).every((b, i) => Math.abs(b.left - original[i].left) < 1 && Math.abs(b.top - original[i].top) < 1), 'one Undo should put every box back')
    await eventually(async () => (await linePath()) === pathBefore, 'one Undo should put the line back')

    await arrangeBy(align, 'Right')
    now = await boxes()
    for (const b of now) near(b.right, Math.max(...original.map((o) => o.right)), slack, 'Right should line the right edges up')
    await arrangeBy(align, 'Centre')
    now = await boxes()
    const centres = now.map((b) => (b.left + b.right) / 2)
    near(Math.max(...centres), Math.min(...centres), slack, 'Centre should line the centres up')
    await arrangeBy(align, 'Top')
    now = await boxes()
    for (const b of now) near(b.top, Math.min(...now.map((o) => o.top)), slack, 'Top should line the top edges up')
    await arrangeBy(align, 'Bottom')
    now = await boxes()
    for (const b of now) near(b.bottom, Math.max(...now.map((o) => o.bottom)), slack, 'Bottom should line the bottom edges up')
    await arrangeBy(align, 'Middle')
    now = await boxes()
    const middles = now.map((b) => (b.top + b.bottom) / 2)
    near(Math.max(...middles), Math.min(...middles), slack, 'Middle should line the middles up')

    // Distribute: the same gap between one box and the next. The first and last stay where they are.
    // Undo until the boxes are back where they began. A step that moved nothing is not a step, so the count is not fixed.
    for (let i = 0; i < 8; i++) {
      if ((await boxes()).every((b, j) => Math.abs(b.left - original[j].left) < 1 && Math.abs(b.top - original[j].top) < 1)) break
      await menuClick('undo')
      await page.waitForTimeout(150)
    }
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
    await pick(0)
    await pick(1, ['Shift'])
    await pick(2, ['Shift'])
    const spread = await boxes()
    const gapsOf = (list) => {
      const sorted = [...list].sort((a, b) => a.left - b.left)
      return sorted.slice(1).map((b, i) => b.left - sorted[i].right)
    }
    await arrangeBy(distribute, 'Horizontally')
    const evened = await boxes()
    const gaps = gapsOf(evened)
    near(Math.max(...gaps), Math.min(...gaps), 10 * k + 1.5, 'Horizontally should leave the same gap between boxes')
    const byLeft = (list) => [...list].sort((a, b) => a.left - b.left)
    near(byLeft(evened)[0].left, byLeft(spread)[0].left, 1, 'the first box should stay')
    near(byLeft(evened)[2].left, byLeft(spread)[2].left, 1, 'the last box should stay')
    await menuClick('undo')
    await eventually(async () => (await boxes()).every((b, i) => Math.abs(b.left - spread[i].left) < 1), 'one Undo should put every box back')
    await arrangeBy(distribute, 'Vertically')
    const downs = [...(await boxes())].sort((a, b) => a.top - b.top)
    const vgaps = downs.slice(1).map((b, i) => b.top - downs[i].bottom)
    near(Math.max(...vgaps), Math.min(...vgaps), 10 * k + 1.5, 'Vertically should leave the same gap between boxes')
    await menuClick('undo')

    // Size: Match width, height or both gives every picked box the largest, one undo step each, and Reset size lets them fit again.
    const size = page.getByRole('button', { name: 'Size', exact: true })
    const sizes = async () => (await boxes()).map((b) => [b.width, b.height])
    const sizeBy = async (item) => arrangeBy(size, item)
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)
    assert.equal(await size.isDisabled(), true, 'Size needs a box picked')
    await pick(0)
    await eventually(async () => !(await size.isDisabled()), 'Size should be on with a box picked')
    await size.click()
    assert.equal(await page.getByRole('menuitem', { name: 'Match width', exact: true }).isDisabled(), true, 'Match needs two boxes picked')
    assert.equal(await page.getByRole('menuitem', { name: 'Reset size', exact: true }).isDisabled(), false, 'Reset size works on one box')
    await page.keyboard.press('Escape')
    await pick(1, ['Shift'])
    await pick(2, ['Shift'])
    const natural = await sizes()
    await sizeBy('Match width')
    let now2 = await sizes()
    const widest = Math.max(...natural.map(([w]) => w))
    for (const [w] of now2) near(w, Math.ceil(widest / (10 * k)) * 10 * k, 10 * k + 1.5, 'Match width should give every box the widest width')
    near(Math.max(...now2.map(([w]) => w)), Math.min(...now2.map(([w]) => w)), 1.5, 'the widths should be the same')
    assert.deepEqual(now2.map(([, h]) => Math.round(h)), natural.map(([, h]) => Math.round(h)), 'Match width should not change the heights')
    await menuClick('undo')
    await eventually(async () => (await sizes()).every(([w, h], i) => Math.abs(w - natural[i][0]) < 1 && Math.abs(h - natural[i][1]) < 1), 'one Undo should put every width back')
    await sizeBy('Match height')
    now2 = await sizes()
    near(Math.max(...now2.map(([, h]) => h)), Math.min(...now2.map(([, h]) => h)), 1.5, 'Match height should make the heights the same')
    assert.ok(now2.every(([, h], i) => h >= natural[i][1] - 1), 'no box should be made smaller than its content')
    await menuClick('undo')
    await sizeBy('Match width and height')
    now2 = await sizes()
    near(Math.max(...now2.map(([w]) => w)), Math.min(...now2.map(([w]) => w)), 1.5, 'both: the widths should be the same')
    near(Math.max(...now2.map(([, h]) => h)), Math.min(...now2.map(([, h]) => h)), 1.5, 'both: the heights should be the same')
    await sizeBy('Reset size')
    await eventually(async () => (await sizes()).every(([w, h], i) => Math.abs(w - natural[i][0]) < 1 && Math.abs(h - natural[i][1]) < 1), 'Reset size should let every box fit its content again')
    await menuClick('undo')
    await page.waitForTimeout(250)
    now2 = await sizes()
    near(Math.max(...now2.map(([w]) => w)), Math.min(...now2.map(([w]) => w)), 1.5, 'one Undo should bring the matched widths back')
    await menuClick('undo')
    await menuClick('undo')
    await page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2) // Clears the selection.
  }

  // The properties panel is closed until it is opened. It shows the element or line that is picked, edits it as it is typed in, and the
  // text on a line is drawn on it. Reversing a line is one undo step, and the panel stays open the next time the app starts.
  {
    const panel = page.locator('section[data-panel="properties"]')
    const toggle = page.getByRole('button', { name: 'Right panels', exact: true })
    const lineText = (end) => page.locator(`.line-end-text[data-end="${end}"]`).innerText()
    const freePoint = (i) => classNodes.nth(i).evaluate((node) => {
      const box = node.getBoundingClientRect()
      for (let y = 8; y < box.height; y += 8)
        for (let x = 8; x < box.width; x += 8) {
          const top = document.elementsFromPoint(box.x + x, box.y + y).find((el) => el.classList.contains('react-flow__node'))
          if (top === node) return { x: box.x + x, y: box.y + y }
        }
      return null
    })
    const clear = () => page.mouse.click(paneBox.x + 10, paneBox.y + paneBox.height / 2)

    assert.equal(await panel.count(), 0, 'the panel should be closed to begin with')
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
    await toggle.click()
    await panel.waitFor()
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
    await clear()
    await panel.getByText('Diagram', { exact: true }).waitFor() // With nothing picked the panel is about the diagram.

    // An element: name, description and stereotype, and where it is used.
    const at = await freePoint(0)
    await page.mouse.click(at.x, at.y)
    const name = panel.getByLabel('Name', { exact: true })
    await name.waitFor()
    await name.fill('Customer')
    await eventually(async () => (await classNodes.nth(0).getByText('Customer', { exact: true }).count()) === 1, 'typing a name in the panel should rename the class')
    await name.press('Enter') // Leaves the field, so Escape below goes back to this name.
    await name.fill('')
    assert.equal(await classNodes.nth(0).getByText('Customer', { exact: true }).count(), 1, 'a blank name should not be saved')
    await name.press('Escape')
    assert.equal(await name.inputValue(), 'Customer', 'Escape should put the name back')
    await panel.getByLabel('Description').fill('Who buys')
    // The description shows when the box is hovered, as its tooltip, and a box with none has no tooltip.
    const boxOf = classNodes.nth(0).locator('.class-node')
    await eventually(async () => (await boxOf.getAttribute('data-tip')) === 'Who buys', 'the description should be the tooltip of the box')
    assert.equal(await boxOf.getAttribute('aria-description'), 'Who buys', 'the description should also be read out')
    await panel.getByLabel('Description').fill('')
    await eventually(async () => (await boxOf.getAttribute('data-tip')) === null, 'a box with no description should have no tooltip')
    await panel.getByLabel('Description').fill('Who buys')
    const stereotype = panel.getByLabel('Stereotype')
    await stereotype.click()
    assert.deepEqual(await panel.locator('.field-suggestions button').allTextContents(), ['boundary', 'control', 'entity'], 'the three presets should be suggested')
    await panel.locator('.field-suggestions').getByRole('button', { name: 'control' }).click()
    await eventually(async () => (await classNodes.nth(0).locator('.class-stereotype').innerText().catch(() => '')) === '«control»', 'choosing a suggestion should show it on the class')
    await stereotype.fill('value object')
    assert.equal(await panel.locator('.field-suggestions').count(), 0, 'text that matches none should have no suggestions')
    await stereotype.press('Enter')
    await eventually(async () => (await classNodes.nth(0).locator('.class-stereotype').innerText().catch(() => '')) === '«value object»', 'a stereotype of any text should show on the class')
    // A stereotype that is not one of the three is ticked in Turn into, so the menu shows what the class is.
    await classNodes.nth(0).click({ button: 'right', position: { x: 20, y: 10 } })
    await page.getByRole('menuitem', { name: 'Turn into' }).click()
    assert.equal(await page.getByRole('menuitemradio', { name: 'Value object' }).getAttribute('aria-checked'), 'true', 'a stereotype of any text should be ticked')
    assert.equal(await page.getByRole('menuitemradio', { name: 'None' }).getAttribute('aria-checked'), 'false')
    await page.keyboard.press('Escape')
    assert.equal(await panel.getByRole('button', { name: 'Class diagram 1' }).getAttribute('aria-current'), 'true', 'Usages should list the diagram it is on, and mark the open one')
    await panel.locator('summary', { hasText: 'Usages' }).click()
    await panel.getByRole('button', { name: 'Class diagram 1' }).waitFor({ state: 'hidden' })
    await panel.locator('summary', { hasText: 'Usages' }).click()

    // A line: its text is drawn on it, and reversing it is one step. It is the line between two classes, whatever order the lines are listed in, and not
    // the line from a class to itself, which cannot be reversed.
    await clear()
    const labels = await page.locator('.react-flow__edge').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
    const between = labels.findIndex((label) => {
      const ends = /^Edge from (.+) to (.+)$/.exec(label ?? '')
      return ends !== null && ends[1] !== ends[2]
    })
    assert.notEqual(between, -1, 'there should be a line between two classes')
    await page.locator('.react-flow__edge').nth(between).focus()
    await page.keyboard.press('Enter')
    const kind = panel.getByLabel('Kind')
    await kind.waitFor()
    await panel.getByLabel('Label', { exact: true }).fill('places')
    await panel.getByLabel('Start role').fill('buyer')
    await panel.getByLabel('Start multiplicity').fill('1')
    await panel.getByLabel('End role').fill('order')
    await panel.getByLabel('End multiplicity').fill('0..*')
    await eventually(async () => (await page.locator('.line-label:not(.line-end-text)').innerText()) === 'places', 'the label should be drawn on the line')
    assert.equal(await lineText('start-multiplicity'), '1')
    assert.equal(await lineText('end-multiplicity'), '0..*')
    assert.equal(await lineText('start-role'), 'buyer')
    assert.equal(await lineText('end-role'), 'order')
    await eventually(() => page.evaluate(() => {
      const name = document.querySelector('.line-label:not(.line-end-text)').getBoundingClientRect()
      return [...document.querySelectorAll('.line-end-text')].every((e) => {
        const b = e.getBoundingClientRect()
        return name.right <= b.left || b.right <= name.left || name.bottom <= b.top || b.bottom <= name.top
      })
    }), 'the label should cover no text at the ends')
    await panel.getByLabel('Dashed').check()
    await eventually(async () => ((await page.locator('.react-flow__edge-path').first().evaluate((el) => el.style.strokeDasharray)) ?? '') !== '', 'Dashed should make the line dashed')
    await panel.getByLabel('Dashed').uncheck()
    const ends = () => panel.locator('.panel-ends').innerText()
    const endsBefore = await ends()
    const shapeOf = () => page.locator('.react-flow__edge-path').first().evaluate((el) => JSON.stringify(el.getBBox())) // Reversed, the path is drawn from the other end, so its size and place are compared.
    const shapeBefore = await shapeOf()
    await panel.getByRole('button', { name: 'Reverse direction' }).click()
    await eventually(async () => (await ends()) !== endsBefore, 'Reverse direction should swap the two ends')
    // The fields catch up a moment after the text above them.
    await eventually(async () => (await panel.getByLabel('Start multiplicity').inputValue()) === '0..*', 'the multiplicities should go with their ends')
    await eventually(async () => (await panel.getByLabel('End role').inputValue()) === 'buyer', 'the roles should go with their ends')
    assert.equal(await shapeOf(), shapeBefore, 'the line should not move when it is reversed')
    await menuClick('undo')
    await eventually(async () => (await ends()) === endsBefore, 'one Undo should put the direction back')
    assert.equal(await panel.getByLabel('Start multiplicity').inputValue(), '1')

    // Several things picked, and nothing.
    await clear()
    await panel.getByText('Diagram', { exact: true }).waitFor()
    await page.keyboard.press('Control+a')
    await panel.getByText(/items selected$/).waitFor()
    await clear()
  }

  // The edge of the left panels drags wider, resets on double-click, and nudges with the arrow keys. The edge to drag is the edge of the surface, which is
  // inside the room around the panels.
  const sidebarWidth = async () => Math.round((await page.locator('[data-dock="left"]').boundingBox()).width)
  const edge = await page.getByRole('separator', { name: 'Resize left panels' }).boundingBox()
  const edgePoint = { x: edge.x, y: edge.y + 300 }
  assert.equal(await sidebarWidth(), 216)
  await dragMouse(edgePoint, { x: edgePoint.x + 100, y: edgePoint.y })
  await eventually(async () => Math.abs((await sidebarWidth()) - 316) <= 2, 'sidebar should be about 100px wider')
  await page.mouse.dblclick(edge.x + 100, edgePoint.y)
  await eventually(async () => (await sidebarWidth()) === 216, 'double-click should reset the sidebar')
  await page.getByRole('separator', { name: 'Resize left panels' }).focus()
  await page.keyboard.press('ArrowRight')
  await eventually(async () => (await sidebarWidth()) === 232, 'an arrow key should widen the sidebar by 16px')

  // The right panels are the same at their left edge: they are made wider by dragging to the left, reset on double-click, and nudge with the arrow keys.
  const panelEdgeOf = () => page.getByRole('separator', { name: 'Resize right panels' })
  const panelWidth = async () => Math.round((await page.locator('[data-dock="right"]').boundingBox()).width)
  assert.equal(await panelWidth(), 272)
  const panelEdge = await panelEdgeOf().boundingBox()
  await dragMouse({ x: panelEdge.x, y: panelEdge.y + 300 }, { x: panelEdge.x - 100, y: panelEdge.y + 300 })
  await eventually(async () => Math.abs((await panelWidth()) - 372) <= 2, 'the panel should be about 100px wider')
  await page.mouse.dblclick(panelEdge.x - 100, panelEdge.y + 300)
  await eventually(async () => (await panelWidth()) === 272, 'double-click should reset the panel')
  await panelEdgeOf().focus()
  await page.keyboard.press('ArrowLeft')
  await eventually(async () => (await panelWidth()) === 288, 'an arrow key to the left should widen the panel by 16px')
  await dragMouse({ x: (await panelEdgeOf().boundingBox()).x, y: panelEdge.y + 300 }, { x: panelEdge.x + 400, y: panelEdge.y + 300 })
  await eventually(async () => (await panelWidth()) === 200, 'the panel should not go narrower than its least width')
  await panelEdgeOf().focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await eventually(async () => (await panelWidth()) === 232, 'the panel should widen from its least width')

  // The elements of a folder hang off a line down from it, and the line is traced to the one that is picked, through the ones before it.
  await page.locator('.sidebar li.tree-child .row-main').last().click()
  await eventually(async () => (await page.locator('.sidebar .branch.trace[data-trace="end"]').count()) === 1, 'the line should be traced to the element that is picked')
  assert.equal(await page.locator('.sidebar li.tree-child.active').count(), 1)
  // The view the diagram is left at is kept for the next time the project is opened.
  const zoomBefore = await viewStyle()
  await page.keyboard.press('Control+-')
  await eventually(async () => (await viewStyle()) !== zoomBefore, 'Ctrl+- should zoom out')
  await page.waitForTimeout(400)
  const viewLeftAt = await viewStyle()
  await app.close()

  // The width is remembered, and so is the view.
  await launchCanvas()
  await page.locator('.sidebar').waitFor()
  await eventually(async () => (await sidebarWidth()) === 232, 'the width should be remembered')
  await eventually(async () => (await viewStyle()) === viewLeftAt, 'the diagram should open at the view it was left at')
  await page.locator('[data-dock="right"]').waitFor()
  assert.equal(Math.round((await page.locator('[data-dock="right"]').boundingBox()).width), 232, 'the width of the panel should be remembered')
  // The properties panel was left open, so it is open again. The View menu closes it.
  await page.locator('section[data-panel="properties"]').waitFor()
  await openMenu('View')
  const panelItem = page.getByRole('menuitemcheckbox', { name: 'Right panels' })
  assert.equal(await panelItem.getAttribute('aria-checked'), 'true')
  await panelItem.click()
  await page.locator('section[data-panel="properties"]').waitFor({ state: 'detached' })
  await app.close()

  // The line placed with Ctrl was saved with its own anchor on the bottom edge, and a line that chose its own ends has none.
  const canvasDb = new Database(canvasFile, { readonly: true })
  const lines = canvasDb.prepare('SELECT d.properties FROM diagram_relationship d JOIN relationship r ON r.id = d.relationship_id WHERE r.from_id <> r.to_id').all()
  assert.equal(canvasDb.prepare('SELECT COUNT(*) AS n FROM relationship').get().n, 2, 'the line between two classes and the line from a class to itself')
  assert.equal(canvasDb.prepare('SELECT COUNT(*) AS n FROM relationship WHERE from_id = to_id').get().n, 1, 'the line from a class to itself should be saved')
  assert.deepEqual(JSON.parse(canvasDb.prepare('SELECT properties FROM relationship WHERE from_id <> to_id').get().properties), { label: 'places', fromRole: 'buyer', toRole: 'order', fromMultiplicity: '1', toMultiplicity: '0..*' }, 'the relationship keeps the text on it, and nothing about how it is drawn')
  const customer = canvasDb.prepare("SELECT description, properties FROM element WHERE name = 'Customer'").get()
  assert.equal(customer.description, 'Who buys')
  assert.equal(JSON.parse(customer.properties).stereotype, 'value object')
  assert.equal(lines.length, 1)
  const saved = JSON.parse(lines[0].properties)
  assert.equal(saved.toAnchor.side, 'bottom')
  assert.equal(saved.fromAnchor, undefined)
  canvasDb.close()
  fs.rmSync(canvasFile, { force: true })
})

section('notes', [], async () => {
  // Notes and text boxes: added from Add, typed in with line breaks, and part of one diagram only. Enter makes a new line, Ctrl+Enter or a
  // click outside saves, Escape gives up, and the keys of the canvas do nothing while typing. A note is not in the sidebar, and taking it off
  // its diagram, or deleting the diagram, leaves nothing behind in the project file.
  const notesFile = path.join(os.tmpdir(), `aekumi-notes-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', notesFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront() // Keys such as Ctrl only reach a window that has focus.
  const noteBoxes = page.locator('.react-flow__node-note')
  const noteText = (i = 0) => noteBoxes.nth(i).locator('.note-text').evaluate((e) => e.textContent)
  const typingInNote = () => page.waitForFunction(() => document.activeElement?.classList.contains('note-input'))
  const notEditing = async (message) => eventually(async () => (await page.locator('.note-input').count()) === 0, message)
  const clearCanvas = () => page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await addFromMenu('Add note')
  await typingInNote()
  await page.keyboard.type('First line')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Second line')
  assert.equal(await page.locator('.note-input').count(), 1, 'Enter should not finish editing')
  await page.keyboard.press('Control+Enter')
  await notEditing('Ctrl and Enter should finish editing')
  assert.equal(await noteText(), 'First line\nSecond line', 'Enter should make a new line, and Ctrl and Enter should save')
  assert.equal(await page.locator('.sidebar').getByText('First line').count(), 0, 'a note should not be listed in the sidebar')
  assert.equal(await page.locator('.sidebar .tree-child').count(), 0, 'a note should not be an element in the sidebar')

  // Escape gives up what was typed, and clicking outside saves it. Each save is one undo step.
  await noteBoxes.first().dblclick()
  await typingInNote()
  await page.keyboard.type(' lost')
  await page.keyboard.press('Escape')
  await notEditing('Escape should finish editing')
  assert.equal(await noteText(), 'First line\nSecond line', 'Escape should give up what was typed')
  await noteBoxes.first().dblclick()
  await typingInNote()
  await page.keyboard.type(' kept')
  await clearCanvas()
  await notEditing('clicking outside should finish editing')
  assert.equal(await noteText(), 'First line\nSecond line kept', 'clicking outside should save what was typed')
  await menuClick('undo')
  await eventually(async () => (await noteText()) === 'First line\nSecond line', 'one Undo should take back the text that was saved')
  await menuClick('redo')
  await eventually(async () => (await noteText()) === 'First line\nSecond line kept', 'Redo should bring it back')

  // The keys of the canvas belong to the text while typing: select all, Delete and Backspace change the text and not the boxes.
  await noteBoxes.first().dblclick()
  await typingInNote()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.type('Typed')
  await page.keyboard.press('Backspace')
  assert.equal(await page.locator('.note-input').evaluate((e) => e.textContent), 'Type', 'the keys should edit the text')
  assert.equal(await page.locator('.react-flow__node').count(), 1, 'the keys should not remove the box')
  await page.keyboard.press('Escape')
  await notEditing('Escape should finish editing')
  assert.equal(await noteText(), 'First line\nSecond line kept', 'Escape should give up all of it')

  // Long text wraps at the width of the box and the box grows downwards, so nothing is cut off.
  const noteBox = () => noteBoxes.first().locator('.note-node')
  const noteHeight = async () => (await noteBox().boundingBox()).height
  const shortHeight = await noteHeight()
  await noteBoxes.first().dblclick()
  await typingInNote()
  await page.keyboard.type(' ' + 'many words that need room '.repeat(12) + 'x'.repeat(80))
  await page.keyboard.press('Control+Enter')
  await notEditing('Ctrl and Enter should finish editing')
  assert.ok((await noteHeight()) > shortHeight, 'a box should grow downwards for long text')
  // Every line of the text, as it is drawn, must lie inside the box and clear of the folded corner, which is a square of 16 in the corner,
  // as big on the screen as the zoom makes it. The edge and fold of the note are not part of the text, so they cannot hide a line that runs
  // out of the box or under the fold.
  const textIsClear = () => noteBox().evaluate((e) => {
    const box = e.getBoundingClientRect()
    const fold = 16 * (box.width / e.offsetWidth)
    const range = document.createRange()
    range.selectNodeContents(e.querySelector('.note-text'))
    const lines = [...range.getClientRects()].filter((r) => r.width > 0)
    const inside = (r) => r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom
    const underFold = (r) => r.right > box.right - fold && r.top < box.top + fold
    return lines.length > 3 && lines.every((r) => inside(r) && !underFold(r))
  })
  assert.ok(await textIsClear(), 'every line of the text should be inside the box and clear of the fold')
  // The same at the least width, where the lines are shortest and the first one has the least room beside the fold.
  {
    const edge = await noteBoxes.first().locator('.react-flow__resize-control.line.right').boundingBox()
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2)
    await page.mouse.down()
    await page.mouse.move(edge.x - 500, edge.y + edge.height / 2, { steps: 10 })
    await page.mouse.up()
    await eventually(async () => Math.round((await noteBox().boundingBox()).width) === 160, 'the note should not get narrower than 160')
    assert.ok(await textIsClear(), 'the text should be inside the box and clear of the fold at the least width')
    await menuClick('undo') // The resize.
  }
  await menuClick('undo')
  await eventually(async () => (await noteText()) === 'First line\nSecond line kept', 'Undo should take the long text back')

  // A text box has no border, and an empty one can still be picked.
  await addFromMenu('Add text')
  await typingInNote()
  await page.keyboard.press('Escape')
  await notEditing('Escape should finish editing')
  assert.equal(await noteBoxes.count(), 2)
  assert.equal(await noteBoxes.nth(1).locator('.note-node').evaluate((e) => e.classList.contains('text') && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'), true, 'a text box should have no fill')
  await clearCanvas()
  await noteBoxes.nth(1).click()
  await eventually(async () => (await noteBoxes.nth(1).evaluate((e) => e.classList.contains('selected'))) === true, 'an empty text box should be picked by a click')

  // The menu of a note has no usage, no tasks and no delete from the model. Turning it into a text box keeps its text, place and size.
  await clearCanvas()
  const beforeTurn = await noteBoxes.first().boundingBox()
  await noteBoxes.first().click({ button: 'right' })
  {
    const shape = await menuShape()
    assertGroups(shape, 'the menu of a note')
    assert.deepEqual(shape, ['Edit', 'Cut', 'Copy', 'Duplicate', '-', 'Turn into', '-', 'Delete'])
  }
  await page.getByRole('menuitem', { name: 'Turn into' }).click()
  await page.getByRole('menuitemradio', { name: 'Text', exact: true }).click()
  await eventually(async () => (await noteBoxes.first().locator('.note-node').evaluate((e) => e.classList.contains('text'))) === true, 'Turn into Text should make it a text box')
  assert.equal(await noteText(), 'First line\nSecond line kept')
  const afterTurn = await noteBoxes.first().boundingBox()
  assert.deepEqual([afterTurn.x, afterTurn.y, afterTurn.width, afterTurn.height], [beforeTurn.x, beforeTurn.y, beforeTurn.width, beforeTurn.height], 'switching the style should keep the place and size')
  await menuClick('undo')
  await eventually(async () => (await noteBoxes.first().locator('.note-node').evaluate((e) => e.classList.contains('note'))) === true, 'Undo should switch it back')

  // Duplicate makes an independent note. Editing the copy leaves the original as it was, and Delete takes only the copy.
  await clearCanvas()
  await noteBoxes.first().click()
  await page.keyboard.press('Control+d')
  await eventually(async () => (await noteBoxes.count()) === 3, 'duplicate should make a copy')
  await eventually(async () => (await page.locator('.react-flow__node.selected').count()) === 1, 'the copy should be the one that is picked')
  await page.keyboard.press('F2')
  await typingInNote()
  await page.keyboard.type(' copy')
  await page.keyboard.press('Control+Enter')
  await notEditing('Ctrl and Enter should finish editing')
  const texts = [await noteText(0), await noteText(1), await noteText(2)]
  assert.equal(texts.filter((t) => t === 'First line\nSecond line kept').length, 1, 'the original keeps its text')
  assert.equal(texts.filter((t) => t === 'First line\nSecond line kept copy').length, 1, 'the copy has the new text')
  await page.keyboard.press('Delete')
  await eventually(async () => (await noteBoxes.count()) === 2, 'Delete should take the copy off')
  await menuClick('undo')
  await eventually(async () => (await noteBoxes.count()) === 3, 'Undo should bring the copy back, with its text and place')
  assert.ok((await Promise.all([0, 1, 2].map((i) => noteText(i)))).includes('First line\nSecond line kept copy'), 'the copy should have its text again')

  // Enter edits a picked note.
  await clearCanvas()
  await noteBoxes.first().click()
  await page.keyboard.press('Enter')
  await typingInNote()
  await page.keyboard.press('Escape')
  await notEditing('Escape should finish editing')

  // A note can be on an architecture diagram, goes when the diagram does, and a sequence diagram has none.
  await addDiagramFromMenu('Architecture diagram')
  await addFromMenu('Add note')
  await typingInNote()
  await page.keyboard.type('Only here')
  await page.keyboard.press('Control+Enter')
  await notEditing('Ctrl and Enter should finish editing')
  await eventually(async () => (await noteBoxes.count()) === 1 && (await noteText()) === 'Only here', 'a note should be added to an architecture diagram on its own')
  await addDiagramFromMenu('Sequence diagram')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  assert.equal(await page.getByRole('menuitem', { name: /^Add (note|text)$/ }).count(), 0, 'a sequence diagram has no notes')
  await page.keyboard.press('Escape')
  await page.locator('.sidebar').getByRole('button', { name: /^Architecture \d+$/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await confirmDelete()
  await page.locator('.sidebar').getByRole('button', { name: /^Architecture \d+$/ }).waitFor({ state: 'detached' })
  await app.close()

  // The project file holds the three notes of the class diagram and nothing else: the note that was on the deleted diagram went with it,
  // and no note is without a place.
  const notesDb = new Database(notesFile, { readonly: true })
  const savedNotes = notesDb.prepare("SELECT id, name, description, properties FROM element WHERE type = 'note'").all()
  assert.equal(savedNotes.length, 3, 'the notes of the class diagram are saved, and the one of the deleted diagram is not')
  assert.ok(savedNotes.every((n) => n.name === '' && n.description === ''), 'a note has no name or description')
  assert.ok(savedNotes.some((n) => JSON.parse(n.properties).text === 'First line\nSecond line kept'), 'the text is saved with its line break')
  assert.equal(notesDb.prepare("SELECT COUNT(*) AS n FROM element e WHERE e.type = 'note' AND (SELECT COUNT(*) FROM diagram_node d WHERE d.element_id = e.id) <> 1").get().n, 0, 'every note has exactly one place')
  assert.equal(notesDb.prepare("SELECT COUNT(*) AS n FROM relationship r JOIN element e ON e.id IN (r.from_id, r.to_id) WHERE e.type = 'note'").get().n, 0, 'a note has no line')
  assert.equal(notesDb.prepare("SELECT COUNT(*) AS n FROM task_element t JOIN element e ON e.id = t.element_id WHERE e.type = 'note'").get().n, 0, 'a note is not linked to a task')
  notesDb.close()

  // Reopening shows the notes as they were.
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', notesFile, settingsFlag] })
  page = await app.firstWindow()
  await page.locator('.react-flow__node-note').first().waitFor()
  await eventually(async () => (await page.locator('.react-flow__node-note').count()) === 3, 'the notes should be back after the project is opened again')
  assert.ok((await Promise.all([0, 1, 2].map((i) => page.locator('.react-flow__node-note').nth(i).locator('.note-text').evaluate((e) => e.textContent)))).includes('First line\nSecond line kept'), 'the text should be back with its line break')
  await app.close()
  fs.rmSync(notesFile, { force: true })
})

section('wireframe', [], async () => {
  // A wireframe: parts are added in view, a box carries what is inside it when it is dragged, and a dragged part lines up with the others.
  const wireFile = path.join(os.tmpdir(), `aekumi-wire-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', wireFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await addDiagramFromMenu('Wireframe')
  await page.locator('.sidebar').getByText('Wireframe 1').first().waitFor()
  const parts = page.locator('.react-flow__node-wire')
  const boxOf = (i) => parts.nth(i).boundingBox()
  const clear = () => page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  const drag = async (from, to, release = true) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 })
    if (release) await page.mouse.up()
  }
  // The parts are in a menu for each group.
  const addPart = async (group, label) => {
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('menuitem', { name: group, exact: true }).hover()
    await page.getByRole('menuitem', { name: label, exact: true }).click()
  }
  for (const [group, label] of [['Layout', 'Card'], ['Inputs', 'Button'], ['Inputs', 'Input']]) {
    await addPart(group, label)
    await page.keyboard.press('Escape')
    await clear()
  }
  assert.equal(await parts.count(), 3, 'each part should be added')

  // The type of a picked part is typed in the panel. Every type is listed when the field is entered, and typing narrows them. Text that is not a type puts the old one back.
  await parts.nth(1).click({ position: { x: 10, y: 10 } })
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  const kindField = page.locator('section[data-panel="properties"]').getByLabel('Type', { exact: true })
  await kindField.focus()
  assert.ok((await page.locator('.field-suggestions button').count()) > 20, 'entering the field should list every type')
  await kindField.fill('lin')
  await page.locator('.field-suggestions').getByRole('button', { name: 'Link', exact: true }).click()
  await eventually(async () => (await parts.nth(1).getAttribute('data-kind').catch(() => null)) !== undefined && (await page.locator('.wire-node.link').count()) === 1, 'typing a kind should turn the part into it')
  await kindField.fill('nonsense')
  await kindField.blur()
  assert.equal(await kindField.inputValue(), 'Link', 'text that is not a kind should put the old one back')

  await page.getByRole('button', { name: 'Right panels', exact: true }).click()

  // New parts land in view, even when others are already there.
  const pane = await page.locator('.react-flow__pane').boundingBox()
  for (let i = 0; i < 3; i++) {
    const b = await boxOf(i)
    assert.ok(b.x >= pane.x && b.y >= pane.y && b.x + b.width <= pane.x + pane.width && b.y + b.height <= pane.y + pane.height, `part ${i} should be in view`)
  }

  // The button goes inside the card. Dragging the card by its empty corner carries the button and leaves the input.
  let box = await boxOf(0)
  let button = await boxOf(1)
  await drag({ x: button.x + 10, y: button.y + 10 }, { x: box.x + 20 + 10, y: box.y + 20 + 10 })
  await clear()
  box = await boxOf(0)
  button = await boxOf(1)
  assert.ok(button.x >= box.x && button.y >= box.y && button.x + button.width <= box.x + box.width && button.y + button.height <= box.y + box.height, 'the button should be inside the box')
  // A part added over the card is inside it, so the input is taken out to the right of it first.
  const inside = await boxOf(2)
  await drag({ x: inside.x + 10, y: inside.y + 10 }, { x: box.x + box.width + 120, y: box.y + 10 })
  await clear()
  box = await boxOf(0)
  button = await boxOf(1)
  const input = await boxOf(2)
  await drag({ x: box.x + 12, y: box.y + box.height - 12 }, { x: box.x + 12 + 150, y: box.y + box.height - 12 + 100 })
  await clear()
  const moved = { box: await boxOf(0), button: await boxOf(1), input: await boxOf(2) }
  // The box lands a step or two short of the mouse, or is pulled onto a line, so it is the button that is compared with the box.
  const across = Math.round(moved.box.x - box.x)
  const down = Math.round(moved.box.y - box.y)
  assert.ok(Math.abs(across - 150) <= 12 && Math.abs(down - 100) <= 12, `the box should have moved (across ${across}, down ${down})`)
  assert.equal(Math.round(moved.button.x - button.x), across, 'the button should move with the box across')
  assert.equal(Math.round(moved.button.y - button.y), down, 'the button should move with the box down')
  assert.equal(Math.round(moved.input.x - input.x) + Math.round(moved.input.y - input.y), 0, 'the input is outside the box, so it should stay')

  // One Undo puts the box and what it carried back together.
  await menuClick('undo')
  await eventually(async () => Math.round((await boxOf(1)).x - button.x) === 0 && Math.round((await boxOf(0)).x - box.x) === 0, 'one Undo should put the box and the button back')

  // A dragged part shows a line where it lines up with another, and lands exactly on it.
  const target = await boxOf(0)
  const mover = await boxOf(2)
  const toward = { x: mover.x + 10 + (target.x + 3 - mover.x), y: mover.y + 10 + 150 }
  await drag({ x: mover.x + 10, y: mover.y + 10 }, toward, false)
  // The part trails the pointer a little at the start of a drag, so the pointer is moved on a step at a time until the part is near.
  for (let i = 0; i < 20 && (await page.locator('.guide-line.vertical').count()) === 0; i++) await page.mouse.move(toward.x - 2 * (i + 1), toward.y)
  await eventually(async () => (await page.locator('.guide-line.vertical').count()) > 0, 'a line should show while a part lines up with another')
  await page.mouse.up()
  await eventually(async () => (await page.locator('.guide-line').count()) === 0, 'the lines should go when the drag ends')
  // Coming from the right, the part reaches the middle of the card, or the left edge of the button inside it, before the left edge of the card, so it may line up with any of them.
  const landed = Math.round((await boxOf(2)).x)
  const middle = target.x + (target.width - mover.width) / 2
  assert.ok([target.x, middle, (await boxOf(1)).x].some((x) => Math.round(x) === landed), `the part should land exactly in line with the card or the button (at ${landed})`)

  // What the parts are inside survives closing the project: the file holds each part's parent.
  await app.close()
  const kinds = ['screen', 'container', 'card', 'modal', 'divider', 'input', 'textarea', 'dropdown', 'checkbox', 'radio', 'switch', 'button', 'link', 'heading', 'text', 'image', 'avatar', 'list', 'table', 'chart', 'navbar', 'menu', 'tabs', 'stepper', 'alert', 'badge', 'progress']
  {
    const db = new Database(wireFile)
    const diagramId = db.prepare("SELECT id FROM diagram WHERE type = 'wireframe'").get().id
    db.prepare('DELETE FROM diagram_node WHERE diagram_id = ?').run(diagramId)
    db.prepare("DELETE FROM element WHERE type = 'wire'").run()
    kinds.forEach((kind, i) => {
      db.prepare("INSERT INTO element (id, type, name, description, parent_id, properties) VALUES (?, 'wire', '', '', ?, ?)").run(`w${i}`, i === 0 ? null : 'w0', JSON.stringify({ kind, text: kind, items: ['One', 'Two', 'Three'], checked: true }))
      const x = 20 + (i % 5) * 260
      const y = 20 + Math.floor(i / 5) * 160
      db.prepare('INSERT INTO diagram_node (diagram_id, element_id, x, y, width, height) VALUES (?, ?, ?, ?, ?, ?)').run(diagramId, `w${i}`, i === 0 ? 0 : x, i === 0 ? 0 : y, i === 0 ? 1400 : 240, i === 0 ? 1000 : 120)
    })
    db.close()
  }
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', wireFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await page.locator('.sidebar').getByText('Wireframe 1').first().click()
  await page.locator('.react-flow__node-wire').first().waitFor()
  assert.equal(await page.locator('.react-flow__node-wire').count(), kinds.length, 'every kind of part should be drawn')
  assert.equal(await page.locator('.wire-node.navbar li').count(), 3, 'a navbar should show its items')
  const wireDir = path.join(os.tmpdir(), `aekumi-wire-export-${Date.now()}`)
  fs.mkdirSync(wireDir)
  for (const [format, extension] of [['SVG', 'svg'], ['PNG', 'png']]) {
    const file = path.join(wireDir, `wireframe.${extension}`)
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, file)
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name: 'File' }).click()
    await page.getByRole('menuitem', { name: 'Export diagram as' }).click()
    await page.getByRole('menuitem', { name: format, exact: true }).click()
    await eventually(async () => fs.existsSync(file), `a wireframe should export as ${format}`)
  }
  assert.match(fs.readFileSync(path.join(wireDir, 'wireframe.svg'), 'utf8'), /stepper|Three/, 'the exported picture should hold the parts')

  // Removing the screen takes every part inside it, and Undo brings them all back.
  await page.locator('.react-flow__node-wire').first().click({ position: { x: 6, y: 6 } })
  await page.keyboard.press('Delete')
  await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === 0, 'deleting the screen should delete the parts inside it')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === kinds.length, 'one Undo should bring every part back')

  // The Palette lists the patterns under a heading of their own, each with a drawing of what it adds.
  {
    const panelsOpen = (await page.locator('.palette').count()) > 0
    if (!panelsOpen) await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await page.locator('.palette').waitFor()
    assert.ok((await page.locator('.palette .section-label').allInnerTexts()).includes('PATTERNS'), 'the patterns should have their own heading')
    assert.ok((await page.locator('.palette-item', { hasText: 'Login form' }).locator('svg rect').count()) > 1, 'a pattern should have a drawing of its own')
    if (!panelsOpen) await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  }

  // A pattern is a group of parts added in one step, and a part that holds others can lay them out again.
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Pattern', exact: true }).hover()
  await page.getByRole('menuitem', { name: 'Login form', exact: true }).click()
  await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === kinds.length + 6, 'a pattern should add all its parts')
  await page.locator('.react-flow__node-wire', { hasText: 'Log in' }).first().click({ button: 'right', position: { x: 6, y: 6 } })
  await page.getByRole('menuitem', { name: 'Arrange parts' }).waitFor()
  await page.keyboard.press('Escape')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === kinds.length, 'one Undo should take the whole pattern away')

  // A wireframe is arranged part by part, so the buttons that arrange a whole diagram are not offered, and a screen keeps its size when its parts are arranged.
  assert.equal(await page.locator('header.toolbar').getByRole('button', { name: /^Arrange/ }).count(), 0, 'a wireframe should not offer Arrange Diagram, Arrange Selection or the direction')
  {
    const screen = page.locator('.react-flow__node-wire').first()
    const size = async () => { const box = await screen.boundingBox(); return [Math.round(box.width), Math.round(box.height)] }
    const before = await size()
    await screen.click({ button: 'right', position: { x: 6, y: 6 } })
    await page.getByRole('menuitem', { name: 'Arrange parts' }).click()
    await page.waitForTimeout(300)
    assert.deepEqual(await size(), before, 'Arrange parts should not change the size of a screen')
    await menuClick('undo')
  }

  // Align works on the parts that are picked, and a part that is picked with the part it is in goes with it, so nothing moves twice or leaves its parent.
  {
    const places = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node-wire')].map((e) => { const r = e.getBoundingClientRect(); return [e.getAttribute('data-id'), [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]] })))
    await page.waitForTimeout(300)
    const before = await places()
    const parts = page.locator('.react-flow__node-wire')
    await parts.first().click({ position: { x: 6, y: 6 } })
    await parts.nth(1).click({ position: { x: 4, y: 4 }, modifiers: ['Shift'], force: true })
    await page.getByRole('button', { name: 'Align', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Right', exact: true }).click()
    await page.waitForTimeout(300)
    assert.deepEqual(await places(), before, 'Align with a screen and a part inside it picked should move and resize nothing')
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 } })
  }

  // The Pan button moves the view when it is dragged from anywhere, even on a screen, and moves nothing else. Zoom to screen fits the whole screen.
  {
    const screen = page.locator('.react-flow__node-wire').first()
    const viewport = () => page.locator('.react-flow__viewport').getAttribute('style')
    const view0 = await viewport()
    const before = await screen.boundingBox()
    await page.getByRole('button', { name: 'Pan', exact: true }).click()
    await page.mouse.move(before.x + 40, before.y + 60)
    await page.mouse.down()
    await page.mouse.move(before.x + 140, before.y + 110, { steps: 8 })
    await page.mouse.up()
    const after = await screen.boundingBox()
    assert.ok(Math.abs(after.x - before.x - 100) < 3 && Math.abs(after.y - before.y - 50) < 3, 'dragging on a screen with Pan on should move the view')
    assert.notEqual(await viewport(), view0, 'the view should have moved')
    await page.getByRole('button', { name: 'Pan', exact: true }).click()
    await screen.click({ button: 'right', position: { x: 6, y: 6 } })
    await page.getByRole('menuitem', { name: 'Zoom to screen' }).click()
    await page.waitForTimeout(500)
    const fitted = await screen.boundingBox()
    const area = await page.locator('.react-flow__pane').boundingBox()
    assert.ok(fitted.x >= area.x - 1 && fitted.y >= area.y - 1 && fitted.x + fitted.width <= area.x + area.width + 1 && fitted.y + fitted.height <= area.y + area.height + 1, 'Zoom to screen should bring the whole screen into view')
    assert.ok(fitted.width > area.width * 0.5 || fitted.height > area.height * 0.5, 'Zoom to screen should fill the view with the screen, and not fit everything')

    // A picked screen stays under its own parts.
    await screen.click({ position: { x: 60, y: 10 } })
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.react-flow__node-wire')]
      const rect = nodes[1].getBoundingClientRect()
      return nodes[1].contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    }), true, 'a picked screen should not cover the parts inside it')
  }

  // A template of the wireframe is the same text as for any diagram. New parts pasted in are reviewed, laid out without overlap, and applied in one step.
  {
    const panel = page.locator('section[aria-label="Template"]')
    const text = panel.getByRole('textbox', { name: 'Template', exact: true })
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    await page.getByRole('button', { name: 'Template', exact: true }).click()
    await text.waitFor()
    const data = JSON.parse(await text.inputValue())
    assert.equal(data.version, 2, 'a project with a wireframe should be a version 2 template')
    const wf = data.diagrams.find((d) => d.type === 'wireframe')
    wf.parts.push({ key: 'extra', kind: 'screen', text: 'Added by a template', device: 'mobile', parts: [{ kind: 'heading', text: 'Hello' }, { kind: 'button', text: 'Go', events: [{ on: 'click', do: 'navigate', target: 'second' }] }] }, { key: 'second', kind: 'screen', text: 'Second screen', parts: [{ kind: 'heading', text: 'Reached' }] })
    await text.fill(JSON.stringify(data, null, 2))
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByRole('button', { name: /^Apply/ }).click()
    await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === kinds.length + 5, 'the template should add its parts')
    const boxes = await page.locator('.react-flow__node-wire').evaluateAll((els) => els.slice(-5, -2).map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }))
    const [screen, heading, button] = boxes
    assert.ok(heading.y >= screen.y && button.y >= heading.y + heading.h - 1, 'the new parts should be inside the screen and one under the other')

    // Presenting shows one screen with the rest of the app hidden. A click on a button that goes to a screen shows that screen, and Escape ends it.
    // The new parts are off to the side, so the whole diagram is brought into view before one is picked.
    await page.keyboard.press('Control+1')
    await page.waitForTimeout(300)
    await page.locator('.react-flow__node-wire', { hasText: 'Go' }).first().click({ force: true })
    const viewOf = () => page.evaluate(() => document.querySelector('.react-flow__viewport').style.transform)
    const viewBefore = await viewOf()
    await page.getByRole('button', { name: 'Present', exact: true }).click()
    await eventually(async () => await page.evaluate(() => document.documentElement.classList.contains('presenting')), 'Present should start presenting')
    const shownText = () => page.evaluate(() => [...document.querySelectorAll('.react-flow__node-wire')].filter((n) => !n.classList.contains('hidden')).map((n) => n.textContent).join('|'))
    await eventually(async () => (await shownText()).includes('Hello') && !(await shownText()).includes('Reached'), 'only the screen that was picked should be shown')
    assert.equal(await page.locator('.statusbar').isVisible(), false, 'the rest of the app should be hidden')
    assert.equal(await page.locator('.wire-events:visible').count(), 0, 'the mark that a part has events should not show while presenting')
    await page.locator('.react-flow__node-wire', { hasText: 'Go' }).first().click({ force: true })
    await eventually(async () => (await shownText()).includes('Reached') && !(await shownText()).includes('Hello'), 'a click on a button that goes to a screen should show that screen')
    await page.keyboard.press('Escape')
    await eventually(async () => !(await page.evaluate(() => document.documentElement.classList.contains('presenting'))) && (await page.locator('.statusbar').isVisible()), 'Escape should end presenting and bring the app back')
    await eventually(async () => (await viewOf()) === viewBefore, 'the view should be the same after presenting as before')
    await menuClick('undo')
    await eventually(async () => (await page.locator('.react-flow__node-wire').count()) === kinds.length, 'one Undo should take the template parts away')
  }
  await app.close()
  fs.rmSync(wireFile, { force: true })
  fs.rmSync(wireDir, { recursive: true, force: true })
})

section('wireframe inspector', [], async () => {
  // The panel of a part: a screen has its device and its size, which are typed or dragged, and what a part lays out is chosen with buttons.
  const inspectorFile = path.join(os.tmpdir(), `aekumi-inspector-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', inspectorFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await addDiagramFromMenu('Wireframe')
  await page.locator('.sidebar').getByText('Wireframe 1').first().waitFor()
  const parts = page.locator('.react-flow__node-wire')
  await page.getByRole('button', { name: 'Right panels', exact: true }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Layout', exact: true }).hover()
  await page.getByRole('menuitem', { name: 'Screen', exact: true }).click()
  await page.keyboard.press('Escape')
  await parts.first().click({ position: { x: 10, y: 10 }, force: true })
  // A size that is typed is kept as it is and makes the device custom, and a device gives its size.
  const inspector = page.locator('section[data-panel="properties"]')
  const wide = inspector.getByLabel('Width', { exact: true })
  const tall = inspector.getByLabel('Height', { exact: true })
  const device = inspector.getByLabel('Device', { exact: true })
  const type = async (field, text) => {
    await field.fill(text)
    await field.press('Enter')
  }
  await wide.fill('911')
  await wide.press('Enter')
  await eventually(async () => (await device.inputValue()) === 'custom' && (await wide.inputValue()) === '911', 'typing a width should keep it as it is and make the device custom')
  await device.selectOption('mobile')
  await eventually(async () => (await wide.inputValue()) === '390' && (await tall.inputValue()) === '840', 'choosing a device should give its size')
  await tall.fill('abc')
  await tall.press('Enter')
  assert.equal(await tall.inputValue(), '840', 'a height that is not a number should put the old one back')
  await inspector.getByRole('radio', { name: 'Column', exact: true }).click()
  await eventually(async () => (await inspector.getByRole('radio', { name: 'Align left' }).getAttribute('aria-checked')) === 'true', 'a column should show its lining up buttons')
  await inspector.getByRole('radio', { name: 'Row', exact: true }).click()
  await eventually(async () => (await inspector.getByRole('radio', { name: 'Align top' }).count()) === 1, 'a row should name its lining up buttons for a row')

  // An event is one line until it is opened, and the plus beside the heading adds one without closing or opening anything else.
  await inspector.getByRole('button', { name: 'Add event', exact: true }).click()
  const event = inspector.locator('.inspector-event')
  await eventually(async () => (await event.count()) === 1 && (await event.locator('.inspector-event-line').innerText()) === 'Click → Navigate', 'adding an event should show it as a line')
  await inspector.getByLabel('Action', { exact: true }).selectOption('submit')
  await eventually(async () => (await event.locator('.inspector-event-line').innerText()) === 'Click → Submit', 'changing the action should change the line')
  await event.getByRole('button', { name: 'Remove event', exact: true }).click()
  await eventually(async () => (await event.count()) === 0, 'the cross should remove the event')

  // Every part has a size. A typed size is kept as it is, and a bad one puts the old one back. A part inside a column that stretches has its width
  // set by the column, so the width is shown but cannot be typed.
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Layout', exact: true }).hover()
  await page.getByRole('menuitem', { name: 'Card', exact: true }).click()
  await page.keyboard.press('Escape')
  const card = page.locator('.react-flow__node-wire').nth(1)
  // The card is made beside the screen, so it is dragged into it.
  const there = await card.boundingBox()
  const screenAt = await parts.first().boundingBox()
  await page.mouse.move(there.x + 10, there.y + 10)
  await page.mouse.down()
  await page.mouse.move(screenAt.x + 40, screenAt.y + 120, { steps: 8 })
  await page.mouse.up()
  await card.click({ position: { x: 10, y: 10 }, force: true })
  await type(wide, '333')
  await type(tall, '101')
  await eventually(async () => (await wide.inputValue()) === '333' && (await tall.inputValue()) === '101', 'a card should keep the size that is typed')
  for (const bad of ['abc', '-5', '5', '99999', '12.5']) {
    await type(wide, bad)
    assert.equal(await wide.inputValue(), '333', `${bad} should not be taken as a width`)
  }
  assert.equal(await inspector.getByLabel('Fixed size').isChecked(), false, 'typing a size should not turn on Fixed size')
  await parts.first().click({ position: { x: 10, y: 10 }, force: true })
  await inspector.getByRole('radio', { name: 'Column', exact: true }).click()
  await inspector.getByRole('radio', { name: 'Stretch', exact: true }).click()
  await card.click({ position: { x: 10, y: 10 }, force: true })
  await eventually(async () => (await inspector.getByLabel(/^Width, /).getAttribute('readonly')) !== null, 'a column that stretches should set the width of the parts in it')
  assert.equal(await inspector.getByLabel('Height', { exact: true }).getAttribute('readonly'), null, 'the height of a part in a column can still be typed')
  await app.close()
  fs.rmSync(inspectorFile, { force: true })
})

section('export', [], async () => {
  // Export a diagram as PNG, JPEG or SVG, from File > Export diagram as. The project is made with data, so that all four kinds of diagram are there.
  const exportFile = path.join(os.tmpdir(), `aekumi-export-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', exportFile, settingsFlag] })
  await (await app.firstWindow()).locator('.sidebar').getByRole('button', { name: 'Class diagram 1', exact: true }).waitFor() // The project is made when it opens.
  await app.close()
  {
    const db = new Database(exportFile)
    const element = (id, type, name, properties) => db.prepare("INSERT INTO element (id, type, name, description, parent_id, properties) VALUES (?, ?, ?, '', NULL, ?)").run(id, type, name, JSON.stringify(properties))
    const relationship = (id, type, from, to, properties = {}) => db.prepare('INSERT INTO relationship (id, type, from_id, to_id, properties) VALUES (?, ?, ?, ?, ?)').run(id, type, from, to, JSON.stringify(properties))
    const diagram = (id, type, name, extra = {}) => db.prepare('INSERT OR REPLACE INTO diagram (id, type, name, messages, bars, fragments) VALUES (?, ?, ?, ?, ?, ?)').run(id, type, name, JSON.stringify(extra.messages ?? []), JSON.stringify(extra.bars ?? []), JSON.stringify(extra.fragments ?? []))
    const node = (d, e, x, y, width = null, height = null) => db.prepare('INSERT INTO diagram_node (diagram_id, element_id, x, y, width, height) VALUES (?, ?, ?, ?, ?, ?)').run(d, e, x, y, width, height)
    const look = (d, r, properties) => db.prepare('INSERT INTO diagram_relationship (diagram_id, relationship_id, properties) VALUES (?, ?, ?)').run(d, r, JSON.stringify(properties))
    const members = (...names) => names.map((name, i) => ({ id: `m${i}${name}`, name, type: 'string' }))
    // Classes, a line with text on it, a composition, a loop, a note and a text box.
    diagram('d1', 'class', 'Orders')
    element('customer', 'class', 'Customer', { attributes: members('id', 'email'), operations: [{ id: 'op1', name: 'placeOrder', params: '', type: 'Order', visibility: 'public' }] })
    element('order', 'class', 'Order', { attributes: members('id', 'total'), operations: [], stereotype: 'aggregate root' })
    element('item', 'class', 'OrderItem', { attributes: members('quantity'), operations: [] })
    element('note1', 'note', '', { text: 'Orders are kept together\nwith their items.', style: 'note' })
    element('note2', 'note', '', { text: 'A text box has no border.', style: 'text' })
    relationship('r1', 'association', 'customer', 'order', { label: 'places', fromRole: 'buyer', fromMultiplicity: '1', toMultiplicity: '0..*' })
    relationship('r2', 'composition', 'order', 'item', { fromMultiplicity: '1', toMultiplicity: '1..*' })
    relationship('r3', 'association', 'customer', 'customer', { label: 'refers', toMultiplicity: '0..*' })
    look('d1', 'r3', { drawnFrom: { side: 'left', offset: 0.25 }, drawnTo: { side: 'top', offset: 0.25 } })
    node('d1', 'customer', 60, 100, null, 160)
    node('d1', 'order', 380, 100, null, 160)
    node('d1', 'item', 700, 100, null, 160)
    node('d1', 'note1', 380, 340, 240)
    node('d1', 'note2', 700, 340, 200)
    // Building blocks and the lines between them.
    diagram('d2', 'architecture', 'Architecture')
    element('web', 'container', 'Web App', { technology: 'React' })
    element('api', 'container', 'API', { technology: 'Node.js' })
    element('db', 'datastore', 'Database', { technology: 'PostgreSQL' })
    relationship('u1', 'uses', 'web', 'api', { label: 'REST' })
    relationship('u2', 'uses', 'api', 'db', { label: 'SQL' })
    node('d2', 'web', 40, 80)
    node('d2', 'api', 340, 80)
    node('d2', 'db', 640, 80)
    // An actor, use cases in a boundary, and the kinds of line between them.
    diagram('d3', 'usecase', 'Use cases')
    element('shop', 'system_boundary', 'Shop', {})
    element('buyer', 'actor', 'Buyer', {})
    element('place', 'use_case', 'Place order', {})
    element('pay', 'use_case', 'Pay', {})
    element('cancel', 'use_case', 'Cancel order', {})
    relationship('a1', 'association', 'buyer', 'place')
    relationship('i1', 'include', 'place', 'pay')
    relationship('e1', 'extend', 'cancel', 'place')
    look('d3', 'a1', { endEnd: 'none' })
    node('d3', 'shop', 260, 20, 520, 420)
    node('d3', 'buyer', 60, 160)
    node('d3', 'place', 340, 100)
    node('d3', 'pay', 580, 100)
    node('d3', 'cancel', 340, 300)
    // Lifelines with a call, an asynchronous message and a return, a bar and a fragment.
    diagram('d4', 'sequence', 'Sequence', {
      messages: [
        { id: 's1', from: 'buyer', to: 'customer', kind: 'call', text: 'open()', y: 140 },
        { id: 's2', from: 'customer', to: 'order', kind: 'async', text: 'notify()', y: 200 },
        { id: 's3', from: 'order', to: 'customer', kind: 'return', text: 'done', y: 260 },
      ],
      bars: [{ id: 'b1', lifeline: 'customer', top: 130, bottom: 280 }],
      fragments: [{ id: 'f1', kind: 'loop', left: 40, right: 560, top: 110, bottom: 300, condition: 'each item' }],
    })
    node('d4', 'buyer', 60, 20)
    node('d4', 'customer', 260, 20)
    node('d4', 'order', 460, 20)
    db.prepare("UPDATE diagram SET name = 'Orders' WHERE id = 'd1'").run()
    db.close()
  }

  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', exportFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront() // Keys such as Ctrl only reach a window that has focus.
  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aekumi-export-out-'))
  const openDiagramNamed = async (name) => {
    await page.locator('.sidebar').getByRole('button', { name, exact: true }).first().click()
    await page.locator('section.diagram').waitFor()
    await page.waitForTimeout(500)
  }
  const exportAs = async (format, extension, label, saveTo = path.join(exportDir, `${label}.${extension}`)) => {
    const file = saveTo
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, file)
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name: 'File' }).click()
    await page.getByRole('menuitem', { name: 'Export diagram as' }).click()
    await page.getByRole('menuitem', { name: format, exact: true }).click()
    return file
  }
  const exported = async (format, extension, label) => {
    const file = await exportAs(format, extension, label)
    await eventually(async () => fs.existsSync(file), `the ${format} file of ${label} should be saved`)
    return file
  }
  // The picture in a PNG or JPEG: its size, how much of it is not white, and the colour of its corners.
  const lookAt = (file, mime) => page.evaluate(async ([b64, mime]) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:${mime};base64,${b64}`)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let ink = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200) ink++
    const corner = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3)
    return { width: bitmap.width, height: bitmap.height, ink, corner }
  }, [fs.readFileSync(file).toString('base64'), mime])
  // What an SVG file holds: whether it is well formed, which kinds of element it has, and anything that needs a style sheet.
  const svgFacts = (text) => page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const all = [...doc.querySelectorAll('*')]
    return {
      wellFormed: !doc.querySelector('parsererror'),
      tags: [...new Set(all.map((e) => e.localName))].sort(),
      classOrStyle: all.filter((e) => e.hasAttribute('class') || e.hasAttribute('style')).length,
      needsPage: /var\(|rgba\(|currentColor|color-mix|color\(srgb|<style|foreignObject|href=/.test(text),
      ends: all.filter((e) => e.hasAttribute('marker-start') || e.hasAttribute('marker-end')).length,
      width: Number(doc.documentElement.getAttribute('width')),
      height: Number(doc.documentElement.getAttribute('height')),
    }
  }, text)
  const onScreenEnds = () => page.evaluate(() => [...document.querySelectorAll('section.diagram [marker-start], section.diagram [marker-end]')].filter((e) => !e.matches('.seq-hit, .react-flow__edge-interaction')).length)
  const PLAIN_TAGS = ['circle', 'defs', 'ellipse', 'g', 'line', 'marker', 'path', 'polygon', 'polyline', 'rect', 'svg', 'text', 'tspan']

  const kinds = [
    ['Orders', 'class', ['Customer', 'placeOrder', 'places', 'buyer', '0..*', 'refers', 'aggregate root', 'Orders are kept together', 'A text box has no border.']],
    ['Architecture', 'architecture', ['Web App', 'REST', 'PostgreSQL', 'CONTAINER']],
    ['Use cases', 'usecase', ['Buyer', 'Place order', 'Shop']],
    ['Sequence', 'sequence', ['open()', 'notify()', 'done', 'each item', ':Customer']],
  ]
  const svgOf = {}
  for (const [name, kind, words] of kinds) {
    await openDiagramNamed(name)
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 }, force: true })
    await eventually(async () => (await onScreenEnds()) > 0, `the ${kind} diagram should have its arrowheads on the screen`) // The lines are drawn a moment after the boxes.
    const ends = await onScreenEnds()
    const svgFile = await exported('SVG', 'svg', `${kind}-svg`)
    const svg = fs.readFileSync(svgFile, 'utf8')
    svgOf[kind] = { svg, file: svgFile }
    const facts = await svgFacts(svg)
    assert.ok(facts.wellFormed, `the ${kind} SVG should be well formed`)
    assert.deepEqual(facts.tags.filter((t) => !PLAIN_TAGS.includes(t)), [], `the ${kind} SVG should only have plain SVG elements`)
    assert.equal(facts.classOrStyle, 0, `the ${kind} SVG should not need a style sheet`)
    assert.equal(facts.needsPage, false, `the ${kind} SVG should not use anything from the page`)
    for (const word of words) assert.ok(svg.includes(word), `the ${kind} SVG should have "${word}" in it`)
    assert.equal(facts.ends, ends, `the ${kind} SVG should have every arrowhead and end shape that is on the screen`)
    assert.ok(ends > 0, `there should be arrowheads to count on the ${kind} diagram`)
    assert.ok(!/<rect[^>]*fill="#b87444"/.test(svg), `the ${kind} SVG should have no selection or handle colours`)

    // The PNG and the JPEG are the same picture at twice the size, on white, with something drawn on them.
    const png = await lookAt(await exported('PNG', 'png', `${kind}-png`), 'image/png')
    assert.deepEqual([png.width, png.height], [Math.floor(facts.width * 2), Math.floor(facts.height * 2)], `the ${kind} PNG should be twice the size of the SVG`)
    assert.deepEqual(png.corner, [255, 255, 255], `the ${kind} PNG should be on white`)
    assert.ok(png.ink > 500, `the ${kind} PNG should have a picture on it`)
    const jpgFile = await exported('JPEG', 'jpg', `${kind}-jpeg`)
    assert.deepEqual([...fs.readFileSync(jpgFile).subarray(0, 3)], [0xff, 0xd8, 0xff], `the ${kind} JPEG should start as a JPEG does`)
    assert.deepEqual([...fs.readFileSync(path.join(exportDir, `${kind}-png.png`)).subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `the ${kind} PNG should start as a PNG does`)
    const jpg = await lookAt(jpgFile, 'image/jpeg')
    assert.deepEqual([jpg.width, jpg.height], [png.width, png.height], `the ${kind} JPEG should be the size of the PNG`)
    assert.ok(Math.abs(jpg.ink - png.ink) / png.ink < 0.25, `the ${kind} JPEG should look like the PNG`)
  }

  // What is picked, or pointed at, or in the dark mode or any colours chosen in Settings, is not in the export: the file is the same as when nothing is picked.
  for (const [name, kind] of kinds) {
    await openDiagramNamed(name)
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 }, force: true })
    if (kind === 'sequence') await page.locator('.seq-message').nth(1).click({ force: true })
    else await page.keyboard.press('Control+a')
    await eventually(async () => (await page.locator('section.diagram .selected').count()) > 0, `something should be picked on the ${kind} diagram`)
    const picked = fs.readFileSync(await exported('SVG', 'svg', `${kind}-picked`), 'utf8')
    assert.equal(picked, svgOf[kind].svg, `the ${kind} export should be the same with things picked`)
    assert.ok((await page.locator('section.diagram .selected').count()) > 0, `what was picked should still be picked after the ${kind} export`)
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 }, force: true })
  }
  // A resized actor is exported at its new size, with the name under it.
  await openDiagramNamed('Use cases')
  await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 }, force: true })
  await nodeOf('Buyer').click({ position: { x: 20, y: 20 }, force: true })
  {
    const handle = await page.locator('.react-flow__node.selected .react-flow__resize-control.handle.bottom.right').boundingBox()
    const grip = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(grip.x + 50, grip.y + 60, { steps: 10 })
    await page.mouse.up()
    await eventually(async () => (await nodeOf('Buyer').locator('.usecase-node.actor').boundingBox()).width > 80, 'the actor should be resized')
    await page.locator('.react-flow__pane').click({ position: { x: 3, y: 3 }, force: true })
    const resized = fs.readFileSync(await exported('SVG', 'svg', 'actor-resized'), 'utf8')
    assert.ok(resized.includes('>Buyer<'), 'the name of the actor should be in the export')
    const figure = resized.match(/<svg x="[^"]+" y="[^"]+" width="([\d.]+)" height="([\d.]+)" viewBox="0 0 54 64"/)
    assert.ok(figure && Number(figure[1]) > 80 && Math.abs(Number(figure[1]) / Number(figure[2]) - 54 / 64) < 0.03, 'the figure should be exported at its new size')
    await menuClick('undo')
    await eventually(async () => Math.round((await nodeOf('Buyer').locator('.usecase-node.actor').boundingBox()).width) === 54)
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance', exact: true }).click()
  await page.getByRole('button', { name: 'Rose + Espresso', exact: true }).click()
  await page.getByRole('button', { name: 'Back to project' }).click()
  await setMode('Dark')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await openDiagramNamed('Orders')
  assert.equal(fs.readFileSync(await exported('SVG', 'svg', 'class-dark'), 'utf8'), svgOf.class.svg, 'an export is light, whatever the theme')
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'the theme should stay as it was')
  await setMode('Light')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance', exact: true }).click()
  await page.getByRole('button', { name: 'Neutral + Copper', exact: true }).click()
  await page.getByRole('button', { name: 'Back to project' }).click()

  // The labels in the menus are whole, in the normal weight, and the project name beside the logo is still bold.
  for (const name of ['File', 'Edit', 'View']) {
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name }).click()
    const wrong = await page.evaluate(() => [...document.querySelectorAll('.titlebar .menu-list.submenu .menu-item span')].filter((s) => s.scrollWidth > s.clientWidth + 1 || getComputedStyle(s).fontWeight !== '400').map((s) => s.textContent))
    assert.deepEqual(wrong, [], `the labels in ${name} should be whole and in the normal weight`)
    await page.keyboard.press('Escape')
  }
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.titlebar-left > span')).fontWeight), '600', 'the project name should stay bold')

  // The menu: a list under Export diagram as, reached with the keyboard too, and greyed out where there is nothing to export.
  {
    const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim())
    // Focus moves a moment after a key, so each step waits for it to land before the next key is pressed.
    const focusOn = (text, message) => eventually(async () => (await focused())?.startsWith(text), message)
    await page.getByRole('button', { name: 'Menu' }).focus()
    await page.keyboard.press('ArrowDown')
    await focusOn('File', 'the menu should open on File')
    await page.keyboard.press('ArrowRight') // File opens, on its first item.
    await focusOn('New project', 'Right should open File on its first item')
    for (let i = 0; i < 12 && !(await focused())?.startsWith('Export diagram as'); i++) {
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(100)
    }
    await focusOn('Export diagram as', 'the arrow keys should reach Export diagram as')
    await page.keyboard.press('ArrowRight')
    await focusOn('PNG', 'Right should open the list and land on the first format')
    await page.keyboard.press('ArrowDown')
    await focusOn('JPEG', 'Down should go to JPEG')
    await page.keyboard.press('ArrowDown')
    await focusOn('SVG', 'Down should go to SVG')
    await page.keyboard.press('ArrowLeft')
    await focusOn('Export diagram as', 'Left should go back to Export diagram as')
    assert.equal(await page.getByRole('menuitem', { name: 'SVG', exact: true }).count(), 0, 'Left should close the list')
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('menuitem', { name: 'File' }).count(), 0, 'Escape should close the menu')
  }
  // Nothing on the board, and nothing on an empty diagram, can be exported.
  const exportEntry = async () => {
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('menuitem', { name: 'File' }).click()
    const disabled = await page.getByRole('menuitem', { name: 'Export diagram as' }).isDisabled()
    await page.keyboard.press('Escape')
    return disabled
  }
  assert.equal(await exportEntry(), false, 'a diagram with something on it can be exported')
  await addDiagramFromMenu('Class diagram')
  await page.locator('section.diagram').waitFor()
  assert.equal(await exportEntry(), true, 'an empty diagram has nothing to export')
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  assert.equal(await exportEntry(), true, 'the board has no diagram to export')
  await page.getByRole('button', { name: 'Model', exact: true }).click()
  await app.close()

  // A diagram that is too wide for the normal resolution is saved smaller, when it is said so and asked. One that is far too large is not
  // exported at all, and the project can still be edited and saved.
  {
    const db = new Database(exportFile)
    db.prepare("UPDATE diagram_node SET x = x + 12000 WHERE diagram_id = 'd1' AND element_id = 'item'").run()
    db.close()
  }
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', exportFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await openDiagramNamed('Orders')
  const dialogText = () => page.locator('.dialog').innerText()
  {
    const svgFacts2 = await svgFacts(fs.readFileSync(await exported('SVG', 'svg', 'wide-svg'), 'utf8'))
    assert.ok(svgFacts2.width > 12000, 'the wide diagram should be wide')
    // Cancelled: nothing is saved.
    const cancelled = await exportAs('PNG', 'png', 'wide-cancelled')
    await page.locator('.dialog').waitFor()
    assert.match(await dialogText(), /large/i)
    assert.match(await dialogText(), /\d+% of the normal resolution/)
    await page.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.waitForTimeout(400)
    assert.equal(fs.existsSync(cancelled), false, 'nothing should be saved when it is cancelled')
    // Saved: smaller than the normal 2x, and inside the limits.
    const wide = await exportAs('PNG', 'png', 'wide-saved')
    await page.locator('.dialog').waitFor()
    const percent = Number((await dialogText()).match(/(\d+)% of the normal resolution/)[1])
    await page.locator('.dialog').getByRole('button', { name: 'Save', exact: true }).click()
    await eventually(async () => fs.existsSync(wide), 'the reduced PNG should be saved')
    const picture = await lookAt(wide, 'image/png')
    assert.ok(picture.width <= 16384 && picture.width * picture.height <= 24_000_000, 'the reduced PNG should be inside the limits')
    assert.ok(picture.width < Math.floor(svgFacts2.width * 2), 'the reduced PNG should be smaller than the normal one')
    assert.ok(Math.abs(Math.round((picture.width / svgFacts2.width / 2) * 100) - percent) <= 1, 'the dialog should give the resolution that was used')
  }
  await app.close()
  {
    const db = new Database(exportFile)
    db.prepare("UPDATE diagram_node SET x = x + 150000 WHERE diagram_id = 'd1' AND element_id = 'item'").run()
    db.close()
  }
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', exportFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  await openDiagramNamed('Orders')
  for (const [format, extension] of [['PNG', 'png'], ['JPEG', 'jpg'], ['SVG', 'svg']]) {
    const file = await exportAs(format, extension, `huge-${extension}`)
    await page.locator('.dialog').waitFor()
    assert.match(await dialogText(), /too large to export/i, `a diagram that is far too large should not be exported as ${format}`)
    assert.match(await dialogText(), /smaller diagrams/i, 'it should suggest splitting the diagram')
    assert.equal(await page.locator('.dialog').getByRole('button', { name: 'Save', exact: true }).count(), 0, 'there is no way to export it anyway')
    await page.locator('.dialog').getByRole('button', { name: 'OK', exact: true }).click()
    await page.waitForTimeout(300)
    assert.equal(fs.existsSync(file), false, `no ${format} file should be saved`)
  }
  // Editing and undo go on as before.
  const classesBefore = await page.locator('.class-node').count()
  await addFromMenu('Add class')
  await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
  await page.keyboard.press('Escape')
  await eventually(async () => (await page.locator('.class-node').count()) === classesBefore + 1, 'the diagram should still be editable after an export was refused')
  await menuClick('undo')
  await eventually(async () => (await page.locator('.class-node').count()) === classesBefore, 'and Undo should still work')

  // One export at a time: while one waits for the place to save it, the entry in the menu is greyed out, and only one question is asked.
  await openDiagramNamed('Architecture')
  const slowFile = path.join(exportDir, 'slow.png')
  await app.evaluate(({ dialog }, f) => {
    globalThis.saveQuestions = 0
    dialog.showSaveDialog = async () => {
      globalThis.saveQuestions++
      await new Promise((resolve) => setTimeout(resolve, 1500))
      return { canceled: false, filePath: f }
    }
  }, slowFile)
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('menuitem', { name: 'File' }).click()
  await page.getByRole('menuitem', { name: 'Export diagram as' }).click()
  await page.getByRole('menuitem', { name: 'PNG', exact: true }).click()
  assert.equal(await exportEntry(), true, 'Export diagram as should be greyed out while an export is going on')
  await eventually(async () => fs.existsSync(slowFile), 'the slow export should be saved')
  assert.equal(await app.evaluate(() => globalThis.saveQuestions), 1, 'only one export should have asked where to save')
  await eventually(async () => (await exportEntry()) === false, 'Export diagram as should be there again when the export is done')

  // A save that fails leaves no file, and no half-written one: one is sent to a folder that is not there, and one to a name that is a folder.
  const filesBefore = fs.readdirSync(exportDir).sort()
  await exportAs('PNG', 'png', 'unused', path.join(exportDir, 'no-such-folder', 'x.png'))
  await page.locator('.dialog').waitFor()
  assert.match(await dialogText(), /could not be exported/i, 'a save that fails should say so')
  await page.locator('.dialog').getByRole('button', { name: 'OK', exact: true }).click()
  const folderAsName = path.join(exportDir, 'a-folder.png')
  fs.mkdirSync(folderAsName)
  await exportAs('PNG', 'png', 'unused', folderAsName)
  await page.locator('.dialog').waitFor()
  assert.match(await dialogText(), /could not be exported/i, 'a save onto a folder should say so')
  await page.locator('.dialog').getByRole('button', { name: 'OK', exact: true }).click()
  assert.deepEqual(fs.readdirSync(exportDir).sort(), [...filesBefore, 'a-folder.png', 'slow.png'].filter((f, i, all) => all.indexOf(f) === i).sort(), 'no half-written or temporary file should be left')
  assert.equal(fs.statSync(folderAsName).isDirectory(), true, 'what was already there should be left as it was')
  await eventually(async () => (await exportEntry()) === false, 'a failed export should not leave the menu greyed out')
  await app.close()
  fs.rmSync(exportFile, { force: true })
  fs.rmSync(exportDir, { recursive: true, force: true })
})

section('arrange', [], async () => {
  // Arrange: the boxes are put in order by their lines, on the grid, without overlapping, reading from the left until top to bottom is chosen for
  // that kind of diagram. Arranging leaves what is picked as it was. With one box picked the button is greyed out, with
  // several only those boxes move, and the others stay exactly where they were. Notes go below the rest, Undo puts back the places and the
  // ends of the lines, and a sequence diagram has no such button.
  const arrangeFile = path.join(os.tmpdir(), `aekumi-arrange-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', arrangeFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  {
    const arrangeButton = page.locator('header.toolbar').getByRole('button', { name: /^Arrange (Diagram|Selection)$/ })
    const rects = () => page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { name: el.innerText.split('\n')[0], x: r.x, y: r.y, width: r.width, height: r.height } }))
    const rectOf = async (name) => (await rects()).find((r) => r.name.includes(name))
    const placeOf = (name) => nodeOf(name).evaluate((e) => (e.style.transform.match(/-?[\d.]+/g) ?? []).map(Number).slice(0, 2))
    const touching = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    const noOverlap = async (message) => {
      const all = await rects()
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.equal(touching(a, b), false, `${message}: ${a.name} and ${b.name} overlap`)))
    }
    const edgePath = () => page.locator('.react-flow__edge-path').first().getAttribute('d')
    const namedBox = async (add, name) => {
      await addFromMenu(add)
      await page.getByLabel('Edit name').fill(name)
      await page.keyboard.press('Enter')
      await nodeOf(name).waitFor()
    }
    const clearPick = () => page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    const undoOnce = () => page.getByRole('button', { name: 'Undo' }).click()

    // A class diagram. Four classes are added one after the other, so they lie on top of each other until they are arranged.
    for (const name of ['Alpha', 'Beta', 'Gamma', 'Delta']) await namedBox('Add class', name)
    await page.waitForTimeout(600) // Wait for the classes to be measured.
    await clearPick()
    assert.equal(await arrangeButton.getAttribute('aria-label'), 'Arrange Diagram', 'with nothing picked the button arranges the diagram')
    assert.equal(await arrangeButton.isDisabled(), false)
    await page.getByRole('button', { name: 'Arrange direction', exact: true }).click()
    assert.equal(await page.getByRole('menuitem', { name: 'Tidy lines only' }).count(), 1, 'a class diagram has Tidy lines only')
    await page.keyboard.press('Escape')
    await arrangeButton.click()
    await eventually(async () => {
      const all = await rects()
      return all.every((a, i) => all.slice(i + 1).every((b) => !touching(a, b)))
    }, 'arranging should leave no two classes on top of each other')
    for (const name of ['Alpha', 'Beta', 'Gamma', 'Delta']) for (const v of await placeOf(name)) assert.equal(v % 10, 0, `${name} should be on the grid`)
    assert.equal(await page.locator('.react-flow__node.selected').count(), 0, 'arranging with nothing picked should leave nothing picked')
    await page.locator('section.diagram[data-picked="0"]').waitFor()

    // A line from Alpha to Beta, between crosses chosen by hand. Arranging puts Alpha above Beta and lets the line choose its own ends again.
    await dragTo(nodeOf('Alpha').locator('.anchor[data-handleid="right-0.5"]'), nodeOf('Beta').locator('.anchor[data-handleid="left-0.5"]'))
    await page.locator('.react-flow__edge').waitFor({ state: 'attached' })
    await eventually(async () => ((await edgePath()) ?? '').length > 10, 'the line should be drawn')
    const before = { alpha: await placeOf('Alpha'), beta: await placeOf('Beta'), gamma: await placeOf('Gamma'), delta: await placeOf('Delta'), line: await edgePath() }
    await clearPick()
    await arrangeButton.click()
    await eventually(async () => (await placeOf('Alpha'))[0] < (await placeOf('Beta'))[0], 'the class a line leaves should be left of the class it reaches')
    await noOverlap('after arranging with a line')
    assert.notEqual(await edgePath(), before.line, 'the line should be drawn between the new places')

    // One Undo puts every class back, and the line back on the crosses it was drawn between.
    await undoOnce()
    await eventually(async () => JSON.stringify([await placeOf('Alpha'), await placeOf('Beta'), await placeOf('Gamma'), await placeOf('Delta')]) === JSON.stringify([before.alpha, before.beta, before.gamma, before.delta]), 'one Undo should put every class back')
    await eventually(async () => (await edgePath()) === before.line, 'Undo should put the line back on its crosses')

    // With one class picked the button says what it would do and is greyed out. With two it arranges those two, and nothing else moves.
    await nodeOf('Alpha').click({ position: { x: 20, y: 10 } })
    assert.equal(await arrangeButton.getAttribute('aria-label'), 'Arrange Selection')
    assert.equal(await arrangeButton.isDisabled(), true, 'one picked class has nothing to be arranged with')
    await page.keyboard.down('Shift')
    await nodeOf('Beta').click({ position: { x: 20, y: 10 } })
    await page.keyboard.up('Shift')
    await page.locator('section.diagram[data-picked="2"]').waitFor()
    assert.equal(await arrangeButton.isDisabled(), false, 'two picked classes can be arranged')
    const cornerBefore = { x: Math.min(before.alpha[0], before.beta[0]), y: Math.min(before.alpha[1], before.beta[1]) }
    await arrangeButton.click()
    await eventually(async () => (await placeOf('Alpha'))[0] < (await placeOf('Beta'))[0], 'the picked classes should be arranged')
    assert.equal(await page.locator('.react-flow__node.selected').count(), 2, 'arranging should leave the same two classes picked')
    assert.equal(await nodeOf('Alpha').evaluate((e) => e.classList.contains('selected')) && await nodeOf('Beta').evaluate((e) => e.classList.contains('selected')), true)
    assert.deepEqual(await placeOf('Gamma'), before.gamma, 'a class that is not picked should not move')
    assert.deepEqual(await placeOf('Delta'), before.delta, 'a class that is not picked should not move')
    const [ax, ay] = await placeOf('Alpha')
    const [bx, by] = await placeOf('Beta')
    // The picked classes keep their top left corner, unless that leaves them nearer than 40 to a class that is not picked, and then they move as one.
    const areaOf = async (name) => nodeOf(name).evaluate((e) => ({ x: Number(e.style.transform.match(/-?[\d.]+/g)[0]), y: Number(e.style.transform.match(/-?[\d.]+/g)[1]), width: e.offsetWidth, height: e.offsetHeight }))
    const room = (a, b) => Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height))
    for (const picked of ['Alpha', 'Beta']) for (const other of ['Gamma', 'Delta']) assert.ok(room(await areaOf(picked), await areaOf(other)) >= 40, `${picked} should be at least 40 from ${other}`)
    const moved = { x: Math.min(ax, bx) - cornerBefore.x, y: Math.min(ay, by) - cornerBefore.y }
    assert.ok(moved.x % 10 === 0 && moved.y % 10 === 0, 'the group should move by whole steps')
    await undoOnce()
    await eventually(async () => JSON.stringify(await placeOf('Alpha')) === JSON.stringify(before.alpha), 'Undo should put the picked classes back')

    // The direction is chosen beside the button. It arranges at once, is ticked, and is kept for class diagrams only: an architecture diagram below
    // still reads from the left.
    await clearPick()
    const directionButton = page.locator('header.toolbar').getByRole('button', { name: 'Arrange direction' })
    await directionButton.click()
    assert.equal(await page.getByRole('menuitemradio', { name: 'Left to right' }).getAttribute('aria-checked'), 'true', 'left to right should be ticked to begin with')
    assert.equal(await page.getByRole('menuitemradio', { name: 'Top to bottom' }).getAttribute('aria-checked'), 'false')
    await page.getByRole('menuitemradio', { name: 'Top to bottom' }).click()
    await eventually(async () => (await placeOf('Alpha'))[1] < (await placeOf('Beta'))[1], 'top to bottom should put the class a line leaves above the class it reaches')
    await noOverlap('top to bottom')
    await directionButton.click()
    assert.equal(await page.getByRole('menuitemradio', { name: 'Top to bottom' }).getAttribute('aria-checked'), 'true', 'the direction that was chosen should be ticked')
    await page.keyboard.press('Escape')
    await undoOnce()
    await eventually(async () => JSON.stringify(await placeOf('Alpha')) === JSON.stringify(before.alpha), 'one Undo should put the classes back')
    await arrangeButton.click()
    await eventually(async () => (await placeOf('Alpha'))[1] < (await placeOf('Beta'))[1], 'the button should arrange in the direction that was chosen')

    // A note goes below the classes that are joined, and does not cover any. Classes with no line go in rows under them too.
    await clearPick()
    await addFromMenu('Add note')
    await page.waitForTimeout(300)
    await page.keyboard.press('Escape')
    await clearPick()
    await arrangeButton.click()
    await eventually(async () => {
      const all = await rects()
      const note = all.find((r) => !/Alpha|Beta|Gamma|Delta/.test(r.name))
      const joined = all.filter((r) => /Alpha|Beta/.test(r.name))
      const loose = all.filter((r) => /Gamma|Delta/.test(r.name))
      return note && joined.every((c) => note.y >= c.y + c.height && loose.every((l) => l.y >= c.y + c.height)) && all.every((a, i) => all.slice(i + 1).every((b) => !touching(a, b)))
    }, 'the note should go below the classes')

    // An architecture diagram reads from the left: what uses something comes before it.
    await addDiagramFromMenu('Architecture diagram')
    await namedBox('Add container', 'Web')
    await page.waitForTimeout(300)
    assert.equal(await arrangeButton.isDisabled(), true, 'a diagram with one box has nothing to arrange')
    await namedBox('Add datastore', 'Store')
    const store = await centre(nodeOf('Store'))
    await page.mouse.move(store.x, store.y)
    await page.mouse.down()
    await page.mouse.move(store.x + 120, store.y + 260, { steps: 15 })
    await page.mouse.up()
    await dragTo(nodeOf('Web').locator('.anchor[data-handleid="right-0.5"]'), nodeOf('Store').locator('.anchor[data-handleid="left-0.5"]'))
    await page.locator('.react-flow__edge').waitFor({ state: 'attached' })
    await clearPick()
    await arrangeButton.click()
    await eventually(async () => (await placeOf('Web'))[0] < (await placeOf('Store'))[0], 'what uses something should be to the left of it')
    await noOverlap('architecture diagram')
    // One line between two boxes is clear, so Tidy lines only has nothing to change and says so.
    await page.getByRole('button', { name: 'Arrange direction', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Tidy lines only' }).click()
    await page.getByText('Nothing to tidy.').waitFor()
    await page.locator('.react-flow__edge').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await page.getByLabel('Label', { exact: true }).fill('changes the saved packs on this computer')
    await clearPick()
    await arrangeButton.click()
    await eventually(() => page.evaluate(() => {
      const name = document.querySelector('.line-label')?.getBoundingClientRect()
      return !!name && [...document.querySelectorAll('.react-flow__node')].every((node) => {
        const b = node.getBoundingClientRect()
        return name.right <= b.left || b.right <= name.left || name.bottom <= b.top || b.bottom <= name.top
      })
    }), 'arranging should leave room for the label of a line')

    // The label slides along its line, is made wider by its side, and goes back by a double-click. What shows while dragging is what is kept.
    const lineName = page.locator('.line-name')
    const nameBox = async () => Object.fromEntries(Object.entries(await lineName.boundingBox()).map(([key, value]) => [key, Math.round(value)]))
    const pull = async (target, dx, dy, finish = () => page.mouse.up()) => {
      const from = await centre(target)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 })
      await page.waitForTimeout(100)
      const shown = await nameBox()
      await finish()
      await page.mouse.up()
      await page.waitForTimeout(300)
      return { shown, kept: await nameBox() }
    }
    await page.waitForTimeout(300)
    const first = await nameBox()
    const slid = await pull(lineName, 30, 25)
    assert.deepEqual(slid.kept, slid.shown, 'the label should stay where it was shown while dragged')
    assert.ok(slid.kept.x > first.x, 'the label should move along the line')
    assert.equal(slid.kept.y, first.y, 'the label should stay on the line')
    const boxIs = async (box, message) => eventually(async () => JSON.stringify(await nameBox()) === JSON.stringify(box), message)
    await menuClick('undo')
    await boxIs(first, 'Undo should put the label back where it was')
    await menuClick('redo')
    await boxIs(slid.kept, 'Redo should move the label again')
    const escaped = await pull(lineName, -40, 0, () => page.keyboard.press('Escape'))
    assert.notDeepEqual(escaped.shown, slid.kept, 'a picked line should still let its label be dragged')
    assert.deepEqual(escaped.kept, slid.kept, 'Escape should leave the label where it was')
    const narrowed = await pull(page.locator('.line-name-handle.right'), -20, 0)
    assert.deepEqual(narrowed.kept, narrowed.shown, 'the label should keep the width shown while dragged')
    assert.ok(narrowed.kept.width < slid.kept.width, 'dragging a side inwards should make the label narrower')
    // Dragged past the end of its line, it stops short of what is there.
    await pull(lineName, 600, 0)
    assert.equal(await page.evaluate(() => {
      const name = document.querySelector('.line-name').getBoundingClientRect()
      return [...document.querySelectorAll('.line-end-handle')].filter((e) => {
        const b = e.getBoundingClientRect()
        return !(name.right <= b.left || b.right <= name.left || name.bottom <= b.top || b.bottom <= name.top)
      }).length
    }), 0, 'the label should cover neither end of its line')
    // Edits to one line within a second are one undo step, so the next one waits.
    await page.waitForTimeout(1100)
    const atEnd = await nameBox()
    const widened = await pull(page.locator('.line-name-handle.left'), -50, 0)
    assert.deepEqual(widened.kept, widened.shown, 'a label by an end should not move when let go after being made wider')
    await menuClick('undo')
    await boxIs(atEnd, 'Undo should put the width back')
    const crushed = await pull(page.locator('.line-name-handle.right'), -300, 0)
    assert.ok(crushed.kept.width <= atEnd.width, 'a side dragged past the middle should leave the label at its narrowest')
    // The line has a menu. Reset name place puts the label back, and Edit name types the name on the line, with Escape giving it up.
    await lineName.click({ button: 'right' })
    for (const item of ['Edit name', 'Reverse direction', 'Reset route', 'Reset name place', 'Delete']) await page.getByRole('menuitem', { name: new RegExp(`^${item}`) }).waitFor()
    await page.getByRole('menuitem', { name: 'Reset name place', exact: true }).click()
    await eventually(async () => JSON.stringify(await nameBox()) === JSON.stringify(first), 'Reset name place should put the label back')
    await lineName.dblclick()
    const typedName = page.getByRole('textbox', { name: 'Edit name', exact: true })
    await typedName.waitFor()
    await page.keyboard.press('Escape')
    await eventually(async () => (await typedName.count()) === 0 && (await lineName.count()) === 1, 'Escape should leave the name as it was')
    await page.waitForTimeout(1100)
    await lineName.dblclick()
    await typedName.waitFor()
    await page.keyboard.type('is written to')
    await page.keyboard.press('Enter')
    await eventually(async () => (await lineName.innerText()).replace(/\s+/g, ' ').includes('is written to'), 'the name typed on the line should show on it')
    await menuClick('undo')
    await eventually(async () => !(await lineName.innerText()).includes('is written to'), 'Undo should put the old name back')
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()

    // A use case diagram: the actor goes on the left, and the boundary is made to fit the use case that is in it, with room round it.
    await addDiagramFromMenu('Use case diagram')
    await namedBox('Add actor', 'Shopper')
    await namedBox('Add use case', 'Order')
    await addFromMenu('Add system boundary')
    await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
    await page.keyboard.press('Escape')
    await clearPick()
    const inBoundary = await centre(page.locator('.usecase-node.system_boundary'))
    const oval = await centre(nodeOf('Order'))
    await page.mouse.move(oval.x, oval.y)
    await page.mouse.down()
    await page.mouse.move(inBoundary.x, inBoundary.y, { steps: 15 })
    await page.mouse.up()
    await clearPick()
    await page.waitForTimeout(400)
    await arrangeButton.click()
    await eventually(async () => {
      const actor = await rectOf('Shopper')
      const useCase = await rectOf('Order')
      const frame = (await rects()).find((r) => r.name.includes('System'))
      return actor && useCase && frame && actor.x + actor.width < frame.x && useCase.x - frame.x >= 20 && useCase.y - frame.y >= 20 && frame.x + frame.width - (useCase.x + useCase.width) >= 20 && frame.y + frame.height - (useCase.y + useCase.height) >= 20
    }, 'the actor should be left of the boundary, which should fit the use case with room round it')

    // A sequence diagram lays itself out, and has no Arrange button.
    await addDiagramFromMenu('Sequence diagram')
    await page.locator('header.toolbar').waitFor()
    assert.equal(await arrangeButton.count(), 0, 'a sequence diagram should have no Arrange button')
  }
  await app.close()
  fs.rmSync(arrangeFile, { force: true })
})

section('template', [], async () => {
  // Templates: the Template view of the panel shows what is picked, the diagram or the project as text made from the model. It can be copied, and changed text
  // is reviewed before it is applied: changes to what is there are accepted one at a time, what is new is accepted as a whole, and what is applied is one step.
  // A template with a problem changes nothing. The Properties view shows the diagram and the project when nothing is picked.
  const templateFile = path.join(os.tmpdir(), `aekumi-template-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', templateFile, settingsFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  {
    const props = page.locator('section[data-panel="properties"]')
    const panel = page.locator('section[aria-label="Template"]')
    const text = panel.getByRole('textbox', { name: 'Template', exact: true })
    const templateButton = page.getByRole('button', { name: 'Template', exact: true })
    // Windows keeps line breaks on the clipboard as two characters.
    const clipboardText = async () => (await app.evaluate(({ clipboard }) => clipboard.readText())).replace(/\r\n/g, '\n')
    const nodes = page.locator('.react-flow__node')
    const clearPick = () => page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
    const namedClass = async (name) => {
      await addFromMenu('Add class')
      await page.getByLabel('Edit name').fill(name)
      await page.keyboard.press('Enter')
      await nodeOf(name).waitFor()
    }
    const widthOfDock = async (side) => (await page.locator(`[data-dock="${side}"]`).boundingBox()).width
    const change = async (edit) => {
      const data = JSON.parse(await text.inputValue())
      edit(data)
      await text.fill(JSON.stringify(data, null, 2))
    }
    const undoOnce = () => page.getByRole('button', { name: 'Undo' }).click()

    await namedClass('Alpha')
    await namedClass('Beta')
    await page.waitForTimeout(400)
    await clearPick()

    // With nothing picked, the Properties view is about the diagram and the project.
    await page.getByRole('button', { name: 'Right panels', exact: true }).click()
    await props.waitFor()
    await props.getByText('Diagram', { exact: true }).waitFor()
    await props.getByText('2 elements, 0 relationships').first().waitFor()
    assert.equal(await props.getByText('2 elements, 0 relationships, 1 diagram').count(), 1, 'the project should say how much is in it')
    const narrow = await widthOfDock('right')

    // The template is wider and takes the place of the right panels, which come back at their width when it is closed.
    await templateButton.click()
    await text.waitFor()
    await eventually(async () => (await widthOfDock('template')) > narrow + 100, 'the template should be wider')
    await props.waitFor({ state: 'detached' })
    await panel.getByRole('button', { name: 'Close template' }).click()
    await props.waitFor()
    await eventually(async () => Math.abs((await widthOfDock('right')) - narrow) < 2, 'the panels should go back to their width')
    await templateButton.click()

    // It is the diagram when nothing is picked, and it can be the project. It is made from the model, so it is as the diagram is now.
    const first = JSON.parse(await text.inputValue())
    assert.deepEqual([first.format, first.version, first.elements.map((e) => e.name), first.diagrams.map((d) => d.elements.length)], ['aekumi-template', 1, ['Alpha', 'Beta'], [2]])
    assert.ok(first.elements.every((e) => /^[0-9a-f]{8}$/.test(e.id) && e.key), 'every element should have its id and a key')
    await panel.getByRole('button', { name: 'Project' }).click()
    assert.equal(JSON.parse(await text.inputValue()).diagrams.length, 1)
    await panel.getByRole('button', { name: 'Diagram', exact: true }).click()
    await namedClass('Gamma')
    await clearPick()
    await eventually(async () => JSON.parse(await text.inputValue()).elements.length === 3, 'the template should follow the model')

    // Picking an element makes it the element's template, with the lines that touch it.
    await nodeOf('Alpha').click({ position: { x: 20, y: 10 } })
    await eventually(async () => JSON.parse(await text.inputValue()).elements.map((e) => e.name).join() === 'Alpha', 'a picked element should be shown by itself')
    await clearPick()

    // Copy puts the text on the clipboard, and so does the guide.
    await eventually(async () => JSON.parse(await text.inputValue()).elements.length === 3)
    await panel.getByRole('button', { name: 'Copy', exact: true }).click()
    await eventually(async () => (await clipboardText()) === (await text.inputValue()), 'Copy should put the template on the clipboard')
    await panel.getByRole('button', { name: 'Copy AI guide' }).click()
    await eventually(async () => (await clipboardText()).startsWith('# Aekumi template guide'), 'Copy guide should put the guide on the clipboard')
    assert.ok(!(await clipboardText()).includes('$schema') && (await clipboardText()).length < 9000, 'the guide should be short, with no schema in it')

    // Text that says nothing new is reviewed and found to change nothing.
    await text.fill(JSON.stringify(JSON.parse(await text.inputValue())))
    await panel.getByRole('button', { name: 'Review' }).click()
    await page.locator('.toast', { hasText: 'No changes' }).waitFor()
    await panel.getByRole('button', { name: 'Discard' }).click()

    // A template with a problem changes nothing: an id that is not in the project, and a misspelt field.
    const before = await nodes.count()
    await change((d) => d.elements.push({ id: 'ffffffff', type: 'class', name: 'Ghost' }))
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByText('Problems', { exact: true }).waitFor()
    assert.ok((await panel.locator('.template-list').innerText()).includes('ffffffff'), 'the problem should say which id')
    assert.equal(await panel.getByRole('button', { name: /^Apply/ }).count(), 0, 'a template with a problem cannot be applied')
    await text.fill('{ "format": "aekumi-template", "version": 1, "elements": [{ "type": "class", "name": "X", "colour": "red" }] }')
    await panel.getByRole('button', { name: 'Review' }).click()
    assert.ok((await panel.locator('.template-list').innerText()).includes('colour'), 'a field that is not known should be named')
    await panel.getByRole('button', { name: 'Discard' }).click()
    assert.equal(await nodes.count(), before, 'a template with a problem should change nothing')

    // A change to an element that is there, and something new. Review lists both, Apply makes them in one step, and one Undo takes both back.
    const rectsNow = () => nodes.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, text: el.innerText.split('\n')[0] } }))
    const existing = Object.fromEntries((await rectsNow()).map((b) => [b.text, b]))
    await change((d) => {
      d.elements.find((e) => e.name === 'Alpha').name = 'Alpha two'
      d.elements.find((e) => e.name === 'Alpha two').description = 'Changed by a template'
      d.elements.push({ key: 'delta', type: 'class', name: 'Delta', properties: { attributes: [{ name: 'size', type: 'int' }], operations: [] } })
      d.relationships.push({ type: 'association', from: d.elements[0].key, to: 'delta', label: 'is joined' })
      d.diagrams[0].elements.push('delta')
      d.diagrams[0].notes.push({ text: 'From a template', style: 'note' })
    })
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByText('Changes', { exact: true }).waitFor()
    const reviewText = await panel.innerText()
    assert.ok(reviewText.includes('name: "Alpha" → "Alpha two"') && reviewText.includes('Used on'), 'the review should show the change and where the element is used')
    assert.ok(reviewText.includes('class Delta') && reviewText.includes('association Alpha two → Delta'), 'the review should list what is new')
    await panel.getByRole('button', { name: /^Apply 1 change and what is new/ }).click()
    await page.locator('.toast', { hasText: /^Applied 1 change/ }).waitFor()
    await nodeOf('Alpha two').waitFor()
    await nodeOf('Delta').waitFor()
    await page.locator('.note-node', { hasText: 'From a template' }).waitFor()
    await page.locator('.react-flow__edge').first().waitFor({ state: 'attached' })
    assert.equal(await nodes.count(), before + 2, 'the new class and the note should be on the diagram')
    // What was there has not moved, and what is new is clear of all of it.
    const after = await rectsNow()
    for (const name of ['Alpha two', 'Beta', 'Gamma']) {
      const was = existing[name === 'Alpha two' ? 'Alpha' : name]
      const now = after.find((b) => b.text.startsWith(name))
      assert.deepEqual([now.x, now.y], [was.x, was.y], `${name} should not have moved`)
    }
    const made = after.filter((b) => b.text.startsWith('Delta') || b.text.startsWith('From a template'))
    assert.equal(made.length, 2)
    for (const m of made) for (const old of after.filter((b) => !made.includes(b))) assert.equal(m.x < old.x + old.width && old.x < m.x + m.width && m.y < old.y + old.height && old.y < m.y + m.height, false, `${m.text} should be clear of ${old.text}`)
    await undoOnce()
    await eventually(async () => (await nodes.count()) === before && (await nodeOf('Alpha').count()) === 1, 'one Undo should take the whole template back')
    await page.getByRole('button', { name: 'Redo' }).click()
    await nodeOf('Alpha two').waitFor()
    await undoOnce()
    await nodeOf('Alpha').first().waitFor()

    // Changes are accepted one at a time. A change that is turned down is not made, and what is new is accepted as a whole.
    await change((d) => {
      d.elements.find((e) => e.name === 'Alpha').name = 'Alpha three'
      d.elements.find((e) => e.name === 'Beta').name = 'Beta three'
      d.elements.push({ key: 'eps', type: 'class', name: 'Epsilon' })
      d.diagrams[0].elements.push('eps')
    })
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByText('Changes', { exact: true }).waitFor()
    await panel.getByRole('checkbox').first().uncheck()
    await panel.getByRole('button', { name: /^Apply 1 change and what is new/ }).click()
    await nodeOf('Beta three').waitFor()
    await nodeOf('Epsilon').waitFor()
    assert.equal(await nodeOf('Alpha').count(), 1, 'the change that was turned down should not be made')
    assert.equal(await nodeOf('Alpha three').count(), 0)
    await undoOnce()
    await eventually(async () => (await nodes.count()) === before && (await nodeOf('Beta').count()) === 1)

    // A sequence diagram is made from lifelines and messages, with the operation a call needs, and one Undo takes it away.
    await change((d) => {
      const alpha = d.elements.find((e) => e.name === 'Alpha')
      const beta = d.elements.find((e) => e.name === 'Beta')
      d.diagrams.push({ type: 'sequence', name: 'Talk', lifelines: [alpha.key, beta.key], messages: [{ from: alpha.key, to: beta.key, kind: 'call', text: 'ping()' }, { from: beta.key, to: alpha.key, kind: 'return', text: 'pong' }] })
    })
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByText('sequence diagram Talk (2 lifelines, 2 messages)').waitFor()
    await panel.getByRole('button', { name: /^Apply/ }).click()
    await page.locator('.sidebar').getByRole('button', { name: 'Talk', exact: true }).waitFor()
    await page.locator('.sidebar').getByRole('button', { name: 'Talk', exact: true }).click()
    await eventually(async () => (await page.locator('.seq-message').count()) === 2 && (await page.locator('.seq-head').count()) === 2, 'the sequence diagram should have its lifelines and messages')
    await undoOnce()
    await page.locator('.sidebar').getByRole('button', { name: 'Talk', exact: true }).waitFor({ state: 'detached' })
    await eventually(async () => (await nodes.count()) === before && (await nodeOf('Alpha').count()) === 1, 'Undo should take the sequence diagram away and show the class diagram again')
    await clearPick()

    // What was reviewed is not applied to a project that has changed since.
    await change((d) => { d.elements.find((e) => e.name === 'Alpha').name = 'Alpha four' })
    await panel.getByRole('button', { name: 'Review' }).click()
    await panel.getByRole('button', { name: /^Apply/ }).waitFor()
    await nodeOf('Beta').click({ position: { x: 20, y: 10 } })
    await page.keyboard.press('F2')
    await page.getByLabel('Edit name').fill('Beta renamed')
    await page.keyboard.press('Enter')
    await panel.getByText('The project has changed. Review again.').waitFor()
    assert.equal(await panel.getByRole('button', { name: /^Apply/ }).isDisabled(), true, 'a review of a project that has changed cannot be applied')
    await menuClick('undo')

    // The template closes from its own button, at the right of its heading.
    await panel.getByRole('button', { name: 'Close template' }).click()
    await panel.waitFor({ state: 'detached' })
  }
  await app.close()
  fs.rmSync(templateFile, { force: true })
})

section('appearance', [], async () => {
  // Settings: a page over the project with Appearance. It opens from the title bar, the View menu and Ctrl+, and goes back to the project exactly as it
  // was. Options are previewed when they are pointed at or have the focus, and only a click applies and saves them. The choice is for the whole app, is
  // kept when the app is started again, follows the system in System mode, and carries over what an earlier version saved.
  const appearanceFile = path.join(os.tmpdir(), `aekumi-appearance-${Date.now()}.aekumi`)
  const appearanceDir = path.join(os.tmpdir(), `aekumi-appearance-data-${Date.now()}`)
  const appearanceFlag = `--user-data-dir=${appearanceDir}`
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', appearanceFile, appearanceFlag] })
  page = await app.firstWindow()
  await page.bringToFront()
  {
    const root = (name) => page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name)
    const preview = (name) => page.locator('.preview').evaluate((el, n) => el.style.getPropertyValue(n), name)
    const settings = page.locator('.settings')
    const gear = page.getByRole('button', { name: 'Settings', exact: true })
    const option = (name, group) => (group ? page.getByRole('group', { name: group }) : page).getByRole('button', { name, exact: true })
    const pressed = async (name, group) => (await option(name, group).getAttribute('aria-pressed')) === 'true'
    const themeLabel = () => page.locator('.settings-options section').nth(1).locator('.section-label span').innerText()
    const previewLabel = () => page.locator('.settings-preview .section-label span').innerText()
    const closeSettings = () => page.getByRole('button', { name: 'Back to project' }).click()

    await addFromMenu('Add class')
    await page.waitForFunction(() => document.activeElement?.classList.contains('node-input'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    await page.locator('.react-flow__node').first().click({ position: { x: 20, y: 10 } })
    await page.locator('.react-flow__node.selected').waitFor()
    const before = {
      title: await page.title(),
      viewport: await page.locator('.react-flow__viewport').getAttribute('style'),
      box: await page.locator('.react-flow__node').first().boundingBox(),
      undo: await page.getByRole('button', { name: 'Undo' }).isDisabled(),
    }

    // It opens from the button, which shows that it is open, and from Ctrl+, and the View menu. The project underneath cannot be reached.
    assert.equal(await settings.count(), 0)
    await gear.click()
    await settings.waitFor()
    assert.equal(await gear.getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.app-body[inert]').count(), 1, 'the project should be switched off while Settings is open')

    // It opens on General: the version, the link to the project page, which opens in the browser, and the licences, which are closed until they are asked for.
    assert.equal(await page.getByRole('button', { name: 'General', exact: true }).getAttribute('aria-current'), 'page', 'Settings should open on General')
    assert.equal(await page.getByRole('heading', { name: 'General' }).count(), 1)
    assert.equal(await page.locator('.about-name').innerText(), `Aekumi ${JSON.parse(fs.readFileSync('package.json', 'utf8')).version}`, 'the version should be the one in package.json')
    await app.evaluate(({ shell }) => {
      globalThis.opened = []
      shell.openExternal = async (url) => { globalThis.opened.push(url) }
    })
    await page.getByRole('button', { name: 'github.com/Asorajx/Aekumi' }).click()
    await eventually(async () => (await app.evaluate(() => globalThis.opened)).join() === 'https://github.com/Asorajx/Aekumi', 'the link should open the project page in the browser')
    // The licences are a short list, each closed until it is asked for. A library shows its notice and website, and every notice is under Full licence notices.
    assert.equal(await page.locator('.licence pre').isVisible(), false, 'the full notices should be closed until they are asked for')
    assert.equal(await page.locator('.licence-detail').first().isVisible(), false, 'a library should be closed until it is asked for')
    await page.locator('.licence summary', { hasText: 'React Flow' }).click()
    assert.match(await page.locator('.licence-detail').first().innerText(), /webkid GmbH/, 'the notice of React Flow should be shown')
    await page.locator('.licence summary', { hasText: 'Dagre' }).click()
    assert.equal(await page.locator('.licence[open]').count(), 2, 'more than one library can stay open')
    await page.getByRole('button', { name: 'reactflow.dev' }).click()
    await eventually(async () => (await app.evaluate(() => globalThis.opened)).at(-1) === 'https://reactflow.dev', 'the website of a library should open in the browser')
    await page.locator('.licence summary', { hasText: 'Full licence notices' }).click()
    assert.match(await page.locator('.licence pre').innerText(), /Chris Pettitt[\s\S]*SIL OPEN FONT LICENSE/, 'the full notices should be shown')

    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    assert.equal(await page.getByRole('heading', { name: 'Appearance' }).count(), 1)
    assert.equal(await page.locator('.licence').count(), 0, 'the licences are on the General page only')
    await closeSettings()
    await settings.waitFor({ state: 'detached' })
    await page.keyboard.press('Control+,')
    await settings.waitFor()
    await page.keyboard.press('Escape')
    await settings.waitFor({ state: 'detached' })
    await openMenu('View')
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await settings.waitFor()
    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    assert.ok(await page.getByText('Appearance', { exact: true }).first().isVisible())
    assert.equal(await page.getByText('Settings', { exact: true }).count() > 0, true, 'the sidebar should be headed Settings')

    // Neutral and Copper is where it starts, with every name showing, and the mode follows the system.
    assert.equal(await pressed('Neutral + Copper'), true)
    assert.equal(await pressed('Neutral', 'Environment'), true)
    assert.equal(await pressed('Copper', 'Accent'), true)
    assert.equal(await pressed('System'), true)
    assert.equal(await themeLabel(), 'Neutral + Copper')
    assert.equal(await page.locator('.option-grid.presets .option').count(), 12)
    assert.equal(await page.getByRole('group', { name: 'Environment' }).locator('.option').count(), 10)
    assert.equal(await page.getByRole('group', { name: 'Accent' }).locator('.option').count(), 9)
    assert.equal(await root('--primary'), '#d49365')

    // Pointing at an option changes the preview and nothing else, and moving away puts it back. The focus does the same.
    await option('Lavender + Graphite').hover()
    await eventually(async () => (await preview('--primary')) === '#2A2D34', 'pointing at a theme should preview it')
    assert.equal(await previewLabel(), 'Lavender + Graphite')
    assert.equal(await root('--primary'), '#d49365', 'the page should keep its colours while an option is pointed at')
    assert.equal(await pressed('Neutral + Copper'), true, 'pointing at an option should not choose it')
    assert.equal(await page.evaluate(() => localStorage.getItem('aekumi.accent')), null, 'pointing at an option should not save anything')
    await page.mouse.move(700, 20)
    await eventually(async () => (await preview('--primary')) === '#d49365', 'moving away should put the preview back')
    assert.equal(await previewLabel(), 'Neutral + Copper')
    await option('Ocean', 'Environment').hover()
    assert.equal(await previewLabel(), 'Ocean + Copper', 'an environment is previewed with the accent that is chosen')
    await option('Rose', 'Accent').hover()
    assert.equal(await previewLabel(), 'Neutral + Rose', 'an accent is previewed with the environment that is chosen')
    await option('Dark').hover()
    await eventually(async () => (await preview('--bg')) === '#1b1c1e', 'pointing at a mode should preview it')
    assert.notEqual(await root('--bg'), '#1b1c1e')
    await page.mouse.move(700, 20)
    await option('Sage + Copper').focus()
    await eventually(async () => (await previewLabel()) === 'Sage + Copper', 'the focus should preview a theme')
    await page.getByRole('button', { name: 'Back to project' }).focus()
    await eventually(async () => (await previewLabel()) === 'Neutral + Copper', 'leaving the focus should put the preview back')

    // A click applies and saves a theme, and sets the environment and the accent to match.
    await option('Lavender + Graphite').click()
    await eventually(async () => (await root('--primary')) === '#2A2D34', 'a click should apply the theme to the whole page')
    assert.equal(await pressed('Lavender', 'Environment'), true)
    assert.equal(await pressed('Graphite', 'Accent'), true)
    assert.equal(await pressed('Lavender + Graphite'), true)
    assert.equal(await pressed('Neutral + Copper'), false)
    assert.equal(await themeLabel(), 'Lavender + Graphite')
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('aekumi.environment'), localStorage.getItem('aekumi.accent')]), ['lavender', 'graphite'])

    // A pair that is not a preset is Custom, and one that is a preset is named.
    await option('Fog', 'Environment').click()
    assert.equal(await themeLabel(), 'Custom')
    assert.equal(await page.locator('.option-grid.presets .option[aria-pressed="true"]').count(), 0, 'no preset should be marked for a custom pair')
    await option('Lavender', 'Accent').click()
    assert.equal(await themeLabel(), 'Fog + Lavender')
    assert.equal(await pressed('Fog + Lavender'), true)
    await option('Ocean', 'Environment').click()
    await option('Copper', 'Accent').click()
    assert.equal(await themeLabel(), 'Ocean + Copper')
    assert.equal(await pressed('Ocean + Copper'), true)

    // The mode is saved too, and Dark has its own colours.
    await option('Dark').click()
    await eventually(async () => (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark')
    assert.notEqual(await root('--bg'), '#1b1c1e', 'an environment has its own dark colours')
    assert.equal(await page.evaluate(() => localStorage.getItem('aekumi.mode')), 'dark')

    // The project is as it was: the same view, the same box picked in the same place, nothing to undo that was not before, and no change to the file.
    await closeSettings()
    await settings.waitFor({ state: 'detached' })
    await page.locator('.react-flow__node.selected').waitFor()
    assert.equal(await page.title(), before.title, 'changing the appearance should not mark the project as changed')
    assert.equal(await page.locator('.react-flow__viewport').getAttribute('style'), before.viewport, 'the view should be as it was')
    assert.deepEqual(await page.locator('.react-flow__node').first().boundingBox(), before.box, 'the box should be where it was')
    assert.equal(await page.getByRole('button', { name: 'Undo' }).isDisabled(), before.undo, 'changing the appearance should not add a step to undo')

    // It does not run off the side in a small window, or at a larger display scale, and it scrolls when it is taller than the window.
    await gear.click()
    await settings.waitFor()
    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    for (const [width, height, zoom] of [[900, 600, 1], [800, 560, 1.5], [1360, 800, 1]]) {
      await app.evaluate(({ BrowserWindow }, [w, h, z]) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.setSize(w, h)
        win.webContents.setZoomFactor(z)
      }, [width, height, zoom])
      await page.waitForTimeout(400)
      const fit = await page.locator('.settings-main').evaluate((el) => ({ across: el.scrollWidth <= el.clientWidth + 1, tall: el.scrollHeight > el.clientHeight }))
      assert.equal(fit.across, true, `Settings should not scroll sideways at ${width} by ${height} at ${zoom}`)
      assert.equal(await option('Rose', 'Accent').isVisible(), true)
      if (fit.tall) {
        await option('Rose', 'Accent').scrollIntoViewIfNeeded()
        assert.ok(await option('Rose', 'Accent').isVisible())
      }
    }
    await closeSettings()
    await app.close()

    // It is kept when the app is started again.
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', appearanceFile, appearanceFlag] })
    page = await app.firstWindow()
    await page.bringToFront()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    assert.equal(await root('--primary'), '#d49365', 'the accent should be kept')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    assert.equal(await pressed('Ocean + Copper'), true)
    assert.equal(await pressed('Dark'), true)
    await closeSettings()

    // System follows the system as it changes. What an earlier version saved as light or dark is kept as the mode.
    await page.evaluate(() => localStorage.removeItem('aekumi.mode'))
    await page.evaluate(() => localStorage.removeItem('aekumi.theme'))
    await page.reload()
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 5000 })
    await page.evaluate(() => localStorage.setItem('aekumi.theme', 'dark'))
    await page.reload()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Appearance', exact: true }).click()
    assert.equal(await pressed('Dark'), true, 'a saved dark theme should become the Dark mode')
    await closeSettings()
    await page.evaluate(() => localStorage.setItem('aekumi.theme', 'light'))
    await page.reload()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  }
  await app.close()
  fs.rmSync(appearanceFile, { force: true })
  fs.rmSync(appearanceDir, { recursive: true, force: true })
})

section('migration', [], async () => {
  // Version 8 is the first supported version. A project made before it, or by a newer version, is refused with a message and left as it was,
  // and one at version 8 is upgraded, with a copy of it kept.
  const made = (version) => {
    const file = path.join(os.tmpdir(), `aekumi-version-${version}-${Date.now()}.aekumi`)
    const db = new Database(file)
    db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    db.prepare("INSERT INTO meta VALUES ('schema_version', ?)").run(String(version))
    db.close()
    return file
  }
  for (const [version, words] of [[7, /before the first release/], [99, /newer version/]]) {
    const file = made(version)
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', file, settingsFlag] })
    page = await app.firstWindow()
    const dialog = page.getByRole('alertdialog', { name: 'Cannot open project' })
    await dialog.waitFor()
    assert.match(await dialog.innerText(), words, `a version ${version} project should say why it is refused`)
    await dialog.getByRole('button', { name: 'OK' }).click()
    await page.getByRole('button', { name: 'New project' }).waitFor()
    await app.close()
    const kept = new Database(file, { readonly: true })
    assert.equal(kept.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, String(version), 'a refused project should be left as it was')
    kept.close()
    assert.equal(fs.existsSync(`${file}.v${version}.bak`), false, 'a refused project should get no backup')
    fs.rmSync(file)
  }

  // A project made by this version opens, with no upgrade and no backup.
  const current = path.join(os.tmpdir(), `aekumi-current-${Date.now()}.aekumi`)
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', current, settingsFlag] })
  page = await app.firstWindow()
  await page.locator('.sidebar').waitFor()
  await app.close()
  const db = new Database(current, { readonly: true })
  assert.equal(db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '9')
  db.close()
  assert.equal(fs.existsSync(`${current}.v9.bak`), false)
  assert.equal(fs.existsSync(`${current}.v8.bak`), false)

  // A project at version 8 has no group column. It is upgraded to 9, keeps what it had, and a copy of it is kept.
  const old = new Database(current)
  old.prepare("INSERT INTO diagram (id, type, name) VALUES ('dx', 'class', 'Old')").run()
  old.prepare("INSERT INTO element (id, type, name, properties) VALUES ('ex', 'class', 'Kept', '{\"attributes\":[],\"operations\":[]}')").run()
  old.prepare('INSERT INTO diagram_node (diagram_id, element_id, x, y) VALUES (?, ?, ?, ?)').run('dx', 'ex', 30, 40)
  old.exec('ALTER TABLE diagram_node DROP COLUMN group_id')
  old.prepare("UPDATE meta SET value = '8' WHERE key = 'schema_version'").run()
  old.close()
  app = await _electron.launch({ executablePath: String(electronPath), args: ['.', current, settingsFlag] })
  page = await app.firstWindow()
  await page.locator('.sidebar').waitFor()
  await app.close()
  const upgraded = new Database(current, { readonly: true })
  assert.equal(upgraded.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '9')
  assert.ok(upgraded.prepare('PRAGMA table_info(diagram_node)').all().some((c) => c.name === 'group_id'), 'the upgrade should add the group column')
  assert.deepEqual(upgraded.prepare("SELECT x, y, group_id FROM diagram_node WHERE element_id = 'ex'").get(), { x: 30, y: 40, group_id: null })
  upgraded.close()
  assert.equal(fs.existsSync(`${current}.v8.bak`), true, 'an upgrade should keep a copy of the old project')
  fs.rmSync(current)
  fs.rmSync(`${current}.v8.bak`, { force: true })
})

section('shell', ['quick'], async () => {
  // The stand-in that lets the screens run in a browser tab belongs to the development server only, so the build has none of it.
  assert.equal(fs.readdirSync(path.join(process.cwd(), 'dist', 'frontend', 'assets')).some((f) => /webShim/.test(f)), false, 'the build should not contain the browser preview stand-in')

  // With nothing chosen yet, the model shows the sidebar, the properties panel and a status bar, and the board shows neither sidebar nor panel. The two
  // views are switched in the middle of the title bar, the sidebar and the panel have a key each, and a name on the board opens its element.
  {
    const freshDir = path.join(os.tmpdir(), `aekumi-settings-${Date.now()}-shell`)
    const shellFile = path.join(os.tmpdir(), `aekumi-smoke-${Date.now()}-shell.aekumi`)
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', shellFile, `--user-data-dir=${freshDir}`] })
    page = await app.firstWindow()
    await addDiagramFromMenu('Class diagram')
    await addFromMenu('Add class')
    await page.getByLabel('Edit name').fill('Order')
    await page.keyboard.press('Enter')

    const properties = page.locator('section[data-panel="properties"]')
    const status = page.locator('footer.statusbar')
    await properties.waitFor()
    await page.locator('.sidebar').waitFor()
    await status.locator('strong').getByText(/\d$/).waitFor()
    await status.getByText('1 element · 0 relationships').waitFor()

    // The switch is in the middle of the title bar.
    const [bar, views] = await Promise.all([page.locator('.titlebar').boundingBox(), page.locator('.titlebar-views').boundingBox()])
    assert.ok(Math.abs(bar.x + bar.width / 2 - (views.x + views.width / 2)) < 2, 'the Model and Board switch should be in the middle of the title bar')
    const [windowWidth, gearBox, controls] = await Promise.all([page.evaluate(() => innerWidth), page.getByRole('button', { name: 'Settings', exact: true }).boundingBox(), page.evaluate(() => navigator.windowControlsOverlay.getTitlebarAreaRect().right)])
    assert.ok(Math.abs(bar.width - windowWidth) < 2, 'the title bar should run the whole width of the window')
    assert.ok(gearBox.x + gearBox.width <= controls + 1, 'the Settings button should stay clear of the system buttons')

    // The toolbar and the status bar run the whole width, and the panels and the diagram are between them.
    const [bar2, diagramBox, leftBox, rightBox, statusBox] = await Promise.all([page.locator('header.toolbar').boundingBox(), page.locator('section.diagram').boundingBox(), page.locator('[data-dock="left"]').boundingBox(), page.locator('[data-dock="right"]').boundingBox(), status.boundingBox()])
    assert.ok(Math.abs(bar2.width - windowWidth) < 2 && Math.abs(statusBox.width - windowWidth) < 2, 'the toolbar and the status bar should run the whole width')
    assert.ok(diagramBox.x >= leftBox.x + leftBox.width - 1 && diagramBox.x + diagramBox.width <= rightBox.x + 1, 'the diagram should be between the panels')
    assert.ok(Math.abs(leftBox.y - (bar2.y + bar2.height)) < 2 && Math.abs(rightBox.y + rightBox.height - statusBox.y) < 2, 'the panels should reach from the toolbar to the status bar')

    // Closing the right panels gives their room to the diagram.
    await page.keyboard.press('Control+j')
    await properties.waitFor({ state: 'detached' })
    await eventually(async () => (await page.locator('section.diagram').boundingBox()).width > diagramBox.width + 200, 'the diagram should take the room of the panels that are closed')
    await page.keyboard.press('Control+j')
    await properties.waitFor()
    await page.keyboard.press('Control+b')
    await page.locator('.sidebar').waitFor({ state: 'detached' })
    await page.keyboard.press('Control+b')
    await page.locator('.sidebar').waitFor()

    // The zoom buttons change the zoom, and the percentage goes back to actual size.
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await eventually(async () => (await status.getByRole('button', { name: 'Actual size' }).textContent()) !== '100%', 'zooming in should change the percentage')
    await status.getByRole('button', { name: 'Actual size' }).click()
    await eventually(async () => (await status.getByRole('button', { name: 'Actual size' }).textContent()) === '100%', 'the percentage should go back to 100%')

    // The Palette adds what the Add menu does, and a box can be dragged from it onto the canvas.
    await page.locator('.palette-grid').first().waitFor() // The Palette starts as a grid of drawings, and keeps the view that was chosen.
    await page.getByRole('button', { name: 'List view' }).click()
    await page.locator('.palette-list').first().waitFor()
    assert.equal(await page.locator('.palette-grid').count(), 0)
    assert.equal(await page.evaluate(() => localStorage.getItem('aekumi.paletteView')), 'list')
    await page.getByRole('button', { name: 'Grid view' }).click()
    await page.locator('.palette-grid').first().waitFor()
    await page.getByLabel('Search palette').fill('zzz')
    assert.equal(await page.locator('.palette-item').count(), 0, 'a search that matches nothing should list nothing')
    await page.getByLabel('Search palette').fill('')
    assert.deepEqual(await page.locator('.palette .section-label').allInnerTexts(), ['ELEMENTS', 'ANNOTATIONS'], 'the items should be under headings')
    assert.equal(await page.locator('[data-panel="palette"] .dock-head').getByRole('button', { name: /view$/ }).count(), 2, 'the buttons for the view should be in the heading of the panel')
    await page.locator('.palette-item', { hasText: /^Class$/ }).click()
    await eventually(async () => (await page.locator('.class-node').count()) === 2, 'a click on the Palette should add a class')
    await page.keyboard.press('Escape')
    await page.locator('.palette-item', { hasText: /^Class$/ }).dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: 400, y: 300 } })
    await eventually(async () => (await page.locator('.class-node').count()) === 3, 'a class dragged from the Palette should be added')
    await page.keyboard.press('Escape')

    // On a sequence diagram, a lifeline dropped from the Palette goes where it was dropped, a bar goes on the lifeline nearest to the drop, and a fragment
    // goes across the lifelines. The percentage follows the diagram on screen.
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await eventually(async () => (await status.getByRole('button', { name: 'Actual size' }).textContent()) !== '100%', 'the class diagram should be zoomed')
    await addDiagramFromMenu('Sequence diagram')
    await page.locator('section.diagram').waitFor()
    await eventually(async () => (await status.getByRole('button', { name: 'Actual size' }).textContent()) === '100%', 'the percentage should be that of the diagram on screen')
    const pane = page.locator('.react-flow__pane')
    await page.locator('.palette-item', { hasText: /^Class$/ }).dragTo(pane, { targetPosition: { x: 300, y: 200 } })
    await eventually(async () => (await page.locator('.seq-head').count()) === 1, 'a class dragged from the Palette should become a lifeline')
    await page.keyboard.press('Escape')
    const headX = () => page.locator('.seq-head rect').evaluateAll((els) => els.map((e) => Number(e.getAttribute('x'))))
    assert.ok((await headX())[0] > 40, 'the lifeline should be where it was dropped, not at the start')
    await page.locator('.palette-item', { hasText: /^Actor$/ }).dragTo(pane, { targetPosition: { x: 300, y: 200 } })
    await eventually(async () => (await page.locator('.seq-head').count()) === 2, 'an actor dropped near a lifeline should still be added')
    await page.keyboard.press('Escape')
    const xs = await headX()
    assert.ok(Math.abs(xs[0] - xs[1]) >= 100, 'a lifeline dropped on another one should go beside it')
    await page.locator('.palette-item', { hasText: /^Activation bar$/ }).dragTo(pane, { targetPosition: { x: 300, y: 300 } })
    await eventually(async () => (await page.locator('.seq-bar').count()) === 1, 'a bar dragged from the Palette should be added to a lifeline')
    await page.locator('.palette-item', { hasText: /^Alt$/ }).dragTo(pane, { targetPosition: { x: 300, y: 350 } })
    await eventually(async () => (await page.locator('.seq-fragment').count()) === 1, 'a fragment dragged from the Palette should be added')
    await page.keyboard.press('Escape')
    await page.locator('.sidebar').getByRole('button', { name: 'Class diagram 1', exact: true }).click()
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await eventually(async () => {
      const scale = await page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)
      return (await status.getByRole('button', { name: 'Actual size' }).textContent()) === `${Math.round(scale * 100)}%`
    }, 'the percentage should be the zoom of the diagram on screen after switching back')

    // The board has no sidebar until it is asked for, and a name on a card opens its element in the model.
    await page.getByRole('button', { name: 'Board', exact: true }).click()
    await page.getByRole('button', { name: 'Add task to Backlog' }).click()
    await page.getByLabel('Link element').selectOption({ label: 'Order' })
    assert.equal(await page.locator('.sidebar').count(), 0, 'the board should start without the sidebar')
    await page.getByRole('button', { name: 'Sidebar', exact: true }).click()
    await page.locator('.sidebar').waitFor()
    await page.getByRole('button', { name: 'Sidebar', exact: true }).click()
    await page.locator('.sidebar').waitFor({ state: 'detached' })
    await page.getByRole('region', { name: 'Backlog' }).getByRole('button', { name: 'Show Order' }).click()
    await page.locator('section.diagram[data-picked="1"]').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Model', exact: true }).getAttribute('aria-pressed'), 'true', 'a name on the board should open the model')
    await app.close()
    fs.rmSync(freshDir, { recursive: true, force: true })
    fs.rmSync(shellFile, { force: true })
  }
  fs.rmSync(settingsDir, { recursive: true, force: true }) // Windows opened after the first removal made it again.
})


section('dock', ['quick'], async () => {
  // The panels of the model can be moved between the two sides, reordered, collapsed and resized, and the arrangement is remembered. Moving a panel keeps what is in
  // it, the template takes the place of the right panels without changing the arrangement, and a small window never changes what is saved.
  const freshDir = path.join(os.tmpdir(), `aekumi-settings-${Date.now()}-dock`)
  const dockFile = path.join(os.tmpdir(), `aekumi-smoke-${Date.now()}-dock.aekumi`)
  const open = async () => {
    app = await _electron.launch({ executablePath: String(electronPath), args: ['.', dockFile, `--user-data-dir=${freshDir}`] })
    page = await app.firstWindow()
    await page.locator('section[data-panel="diagrams"]').waitFor()
  }
  const order = (side) => page.locator(`[data-dock="${side}"] [data-panel]`).evaluateAll((els) => els.map((el) => el.dataset.panel))
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('aekumi.layout')))
  const panel = (id) => page.locator(`section[data-panel="${id}"]`)
  const choose = async (id, item) => {
    await panel(id).getByRole('button', { name: /options$/ }).click()
    await page.getByRole('menuitem', { name: item, exact: true }).click()
  }
  const dragMouse = async (from, to, keep = false) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 })
    if (!keep) await page.mouse.up()
  }
  const headOf = async (id) => { const b = await panel(id).locator('.dock-head h2').boundingBox(); return { x: b.x + 4, y: b.y + b.height / 2 } }

  await open()
  await addDiagramFromMenu('Class diagram')
  await addFromMenu('Add class')
  await page.getByLabel('Edit name').fill('Order')
  await page.keyboard.press('Enter')

  // At first the diagrams are at the left, and the palette is above the properties at the right, in a third and two thirds.
  assert.deepEqual([await order('left'), await order('right')], [['diagrams'], ['palette', 'properties']])
  const [palette, properties] = await Promise.all([panel('palette').boundingBox(), panel('properties').boundingBox()])
  assert.ok(Math.abs(palette.height / (palette.height + properties.height) - 0.35) < 0.06, 'the palette should be about a third of the right panels')

  // A panel collapses to its heading, and opens again.
  await page.getByRole('button', { name: 'Collapse Palette' }).click()
  assert.equal(await panel('palette').locator('.dock-body').isHidden(), true)
  assert.equal(await page.getByRole('button', { name: 'Expand Palette' }).getAttribute('aria-expanded'), 'false')
  await page.getByRole('button', { name: 'Expand Palette' }).click()
  await panel('palette').locator('.dock-body').waitFor()

  // Moving a panel keeps what is in it, and the order on the page is the order on the screen.
  await page.getByLabel('Search palette').fill('cla')
  await choose('palette', 'Move to left')
  assert.deepEqual([await order('left'), await order('right')], [['diagrams', 'palette'], ['properties']])
  assert.equal(await page.getByLabel('Search palette').inputValue(), 'cla', 'a panel that is moved should keep its search')
  await choose('palette', 'Move up')
  assert.deepEqual(await order('left'), ['palette', 'diagrams'])
  const ids = await page.locator('[data-panel]').evaluateAll((els) => els.map((el) => ({ id: el.dataset.panel, x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y) })))
  assert.deepEqual(ids.map((p) => p.id), [...ids].sort((a, b) => a.x - b.x || a.y - b.y).map((p) => p.id), 'the order of the panels in the page should be the order on the screen')
  await page.getByLabel('Search palette').fill('')

  // A panel is moved by dragging its heading to where it should go. A line shows the place, and Escape leaves it where it was.
  await dragMouse(await headOf('properties'), { x: 100, y: (await panel('palette').boundingBox()).y + 20 }, true)
  await page.locator('.dock-line').waitFor()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual([await order('left'), await order('right')], [['palette', 'diagrams'], ['properties']], 'Escape should leave the panel where it was')
  assert.equal(await page.locator('.dock-line, .dock-ghost').count(), 0)
  await dragMouse(await headOf('properties'), { x: 100, y: (await panel('palette').boundingBox()).y + 20 })
  assert.deepEqual([await order('left'), await order('right')], [['properties', 'palette', 'diagrams'], []], 'a heading dragged to the top of the left panels should go there')
  assert.equal(await page.getByRole('button', { name: 'Right panels' }).isDisabled(), true, 'a side with no panels cannot be shown')
  assert.equal(await page.locator('[data-dock="right"]').count(), 0, 'a side with no panels is not drawn')

  // While one is dragged, a side with none is a place to drop it, and it is shown again with the panel.
  const windowWidth = await page.evaluate(() => innerWidth)
  await dragMouse(await headOf('palette'), { x: windowWidth - 60, y: 300 }, true)
  await page.locator('.dock-zone[data-active]').waitFor()
  await page.mouse.up()
  assert.deepEqual([await order('left'), await order('right')], [['properties', 'diagrams'], ['palette']])
  assert.equal(await page.getByRole('button', { name: 'Right panels' }).isEnabled(), true)

  // The arrangement is remembered, and the diagram is not moved by closing a side.
  const saved1 = await saved()
  assert.deepEqual([saved1.sides.left.panels, saved1.sides.right.panels], [['properties', 'diagrams'], ['palette']])
  const nodeBox = async () => { const b = await page.locator('.react-flow__node').first().boundingBox(); return [Math.round(b.x), Math.round(b.y)] }
  const placeBefore = await nodeBox()
  await page.keyboard.press('Control+j')
  await panel('palette').waitFor({ state: 'detached' })
  await page.keyboard.press('Control+b')
  await panel('diagrams').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  assert.deepEqual(await nodeBox(), placeBefore, 'closing the panels should not move what is drawn on the screen')
  await page.keyboard.press('Control+j')
  await page.keyboard.press('Control+b')
  await panel('diagrams').waitFor()
  await page.waitForTimeout(300)
  assert.deepEqual(await nodeBox(), placeBefore, 'opening the panels should not move what is drawn on the screen')

  // The template takes the place of the right panels, which come back as they were. The arrangement that is saved does not change while it is open.
  await page.getByRole('button', { name: 'Template', exact: true }).click()
  await page.locator('[data-dock="template"]').waitFor()
  await panel('palette').waitFor({ state: 'detached' })
  assert.deepEqual(await saved(), saved1)
  await page.getByRole('button', { name: 'Close template' }).click()
  await panel('palette').waitFor()
  assert.deepEqual(await order('right'), ['palette'])

  // A window that is too small leaves out a side for the time it is small, and does not change what is saved.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(700, 600))
  await eventually(async () => (await page.locator('section.diagram').boundingBox()).width >= 400, 'the diagram should keep room in a small window')
  assert.deepEqual(await saved(), saved1)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800))
  await eventually(async () => (await order('right')).length === 1 && (await order('left')).length === 2, 'the panels should come back when there is room')

  // It is the same after the app is opened again, and Settings puts the panels back.
  await app.close()
  await open()
  assert.deepEqual([await order('left'), await order('right')], [['properties', 'diagrams'], ['palette']])
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Reset workspace layout' }).click()
  await page.getByRole('button', { name: 'Back to project' }).click()
  assert.deepEqual([await order('left'), await order('right')], [['diagrams'], ['palette', 'properties']])
  await app.close()
  fs.rmSync(freshDir, { recursive: true, force: true })
  fs.rmSync(dockFile, { force: true })
})


await runSections({ before, after, describe: describeWindow })
