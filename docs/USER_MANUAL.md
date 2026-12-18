# Aekumi User Manual

Aekumi helps you design software systems and plan the work to build them. Draw diagrams, manage tasks on a board and link tasks to the parts of your system. Each project is one `.aekumi` file on your computer.

## Contents

- [Projects](#projects)
- [The window](#the-window)
- [Working with diagrams](#working-with-diagrams)
- [Class diagrams](#class-diagrams)
- [Architecture and use case diagrams](#architecture-and-use-case-diagrams)
- [Sequence diagrams](#sequence-diagrams)
- [Wireframes](#wireframes)
- [Generating diagrams](#generating-diagrams)
- [Board](#board)
- [Templates](#templates)
- [Exporting](#exporting)
- [View and settings](#view-and-settings)
- [Keyboard shortcuts](#keyboard-shortcuts)

## Projects

**New project** starts an untitled project that is not yet on disk. **Open project** opens a `.aekumi` file, and you can drag one onto the start screen. **Recent** lists your latest projects. Right-click one to **Show in folder** or **Remove from list**, which never deletes the file.

Press **Ctrl+S** to save a new project and choose where it lives. After that, every change is saved automatically. **Save as** (**Ctrl+Shift+S**) saves a copy and carries on in it. Closing an unsaved project asks you to **Save**, **Don't Save** or **Cancel**.

If Aekumi closes unexpectedly before a new project was saved, **Unsaved** appears on the start screen. Choose **Restore** to reopen it or **Discard** to delete it.

If a change cannot be saved, a red strip says **Changes are not saved** and gives the reason. Your work stays on screen and Aekumi keeps retrying. Choose **Retry**, or **Save as** to save elsewhere. Leaving without saving loses those changes, and Aekumi warns you first.

Do not open one project on two computers at once, even in a synced folder. Aekumi warns you, and changes from both could clash. Projects from older versions are updated when opened, with a backup beside them such as `Shop.aekumi.v1.bak`.

## The window

The title bar has the **File**, **Edit** and **View** menus (under the logo), the **Model | Board** switch and **Settings**. The toolbar above a diagram has **Add** (**+**), Undo and Redo, **Align**, **Distribute**, **Size**, **Arrange** and **Template**.

The model has three panels. **Diagrams** lists each diagram and its elements, with **Search** and an **Unplaced** group for elements on no diagram. **Palette** shows what **Add** offers, and you can click an item or drag it onto the diagram. **Properties** shows whatever is selected. **Ctrl+B** and **Ctrl+J** show or hide the left and right panels.

Drag a panel's heading to move it to either side or reorder it, and drag dividers and edges to resize. **Settings** > **General** > **Reset workspace layout** restores the original layout.

## Working with diagrams

Click **+** beside **Diagrams** to add a **Class diagram**, **Architecture diagram**, **Use case diagram**, **Sequence diagram** or **Wireframe**. Double-click a diagram's name to rename it, or right-click it to rename or delete it. Deleting a diagram asks first. The model elements on it stay in the project, but its notes and, on a wireframe, its parts are deleted. **Undo** restores everything.

**Add** lists new items and elements already used on other diagrams. Adding an existing element shows the same element, so a change to it shows everywhere. You can also right-click empty space to add an item there.

### Selecting and moving

Click to select, **Shift**+click to add or remove, **Ctrl+A** to select all, or drag across empty space to draw a selection box. Drag to move. Arrow keys move by 10 units, and **Shift** with an arrow by 40. Hold **Shift** while dragging to keep to one direction. **Escape** clears the selection, or cancels a drag. Drag a handle to resize. Thin guide lines show when a box lines up with others.

### Copy and paste

- **Ctrl+C** then **Ctrl+V** pastes independent copies named "... copy", with the connections between them. You can paste on another diagram.
- **Ctrl+D** duplicates beside the originals, and **Ctrl+X** with **Ctrl+V** moves elements.
- **Paste as reference** (**Ctrl+Shift+V**) shows the same elements instead of copying, so a change shows on both diagrams. To make a second view of a diagram, add a diagram, then copy everything on the first and paste it as a reference on the new one.

### Groups, align and arrange

On class, architecture and use case diagrams, **Group** (**Ctrl+G**) makes selected boxes move, align and arrange together, and **Ungroup** (**Ctrl+Shift+G**) separates them.

**Align** (two or more boxes) offers **Left**, **Centre**, **Right**, **Top**, **Middle** and **Bottom**. **Distribute** (three or more) spaces boxes evenly. **Size** offers **Match width**, **Match height**, **Match width and height** and **Reset size**.

**Arrange Diagram** places boxes by their connections without overlap. With two or more boxes picked it becomes **Arrange Selection**. On class and architecture diagrams the arrow beside it chooses **Top to bottom** or **Left to right**, or **Tidy lines only**, which improves where lines meet boxes without moving any. Arranging never runs by itself. Each of these is one undo step. Wireframes have their own rules, below.

### Notes and text boxes

Choose **Add note** or **Add text**. A note has a border and a text box does not, and **Turn into** switches between them. Double-click or press **F2** to edit. **Ctrl+Enter** saves. Notes belong only to their diagram, so they have no connections, usages or tasks and are not in the exported model. Sequence diagrams have none.

### Properties

**Properties** shows the selected item's fields. Click a section heading to open or close it. Elements have **Name**, **Stereotype** (classes), **Technology** (architecture boxes), **Description** and **Usages**. Connections have **Kind**, **Reverse direction**, **Label**, roles and multiplicities, and **Line** settings.

### Usages and deleting

**Show usages** in an element's menu lists the diagrams and tasks that use it, and opens the one you choose. **Remove from diagram** (**Delete**) takes an element off the open diagram only. **Delete from model** removes it everywhere, with its connections and task links, and shows where it is used first. Select a connection and press **Delete** to remove it from every diagram. **Undo** restores any of these.

A connection is shared by the whole project, but each diagram draws it its own way. Moving bends or making a line dashed affects only the open diagram. Changing its kind, or reconnecting an end to another box, affects every diagram that shows it.

## Class diagrams

**Add** > **Add class** makes a class with its name ready to edit. **Add boundary class**, **Add control class** and **Add entity class** show a stereotype such as «boundary». Rename by double-clicking the name or pressing **F2**.

Double-click an attribute or operation line to edit it. Write attributes as `name: type`, such as `total: number`, and operations as `name(parameters): type`, such as `add(item, count): void`. Start a line with **+**, **-**, **#** or **~** for public, private, protected or package visibility. **Enter** saves the line and starts another, **Tab** moves to the next field, and **Escape** cancels. Clear a line to delete it. Right-click a class for **Turn into**, and to remove or add its lists of attributes and operations.

### Connecting classes

Point at a class to show arrows on its sides and crosses along its edges. Drag from an arrow or cross to another class. Hold **Ctrl** to place an end anywhere along an edge. A class can also connect to itself with a loop.

Lines choose their own route and keep clear of boxes. To take control, select a line. Drag a small circle on a long segment to add a bend, and drag a bend to move it or into line to remove it. Drag the circle at an end onto another class to reconnect it. The floating toolbar sets **Dashed**, **Width**, the shape at each end, and **Straight** or **Elbow**. The kinds are **Association**, **Aggregation**, **Composition**, **Generalisation**, **Realisation** and **Dependency**. Choosing a shape such as **Diamond (Aggregation)** changes the kind.

Double-click a line to edit its name, and drag the name along the line to move it. Right-click a line for **Edit name**, **Reverse direction**, **Reset route**, **Reset name place** and **Delete**. **Reset route** removes ends and bends you placed.

Invalid connections show red, with a reason, and change nothing when you release.

## Architecture and use case diagrams

**Architecture diagrams.** **Add** offers **System**, **Container**, **Component**, **External system**, **Datastore** and **Screen**. Double-click a selected element's technology line to enter it, such as React or PostgreSQL. Every connection means "uses". A datastore or external system cannot use another element, and nothing can use a screen.

**Use case diagrams.** **Add** offers **Actor**, **Use case** and **System boundary**. A system boundary is a frame for use cases and cannot have connections. Connect an actor to a use case with a plain **Association**. A line between two use cases starts as an **Include**. Choose **Open arrow (Extend)** from the end shape menu to make it an **Extend**, or **Triangle (Generalisation)** for a special case. Actors can be resized in proportion.

Both connect the same way as classes.

## Sequence diagrams

**Add** offers classes, actors and existing ones. Each becomes a lifeline with a dashed line below. Drag its box to move it, and drag its sides and bottom to resize.

Point at a lifeline and drag an arrow to another lifeline to create a message, then type its name. Drop on the same lifeline for a self-call. Drag a message up or down to move it, and drag either side of its text to set a width. A **call** is solid with a filled arrowhead, an **asynchronous** message has an open arrowhead and a **return** is dashed. Right-click a message to change its kind or add a return.

A call to a class calls one of its operations, and Aekumi creates the operation if needed. Write a call like an operation, such as `gradeItem(barcode, grade): double`, and existing operations are suggested as you type. Editing a call can change the operation on the class and every call to it, and a short message says so. If several operations share a call's name, choose one under **Operation** in **Properties**.

Add an activation bar from **Add**, by double-clicking a lifeline, or from its menu. **Fragments** (**Alt**, **Loop** and **Opt**) are boxes over lifelines and messages. **Add** > **Fragment** wraps the selected messages, and you type its condition. Moving a fragment does not move what is inside it, and deleting one keeps its contents.

On a sequence diagram, dragging across empty space picks the messages and bars it touches, and selected messages move together.

## Wireframes

A wireframe shows what an app's screens contain and what their parts do, not how they finally look.

**Add** groups parts under **Layout**, **Inputs**, **Data display**, **Navigation** and **Feedback**, and **Add** > **Pattern** adds a ready-made group: **Login form**, **Contact form**, **Page header** or **Table with actions**. Drop a part on a screen, card, container, modal or navbar to place it inside, and drag it out to remove it. Parents move and delete with their contents.

### Screens and devices

A screen's **Device** is **Desktop** (1280 × 800), **Tablet** (770 × 1020), **Mobile** (390 × 840) or **Custom**. Choosing a preset sets its size. **Device** always shows the one that matches the screen's current size, and **Custom** when none does. **Screens never grow on their own.** To change one, drag its edge or type a size.

### Part properties

**Type** changes the kind of part. **Size** is on every part: type **W** and **H** (width 20 to 10000, height 10 to 10000). Typed sizes are exact and are not rounded to the grid. A size that the parent's layout sets shows a lock and cannot be typed: the width of parts in a column that stretches, the height of parts in a row that stretches, and the width of a part set to fill.

**Layout** is **Free**, **Row** or **Column**, with **Gap**, **Padding** and alignment (start, centre, end or **Stretch**). Screens and parts that hold others can have one, but a navbar cannot. Parts that hold others, other than screens, also have **Fixed size**.

**Model element** links a part to a class or other element without copying it. **Note** describes what a part is for. **Locked** stops dragging and **Hidden** draws a part faintly.

**Events** lists what happens on a part. Each has an **Event** (click, change, submit or load), an **Action** and a **Target**. **Navigate** goes to a screen, **Open** and **Close** show and hide a modal, and **Show** and **Hide** work on any part. **Submit** and **Note** have no target. **Go to** jumps to the target.

### Growing and arranging

A part that holds others grows right and down when a child is added, moved in or made larger. It never shrinks by itself. Screens and parts with **Fixed size** do not grow, and their contents can then extend outside them. Right-click a part that holds others and choose **Arrange parts** to lay out its children as its layout says.

**Align**, **Distribute** and **Size** work on parts. A part always stays in the container it is in, and a container moves with its contents. Moving a part outside its parent makes the parent grow. **Match** actions make parents grow to fit, and **Reset size** gives a part its starting size. **Arrange Diagram** and **Arrange Selection** are not shown on wireframes.

### Present

Click **Present**, the monitor at the bottom right, to show one screen full screen. Click a part with a click event to follow it, including to screens on other wireframes. Press **Escape** to return.

## Generating diagrams

**Sequence diagram from a use case.** Right-click a use case and choose **Create sequence diagram**. It opens a diagram with the first actor, a page and a controller, their calls and returns, and a controller for each included use case. Classes it needs that do not exist are created. **Undo** removes it all.

**Class diagram from a use case diagram.** Right-click the diagram in the sidebar and choose **Create class diagram**. Each use case suggests a controller, such as **PlaceOrderController**, and a use case with an actor suggests a page, such as **PlaceOrderPage**. Add entity classes yourself. Suggestions are faint and dashed until you click the tick to accept one, **×** to dismiss it, or **Accept all**.

## Board

Switch to **Board** to plan work. Tasks move through **Backlog**, **Ready**, **In Progress**, **Review** and **Done**. Click **+** at the top of a column to add a task, and edit its title, status and description in the task panel. Drag a card to another column, or within one to reorder it. **Delete task** removes one.

**Link element** links a task to a class or building block. It then appears on the card, and clicking it opens the element on its diagram. **Show usages** on an element lists its tasks.

## Templates

A template is a project, diagram or element written as text, to copy out, change by hand or with an AI, and bring back. Choose **Template** in the toolbar, then **Element**, **Diagram** or **Project** for what to include.

- **Copy** copies the template. **Copy AI guide** copies a short guide to give an AI, with the fields, rules and an example. It is the place to look for the format.
- Type or paste changed text over the template, then choose **Review**. Nothing changes yet. **Discard** restores it from the project.
- **Changes** lists edits to what exists, each with a tick. **Add** lists new items. A template with errors is never applied, and each problem is listed.
- **Apply** makes the accepted changes, and one **Undo** reverses them.

Existing items carry an `id`, and an `id` that is not in the project is an error, so a template from another project cannot be applied by accident. Nothing is deleted because it is missing. A template cannot change an element's kind or a connection's kind or ends. It leaves out fragments, tasks and box positions, except for wireframe parts, which keep theirs. **File** > **Export as template** saves the whole project as a template file.

## Exporting

**File** > **Export diagram as** saves the open diagram as **PNG**, **JPEG** or **SVG**, on a white page in the light theme. PNG is best for diagrams. A large diagram is saved smaller, and Aekumi says by how much first. One that is too large cannot be exported, so split it into smaller diagrams.

## View and settings

**Grid** and **Snap to grid** are in the **View** menu. Grid lines are every 40 units, and items move in steps of 10. **Zoom in** (**Ctrl+=**), **Zoom out** (**Ctrl+-**), **Actual size** (**Ctrl+0**), **Fit to window** (**Ctrl+1**) and **Zoom to selection** (**Ctrl+2**) work on every diagram. To pan, hold **Ctrl** and drag, hold **Space** and drag, or click **Pan** at the bottom right. Each diagram remembers its position and zoom.

Open **Settings** with the gear, **View** > **Settings** or **Ctrl+,**. **General** has the version, **Check for updates**, licences and **Reset workspace layout**. Updates download in the background, and **Restart** installs one. **Appearance** has **Mode** (**System**, **Light** or **Dark**), **Theme**, **Environment** and **Accent**. Point at an option to preview it and click to apply it. Appearance is not stored in projects.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| New, open, save, save as, close project | **Ctrl+N**, **Ctrl+O**, **Ctrl+S**, **Ctrl+Shift+S**, **Ctrl+W** |
| Settings, full screen | **Ctrl+,**, **F11** |
| Undo, redo | **Ctrl+Z**, **Ctrl+Y** or **Ctrl+Shift+Z** |
| Copy, paste, paste as reference | **Ctrl+C**, **Ctrl+V**, **Ctrl+Shift+V** (not on sequence diagrams) |
| Cut, duplicate | **Ctrl+X**, **Ctrl+D** (activation bars only on sequence diagrams) |
| Select all | **Ctrl+A** |
| Group, ungroup | **Ctrl+G**, **Ctrl+Shift+G** (class, architecture and use case diagrams) |
| Remove from diagram | **Delete** or **Backspace** |
| Rename or edit | **F2** (**Enter** also edits a note or wireframe part) |
| Cancel or clear selection | **Escape** |
| Move by 10, by 40 | **Arrow keys**, **Shift+Arrow keys** |
| Keep to one direction | Hold **Shift** while dragging |
| Place a line end freely | Hold **Ctrl** while dragging it |
| Pan | **Ctrl+drag** or **Space+drag** |
| Show or hide left, right panels | **Ctrl+B**, **Ctrl+J** |
| Zoom in, out, actual size, fit, selection | **Ctrl+=**, **Ctrl+-**, **Ctrl+0**, **Ctrl+1**, **Ctrl+2** |
| Next or previous field in a class | **Tab**, **Shift+Tab** |
| Save a note | **Ctrl+Enter** |
