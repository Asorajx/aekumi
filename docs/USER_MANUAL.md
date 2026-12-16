# Aekumi User Manual

Aekumi helps you design a software system and plan the work to build it, in one place. You draw diagrams of the system, keep tasks on a board, and link each task to the parts of the system it is about.

Everything stays on your computer. A project is a single `.aekumi` file.


## Getting started

When Aekumi opens you see two choices:

- **New project** starts an untitled project straight away. Nothing is saved to disk yet.
- **Open project** opens an existing `.aekumi` file. You can also drag a `.aekumi` file from File Explorer and drop it anywhere on this screen to open it.
- **Unsaved** appears when the app closed unexpectedly while a new project was not yet saved. Choose **Restore** to open it again, with its changes still unsaved, or **Discard** to delete it. A new project with nothing added to it is not offered.
- **Recent** lists the projects you opened or saved lately, newest first, with how long ago each was last changed. Click one to open it, or right-click it to **Open**, **Show in folder** or **Remove from list**. Removing it only takes it off the list; the file stays where it is. A project whose file was moved or deleted drops off the list.

For a new project, choose **File** > **Save** (Ctrl+S) when you want to keep it, and choose where to put the file. If you close it without saving, Aekumi asks whether to save.

A project you opened from a file saves every change by itself. To keep a copy under a new name or in another folder, choose **File** > **Save as** (Ctrl+Shift+S). Aekumi carries on in the new file, and the old one stays as it was.


## The screen

- **Title bar (top):** click the Aekumi logo to open File, Edit and View. Next to it is the file name. The **Model | Board** switch is in the middle, and **Settings** is at the right.
- **Toolbar (above the diagram):** one strip above the diagram, between the panels at the left and at the right. It has **Add** (the **+**), Undo and Redo, then **Align**, **Distribute**, **Size** and **Arrange**, which are pictures with their names in a tooltip. At its right end are the buttons for the **Template** (see Templates below) and for showing and hiding the panels at the left (**Ctrl+B**) and at the right (**Ctrl+J**). A button for a side that has no panels is greyed out.
- **Status bar (bottom, in the model):** the name of the open diagram and what is on it, such as `Library Structure · 3 elements · 2 relationships`, or lifelines and messages on a sequence diagram. At the right are **Zoom out**, the zoom as a percentage, **Zoom in** and **Fit to window**. Click the percentage to go back to actual size. The board has no status bar.
- **Panels (left and right, in the model):** the model has three panels, **Diagrams**, **Palette** and **Properties**. At first **Diagrams** is at the left, and **Palette** is above **Properties** at the right. See **Arranging the panels** below. **Diagrams** has a **Search** box for diagrams and elements, which finds by name and by type, in any order of the words, such as `container library`, then a tree of your diagrams, each holding the elements drawn on it. Elements that are on no diagram are listed at the end under **Unplaced**. Use the arrow beside a diagram to show or hide its elements, which hang off a line down from the diagram. The line is traced in the accent colour to the element that is picked. Click an element to select it on the diagram. The view only moves when the element is not wholly on screen, and then it keeps your zoom. On a sequence diagram the lifeline is shown picked. Right-click an element to delete it from the model. The **+** in the heading adds a diagram.
- **Main area (middle):** the open diagram, or the board. The panels never cover the diagram, so it has the room that is left between them.
- **Task panel (right, on the Board only):** appears when you select a task.
- **Board:** the sidebar is hidden on the board until you ask for it with the button at the top left of the board, or **Ctrl+B**. It is the list of diagrams, as in the model, and it remembers whether it is shown and its width, apart from the model.


## Arranging the panels

- Each panel has a heading with a grip, an arrow to collapse it to its heading and open it again, and a **⋯** menu. Drag the heading to move the panel to the left or the right side, or up or down in a side. A line shows where it will go, and **Escape** leaves it where it was. The **⋯** menu does the same with **Move to left**, **Move to right**, **Move up**, **Move down** and **Collapse**, for use without a mouse.
- Any side can have all three panels. A side with none is not shown, and its toolbar button is greyed out. While you drag a panel, a place to drop it appears at the side that is not shown. Moving a panel to a side that was hidden shows that side.
- Drag the line between two panels to change how tall each is, and double-click it to reset. Drag the edge of a side to make it wider or narrower, and double-click to reset. Each panel scrolls by itself.
- What is in a panel stays as it was when the panel is moved, such as a search, the tree that is open, or a change that is not finished.
- In a small window the diagram keeps its room: a side is made narrower, and only when that is not enough is it left out for as long as the window is small. What you chose is not changed, and the side comes back when there is room.
- Aekumi remembers the arrangement. **Settings > General > Reset workspace layout** puts the panels back where they started, and changes nothing else.
- The board does not have these panels. It keeps its own sidebar and task panel.

## Palette

The **Palette** panel lists what can be added to the open diagram, the same as under **Add**, so it differs for each kind of diagram. On a sequence diagram it has **Class**, **Actor**, **Activation bar** and the fragments **Alt**, **Loop** and **Opt**, and the elements that are not on the diagram yet.

- **Click** an item to add it, as **Add** does.
- **Drag** an item onto the diagram to add it where you drop it. On a sequence diagram a class or actor becomes a lifeline where it is dropped, and if that is on top of another lifeline it goes after the last one. An **Activation bar** goes on the lifeline nearest to where it is dropped, and a **Fragment** goes across the lifelines at the height where it is dropped. An activation bar needs a lifeline, so it is not listed until there is one.
- Items are under the headings **Elements**, **Fragments**, **Annotations** and **Existing elements**, which are the ones that are not on the diagram yet.
- The **grid** and **list** buttons are in the heading of the panel. The grid shows a small drawing of each item with its name under it, and the list shows the drawings small, with the names beside them. A long name goes on to the next line. Aekumi remembers your choice, and the grid is used until you change it.
- Type in **Search** to narrow the list.

## Diagrams

Use the **+** next to **Diagrams** to add a **Class diagram**, an **Architecture diagram** or a **Use case diagram**, a **Sequence diagram** or a **Wireframe**. Each kind is numbered on its own, such as **Class diagram 2** or **Wireframe 1**. Double-click a diagram's name in the sidebar to rename it. Press Enter or click away to save, or Escape to keep the old name. Right-click a diagram's name in the sidebar to rename it or delete it. An element is renamed the same way: double-click its name in the sidebar, or right-click it and choose **Rename**. A blank name is not saved. Deleting a diagram only removes the picture. The things in it stay in the model. You can delete the last diagram too, and then add a new one from the empty screen.

### Class diagram

- **Add** (above the diagram) opens a list. **Add class** puts a new class on the diagram with its name selected, so you can type the name straight away. You can also right-click empty space on the page to open the same list and add one there.
- To rename a class later, double-click its name, click the name of a class that is already selected, or press **F2**.
- A class has a name, a list of attributes and a list of operations. Double-click the one you want to change, even if it is empty, or click it while the class is selected, then type. Each line is one attribute or operation.
  - Type an attribute as `name: type`, for example `total: number`, and an operation as `name(parameters): type`, for example `add(item, count): void`.
  - Start a line with **+**, **-**, **#** or **~** to mark it public, private, protected or package, for example `- total: number`.
  - **Enter** saves the line and starts the next one. **Enter** on a blank line finishes. **Tab** saves it and moves down through the name, the attributes and the operations, and **Shift+Tab** goes back up. After the last field, **Tab** goes on to the name of the next class: one that this class points to, otherwise the nearest. **Shift+Tab** goes back the way it came. Tab stays on the diagram, so it never moves to the buttons around it until you click one. Typed lines are fields that fill the whole line, so you can click anywhere along a line to edit it.
  - Clear a line and save it, or press **Backspace** in a blank line, to delete it. **Escape** cancels an edit.
- **Add** also offers **Add boundary class**, **Add control class** and **Add entity class**. These show the stereotype, such as «boundary», above the name.
- Right-click a class for more:
  - **Turn into** changes it to a boundary, control or entity class, or to **None** for a plain class.
  - **Remove attributes** and **Remove operations** take that list off the class, with its lines, for a class that does not need one. Use **Undo** to bring it back. The menu then offers **Add attributes** or **Add operations** to show the list again.
- To connect two classes, point at one to show an arrow on each side and small crosses along its edges. Drag from an arrow or a cross to the other class, and drop it on one of its crosses to end there, or anywhere else on the class to end on the side that faces where the line starts. The line starts out on the crosses you used. When you move a class, its lines keep the crosses they had. A line only lets go of them, and chooses crosses that face the other class, when it would go through another class or lie on top of another line. You can draw as many lines as you like between the same classes. Lines that end on the same side of a class use different crosses, so each one can be seen. A selected class shows its resize handles instead of crosses, so start from one of its arrows.
- Lines choose their own ends. When two boxes overlap along the way between them, the line between them is straight, level on a multiple of 10 where it can be and in the middle of the overlap otherwise. When it cannot be straight, it takes the way with the fewest bends, and goes round a box that is in the way. Lines that end on the same side are kept apart. When the bends of two lines would lie on each other, one bend moves along a little, so each line can be seen. This follows the boxes as you drag them. An end that you placed, and a line whose bend you moved, are never changed. The name on a line is written on its middle, or, when a box or another name is there, at the nearest clear place along the line. A long name wraps onto more than one line. Drag a name to slide it along its line, and it stays there. With the line picked, drag either side of the name to make it wider or narrower. Each is one undo step. The name of a loop cannot be moved.
- A picked line has a small circle on each long part, a little way from its start. Drag it to make a bend, and the line goes through it. Drag a bend to move it, and it lands on the grid. Drag a bend in line with the points either side of it, or double-click it, to take it away. A line with bends keeps right angles when it has them, and is straight from bend to bend when it does not. Bends stay where they are when one box is moved, and go with the line when both boxes move together. Arrange takes the bends off the lines of boxes it moves. Copy and paste carry the bends along with the boxes. Escape stops a bend being dragged.
- Double-click a line, or its name, to type the name where it sits. **Enter** keeps it and **Escape** leaves it as it was. Right-click a line for **Edit name**, **Reverse direction**, **Reset route**, **Reset name place** and **Delete**. **Reset route** takes off the bends and the ends you placed, and **Reset name place** puts the name back to automatic.
- To place the end of a line exactly where you want it, hold **Ctrl** while you drag it along the edge of a class, and drop it there. Nothing snaps while Ctrl is held, so the end can go anywhere on the edge, and the line shows where it will land. You can press or let go of Ctrl in the middle of a drag. That end then stays where you put it, even when it is on the same spot as another line, and it works the same on every kind of diagram that has classes, building blocks, actors or use cases.
- Click a line to select it. A toolbar appears beside it with, from the left:
  - **Dashed** to switch the line between solid and dashed.
  - **Width**, from 0.5 up. Lines start at 1.
  - The shape at the start of the line and at its end: none, arrow, open arrow, triangle, diamond or filled diamond. A shape that a kind of line is drawn with names that kind, such as **Diamond (Aggregation)** or **Filled diamond (Composition)**, and choosing it changes the line to that kind, with the usual look of that kind. The kinds are **Association**, **Aggregation**, **Composition**, **Generalisation**, **Realisation** and **Dependency**. Architecture lines are always **Uses**, so they have no kind to choose.
  - **Straight** to make the line straight, and **Elbow** to bend it at right angles again. Lines bend at right angles to begin with.
- A selected line has a small circle on each end. Drag one onto another class to join that end to the class instead. Drop it on a class and the end goes to the nearest cross on the nearest edge, or with **Ctrl** held anywhere on the edge, without snapping. If you drop it anywhere else, or on a class the line cannot join, the line stays as it was. The kind and look of the line stay the same, and **Undo** puts the end back.
- Any straight part of a selected elbow line can be dragged, and the part under the pointer is highlighted. Drag the middle part across the line, or either end part along it, to change where the line bends. The bend snaps to the grid when snapping is on. Drag the middle part along the line to shift the whole line sideways, or an end part along its class to move only that end. A line with one corner, or one that loops round the same side of both classes, can be dragged too: its end parts move that end, and the outer part of a loop moves further out or in. The ends hop to the crosses they reach, and they stay there. A drag does one of these, not both. Double-click the line to put the bend back in the middle and let the ends choose their crosses again.

### Architecture diagram

- **Add** offers System, Container, Component, External system, Datastore and Screen. An external system has a dashed outline, and a datastore is drawn as a cylinder. Double-click its name to rename it. Select it and double-click the technology line to note what it is built with, such as React or PostgreSQL. Right-click empty space to add one at that spot.
- Connect elements the same way as classes, with the arrows, crosses and Ctrl. The connection means "uses".
- Some connections are not allowed, so they will not snap into place: a datastore or external system cannot use anything, and nothing can use a screen.

### Use case diagram

- **Add** offers Actor, Use case and System boundary. Double-click the name to rename it. An actor is drawn as a figure, a use case as an oval, and a system boundary as a frame with its name at the top. Right-click empty space to add one at that spot.
- A system boundary is only a frame to put use cases in. Take hold of its name to move it, and select it to resize it. You can click the use cases inside it, and the empty space around them, as usual. It takes no lines.
- An actor is 54 by 64. Select it and drag a corner or a side to make it bigger or smaller, from three quarters of its size to three times it. The shape stays the same, the figure grows with the box, and the name stays under it at its own size. **Undo** brings back the size.
- Connect actors and use cases the same way as classes, with the arrows, crosses and Ctrl. An actor and a use case are joined by a plain **Association**, with no arrowhead.
- A line between two use cases starts as an **Include**. Select it and choose **Open arrow (Extend)** from the end shape menu to make it an **Extend**, or **Triangle (Generalisation)** to make it a special case. Include and extend are dashed, with an open arrowhead and the word written on the line. Two actors can be joined by a **Generalisation**.

### Sequence diagram

- **Add** offers a new class or actor, and lists the classes and actors that exist but are not on this diagram. Each one becomes a lifeline with a dashed line down, shown by its name only. A new class or actor opens with its name picked, so you can type over it. Drag a lifeline's box anywhere, and its line goes with it. Click a box, or its line, to show its resize points at the corners and the middle of the sides, which make it wider, and at the end of the line, which makes it longer or shorter.
- Click a lifeline, or its box, to pick the whole of it. Point at a lifeline and arrows show to either side where a message can start, following the pointer, and beside the outline when the lifeline is picked. To add a message, drag from an arrow to another lifeline (anywhere along it) and let go. The message is made at once, with its name open for typing. Press Enter to keep it, or Escape to leave it with no name. Dropping it on the same lifeline makes a call to itself, and dropping it in empty space ends it there, joined to nothing. The message goes where you started it, and the bars on the lifelines show who is busy.
- Drag a message up or down to move it. Double-click a message, or the name on a lifeline, to change it where it is.
- Hold **Shift** and click a message to add it to what is picked, or take it out. Dragging a message that is one of several picked moves all of them, and any bars that are picked, up or down by the same distance. Drag over empty space to pick the messages and bars it touches. Escape stops the drag, and a drag is one undo step.
- Bars are only added by you. Choose **Add activation bar** under **Add**, double-click a lifeline, or right-click it and choose **Add activation bar**, to add another. Point at a bar and the same arrows show beside it, so a call to itself can be drawn from the bar, with four points in the middle of its sides: left and right start a message, and top and bottom change its length. Press Ctrl+C on a picked bar and Ctrl+V to paste a copy at the pointer, on the nearest lifeline. Drag a bar anywhere. It snaps to a lifeline when it is dropped close to one. Drag its top or bottom to make it longer or shorter, and press Delete to remove the one that is picked.
- Right-click a message and choose **Asynchronous** to make it an asynchronous message: a solid line with an open arrowhead, where a call has a filled one and a return is dashed. Choose it again to make it a call. Like a call, an asynchronous message to a class is a call to one of its operations.
- Pick a message and drag the circle at either end to another lifeline to join that end to it. Let go anywhere else and the message is left as it was. The message keeps its place, its kind and its words. A call or asynchronous message that reaches a new class is a call to the operation of the same name there, which is made if the class has none. If it reaches an actor it has no operation, and a return has none either. An end that was joined to nothing is joined to the lifeline it is dropped on. It is one undo step.
- **Fragments** are boxes for alt, loop and opt, drawn over the lifelines and messages. Choose **Add > Fragment** and then **Alt**, **Loop** or **Opt**. If messages or bars are picked, the fragment wraps them. Otherwise it goes across the lifelines in the middle of what is on screen. Type its condition at once, or double-click its tab or the text beside it later. An alt has a dashed line across it that divides it in two, with its own text under the line, such as else. Drag that line up or down, and double-click its text to change it. A fragment is only a shape: pick it by its border or its tab, drag it to move it, and drag the points on its corners and sides to resize it. What is inside it stays where it is, and it cannot be made smaller than 120 by 80, and the dividing line stays at least 30 from the top and bottom. Delete takes the fragment and leaves what was inside. Ctrl+A picks fragments too, a box dragged over empty space picks a fragment only when the whole of it is inside the box, and dragging one of several picked items moves them all. In the **Properties** panel a picked fragment has **Condition**, and **Else condition** for an alt. When fragments overlap, the larger is drawn first and the smaller on top of it, and the one that is picked is drawn last, so each can be reached. Each change is one undo step.
- Right-click empty space in a sequence diagram for **Add class**, **Add actor**, **Add activation bar** and **Select all**, as on the other diagrams. Right-click a lifeline's box for **Rename**, **Show usages**, **Remove from diagram** and **Delete from model**.
- When several things are picked, in any diagram, none of them shows its arrows, anchors, handles or toolbar.
- Press and drag over empty space to draw a box, which picks the messages and bars it touches. Delete removes all that are picked. Ctrl and drag moves the view.
- A call to a class is a call to one of its operations. If the class does not have it yet, drawing the call adds it, so the class diagram fills in as you draw. Type it the way operations are typed on a class, such as `gradeItem(barcode, grade): double`. The class's operations are offered while you type. A call is matched to an operation by its whole definition: the name, the parameters and the return type. A call with different parameters or a different return type is a separate operation. When only a name is typed, it uses the operation with that name if there is exactly one. If several have it, the call is left joined to none. Changing a call to another operation's exact definition joins it to that operation. Any other change to a call changes the operation in every call to it and on the class, and a short message says so. **Undo** takes the change back in every place at once.
- Pick a message and the properties panel shows its **Text**, its **Kind** (call, asynchronous or return), the **Operation** it calls and the lifelines it joins. A call whose name several operations have is joined to none until you choose one in **Operation**.
- Right-click a message to edit it, make it dashed or solid, add a return under a call, or delete it. A dashed message is a return and is only text; a solid one is a call. Double-click a message to change it, and press Delete to remove the one that is picked. Right-click a lifeline to rename it or take it off the diagram. Its messages and bars stay where they are, joined to nothing, so they can be left or tidied up as you like. **Undo** takes back a message together with the operation it added.
- Loops and alternatives are not drawn yet.

### Sequence diagram from a use case

- Right-click a use case, in a use case diagram or in the sidebar, and choose **Create sequence diagram**. The new diagram is for that one use case and is opened at once.
- It has the actor that takes part, the use case's page and its controller across the top. The actor calls the page, the page calls the controller, and the answers come back. Each use case that it includes is another controller, which the controller calls and which answers.
- The page and the controllers are the classes that were accepted for the use case diagram. A class that is not there yet is made, so the class diagram fills in too, with the calls as operations of the classes that receive them. Only the first actor is used.
- Edit it like any sequence diagram. **Undo** takes back the whole diagram, with any classes it made.

### Wireframe diagram

A wireframe shows what each screen of an app has and what each part does, and not how it looks. It is made of screens, and a screen is made of parts such as buttons, inputs, cards and tables.

- **Add** has a list for each group of parts: **Layout**, **Inputs**, **Data display**, **Navigation** and **Feedback**. Right-click empty space to add one at that spot, or add one from the **Palette**. A part added without a spot lands in view.
- A **Screen** is a frame with a title bar that shows its name and its device. The part's **Device** is **Desktop**, **Tablet** or **Mobile**, and choosing one gives the screen that size. One wireframe can have several screens, side by side. A screen dropped from the Palette is centred where you drop it, and the view moves out to show all of it if it does not fit.
- Parts go inside each other. A part dropped on a screen, card, container, modal or navbar goes inside it, and moving one out of it takes it out. Dragging a part that has others inside it carries them with it. Deleting it deletes what is inside it, and **Undo** brings all of it back. A screen is never inside another part.
- Double-click a part, or click it when it is picked, to type its text. A part that has no text, such as a divider, has nothing to type.
- While you drag one part or box, thin lines show where its edges or middle line up with the others. This works on wireframe, architecture, class and use case diagrams. A box next to others in a row or a column is also pulled to the middle between its two neighbours, or to the same gap as the two beside it, and short marks show the gaps that are equal.
- **Group** in the toolbar, **Ctrl+G**, or the right-click menu of a box puts the picked boxes in a group. Click one box of a group and the whole group is picked, in a dashed frame, and it moves, aligns and arranges as one. **Ungroup**, **Ctrl+Shift+G** or the same menu takes a picked group apart. Each is one undo step. A group belongs to the diagram it was made in, and copying or putting boxes in another diagram does not copy it. Groups are on every diagram but a wireframe, which holds parts inside parts instead. A project that has groups opens in an older version of Aekumi with the groups gone.
- Select a part to see it in **Properties**. **Type** can be typed in: the types are listed when you click it, and typing narrows them. Choosing another type changes the part and keeps what it can keep. The panel then shows what that type has: **Text**, **Items** (one per line), **Device**, **Required**, **Checked**, **Disabled**, **Validation**, and **Layout** with **Align**, **Gap** and **Padding**, which say how the parts inside it are put in order. Every part also has **Model element**, **Note**, **Locked** and **Hidden**. A locked part cannot be moved, and a hidden part is drawn faint.
- **Model element** points a part at an element that is already in the project, such as a class or an architecture screen, without copying it. If that element is deleted, the part shows **Missing**.
- **Events** say what a part does. Each has **Event** (click, change, submit or load), **Action** and **Target**. **Navigate** goes to a screen, **Open** and **Close** show and hide a modal, and **Show** and **Hide** do the same for any part. **Note** has no target and says in words what happens. **Go to** jumps to the target. A part with an event shows a small arrow.
- Right-click a part for **Edit**, **Copy**, **Bring to front**, **Send to back**, **Arrange parts**, **Zoom to screen** and **Delete**. **Bring to front** and **Send to back** change how it is drawn among the parts that share its parent.
- **Add** > **Pattern** adds a group of parts as one step: **Login form**, **Contact form**, **Page header** or **Table with actions**. They are ordinary parts, so change them as you like.
- **Arrange parts** puts the parts inside the picked part in order again, one under the other or side by side as its layout says, and keeps their sizes. The part grows if they need more room.
- **Zoom to screen** fits the whole screen of the picked part into the view. A picked screen stays under its own parts.
- **Pan**, the hand at the bottom right, moves the view when you drag anywhere, even on a screen. It is on until you click it again. Holding **Space** does the same while it is down.
- **Present**, the monitor at the bottom right, shows one screen on its own, full screen, with everything else hidden. It shows the screen of the picked part, or the one nearest the middle of the view. Click a part that has a click event to follow it: **Navigate** goes to that screen, even on another wireframe, and a modal appears when something opens it. **Escape** ends it and puts the view back as it was.
- A wireframe is in the template like other diagrams (see Templates). A template can leave out the places and sizes of parts, and Aekumi puts them in order without overlap.

### Lines on more than one diagram

- A relationship is one thing in the project, but each diagram draws it its own way. Moving a bend, choosing where a line leaves a box, or making it dashed or thicker on one diagram does not change how another diagram that shows it draws the line. Changing the kind of a line, or moving one end to another class, changes it everywhere.

### Class diagram from a use case diagram

- Right-click a use case diagram's name in the sidebar and choose **Create class diagram**. The new diagram follows the use case diagram and suggests classes for what is drawn there.
- Each use case suggests a controller class, such as **PlaceOrderController**, which does the work. A use case that an actor takes part in also suggests a page, such as **PlaceOrderPage**, which is what the actor works with, joined to its controller. A page and its controller are shown side by side. Entity classes, the things the system keeps, are not suggested because they cannot be told from the names. Add them yourself.
- Suggestions are shown faint and dashed, and they are not part of the model yet. Click the tick on one to accept it, or the **×** to dismiss it. **Accept all** accepts them all, and **Undo** takes back an accept or a dismiss.
- An accepted class is an ordinary class that you can edit and move. Accepting classes also draws the lines between them: each page is joined to its controller, and include and extend become a dependency between the controllers.
- A suggestion you accepted or dismissed is not suggested again, and one you did not touch stays until you do. Suggestions for new actors and use cases appear as you draw them.

### Working on a diagram

- Click an element to select it. Hold **Shift** and click to select several, or drag across empty space to select everything inside the box.
- Drag an element to move it. When several are selected, they move together.
- Select an element and drag one of its eight handles (the corners and the middle of each side), or any edge, to resize it like a window. It cannot be made smaller than 160 wide or smaller than its content, and it grows by itself when its content needs more room. **Undo** puts the old size back.
- To move around the canvas, hold **Ctrl** and drag on empty space, or hold **Space** and drag anywhere. The **Pan** button at the bottom right does the same until it is clicked again. The mouse wheel zooms.
- The **Add** list also shows elements you already made on another diagram. It is the same element, so changing its name or details changes it everywhere.
- Select one or more elements and press **Ctrl+C**, then **Ctrl+V** to paste new copies, named "... copy". Connections between the copied elements are copied too. Copies are new elements, not the same one shown again. They can be pasted into another diagram too, and **Paste** in the right-click menu on empty space puts them where you click.
- **Ctrl+A** picks everything on the diagram. **Ctrl+D** makes copies next to the picked elements. **Ctrl+X** takes the picked elements off the diagram, and **Ctrl+V** puts the same elements back, on this diagram or another, instead of making copies. What was cut stays on the clipboard until it has been put somewhere. **Paste as reference** (Ctrl+Shift+V, or right-click empty space) puts the same elements, not copies, from anything that was copied. Elements that are already on the diagram are left out. An element that is on no diagram stays in the model, can be put back with **Add** and the name of the element, and keeps its tasks.
- **Paste** and **Paste as reference** differ in what they make. **Paste** (Ctrl+V) makes new elements, named "... copy", that are separate from the originals, so changing one does not change the other. **Paste as reference** (Ctrl+Shift+V) shows the same elements again, so a change to one shows everywhere it is used. To start a second version of a diagram that shares its elements, add a new diagram, press **Ctrl+A** and **Ctrl+C** on the first, then **Ctrl+Shift+V** on the new one. Notes and text boxes always paste as new, separate ones.
- The arrow keys move what is picked a step of 10, and Shift with an arrow moves it a grid square. Keys pressed one after the other are one undo step. The same keys work in sequence diagrams on the picked messages, bars and lifeline, where Ctrl+X and Ctrl+D work on bars.
- Pressing Delete with several things picked takes them away as one undo step.
- **Align** and **Distribute** are in the toolbar after Undo and Redo, on class, architecture and use case diagrams. Align needs two boxes picked and offers Left, Centre, Right, Top, Middle and Bottom, using the size of each box. Distribute needs three and leaves the same gap between one box and the next, horizontally or vertically, keeping the first and last where they are. Each is one undo step, and the lines follow the boxes. Positions are on a grid of 10, so a box whose size is not a multiple of 10 can end up up to 5 out from an exact line-up, and gaps can differ by up to 10.
- **Arrange Diagram** is in the toolbar after Size, on class, architecture and use case diagrams. It puts the boxes in order by their lines and leaves no two on top of each other. Room is left for the names on the lines. Class and architecture diagrams read from the left, so what a line leaves comes before what it reaches, and a class that others inherit from or realise comes before them. The arrow beside the button chooses **Top to bottom** or **Left to right**, arranges the diagram that way at once, and is remembered for that kind of diagram. On a use case diagram the actors are in a column on the left, and each system boundary is made to fit the use cases that were inside it. Boxes with no lines, and notes and text boxes, go in rows below the rest. The boxes keep the top left corner they had. With two or more boxes picked the button says **Arrange Selection** and moves only those boxes, and with one picked it is greyed out. Lines let go of the crosses they were drawn between at the boxes that moved, but an end you placed yourself with **Ctrl** stays where you put it. With **Arrange Selection**, the group moves as a whole to clear boxes that were not picked. It is one undo step, and if the arrangement cannot be worked out a message says so and nothing changes. Arranging never runs by itself, so you can move boxes by hand afterwards. Sequence diagrams lay themselves out and have no such button.
- **Size** in the toolbar has **Match width**, **Match height**, **Match width and height** and **Reset size**. Match needs two boxes picked and gives each the widest width or tallest height among them, rounded up to the grid so no box is squeezed below its content. **Reset size** works on one or more boxes and lets them fit their content again. Actors have a fixed size, so they are left out. Each is one undo step.
- **Show usages** is in the right-click menu of an element, on a diagram and in the sidebar. It lists the diagrams the element is on, with the open one ticked, then the tasks it is linked to. Choosing a diagram opens it with the element picked and in view, and choosing a task opens it on the board. An element that is on no diagram has it greyed out.
- A class can have a line to itself, drawn as a loop round the outside of the box. Drag from an arrow or a cross of a class and let go on one of its other crosses, or on the box, which ends the line on the cross nearest where you let go. It has to be dragged a little way, so a press that slips is not a line. It starts out round the top right corner. Its kind can be an association, an aggregation, a composition or a dependency, and its label, roles and multiplicities are written beside it. It always goes at right angles, so it has no elbow or straight choice, and it has no reverse direction. The two ends are never on the same cross: an end dragged onto the cross the other end is on is refused, with the reason, and a loop drawn that way is given another cross for its second end. Drag either end to another cross of the box, or to another class, which makes it a line between two classes. A generalisation or a realisation cannot be dragged onto the class at its other end, since only an association, an aggregation, a composition or a dependency can join a class to itself. It goes red, says why, and is left as it was. It goes with the box when the box is moved, and is copied with the class. Other kinds of box cannot have one.
- **Add note** and **Add text** are in the **Add** list and in the right-click menu of empty space, on class, architecture and use case diagrams. A note has a border and a text box has none. Double-click one, or click it when it is picked, or press **F2** or **Enter**, to type in it. **Enter** starts a new line, **Ctrl+Enter** or a click outside saves, and **Escape** keeps what was there before. The text wraps at the width of the box, and the box grows downwards when the text needs more room. Each save is one undo step. **Turn into** in its right-click menu switches between a note and a text box, and keeps the text, place and size. A note belongs to its diagram alone: it is not in the sidebar, has no usages or tasks, cannot be joined by a line, and is not in the exported model. **Copy**, **Duplicate** and **Paste** make a separate note, **Delete** removes it, and deleting the diagram removes its notes. **Undo** brings it back. Notes are not on sequence diagrams.
- The **Properties** panel shows what is picked on the diagram. With nothing picked it shows the diagram, with its kind and how much is on it, and the project, with how many elements, connections and diagrams it has. For an element it has **Name** (a blank name is not saved), **Description**, **Stereotype** on a class (type any text, or click boundary, control or entity when the field is open), **Technology** on an architecture box, and a collapsible **Usages** list of the diagrams and tasks the element is used in. Choosing one opens it. For a note it has **Text** and **Style**. For a line it has **Kind**, **Reverse direction**, **Label**, a **role** and a **multiplicity** at each end, and **Dashed**, **Right angles** and **Width**. The label is drawn in the middle of the line, and each role and multiplicity beside its end. Reverse direction swaps the two ends with their text and keeps the line where it was drawn. It is greyed out when the rules do not allow a line the other way round. Each change is one undo step, and the end shapes stay in the toolbar beside the line.
- **Escape** puts away what is picked. While something is being dragged it stops the drag and leaves things as they were: a box, a lifeline or bar, the end or bend of a line, or a line that is being drawn. Hold **Space** and drag to move the view, as with Ctrl; Space still types a space when a name is being edited. Hold **Shift** while dragging a box, lifeline or bar to keep it to one direction, which is chosen once it has moved a little. Dragging over empty space picks what it covers, and Shift and click adds to what is picked. While a line is being drawn, or the end of a line is being moved, it turns red and dashed over a box or dot it is not allowed to join. The dot turns red, the pointer shows it is not allowed, and a few words say why. Nothing changes if it is let go there. Only a class can be joined to itself, and a box that is not a class shows why.
- Right-click an element for **Rename**, **Copy**, **Remove from diagram** and **Delete from model**.
  - **Remove from diagram** (or the **Delete** key) takes it off this diagram only. The element stays in the model and on other diagrams.
  - **Delete from model** removes it for good, from every diagram, with its connections and task links. The menu shows where it is used first. It asks first, and says what is removed and what stays. Deleting a diagram asks too. Undo brings either back.
  - If the element has tasks, they are listed at the bottom of the menu. Click one to open it on the board.
- Click a line to select it, then press **Delete** or **Backspace** to remove it. Deleting a connection removes it from every diagram, and **Undo** brings it back.
- **Settings** opens as a page over the project, from the gear at the right end of the title bar, from **View** > **Settings**, or with **Ctrl+,**. **Back to project** (or **Escape**) returns to it exactly as it was. It opens on **General**, which has the version of Aekumi, a link to the project page that opens in your browser, and the licences of the software Aekumi is built with. Click a library to see its copyright notice and website, or open **Full licence notices** to read every notice. The installed app looks for a new version when it starts and downloads it in the background. When it is ready, a message with **Restart** appears; Restart installs it and opens Aekumi again, and otherwise it is installed when you close Aekumi. **Check for updates** under About looks again. Under **Appearance**:
  - **Mode** is **System**, **Light** or **Dark**. System follows the operating system, and changes with it.
  - **Theme** has ready-made combinations. **Environment** sets the page, panels, grid and neutral text, and **Accent** sets buttons, selection and other highlights. Choosing a theme sets both, and a pair that is not one of the themes is shown as **Custom**.
  - Point at, or move the focus to, any option to see it in the preview first. Click it to use it. It applies at once, is remembered for the whole app and not for a project, and is not part of the project file.
  - Exported diagrams are always in the standard light colours.
- Rest the pointer on a button that has only a picture, such as Undo, and a small tooltip names it, with its shortcut where it has one. It also appears when you move to the button with the keyboard, and shows the description of a box. A row in the sidebar says what it is and its whole name, such as Class: Customer. **Escape** puts it away.
- **Grid** and **Snap to grid** are in the View menu. Snap makes elements line up with a fine grid of 10 units as you move them. With Snap off, elements still move in steps of 10 from where they started, so dragging is never smooth or floating. Every place and size that is saved, including new, pasted and arranged boxes and the bends of lines, is a multiple of 10, whatever the zoom and whether or not the grid is shown.
- The View menu also has **Zoom in** (Ctrl+=), **Zoom out** (Ctrl+-), **Actual size** (Ctrl+0), **Fit to window** (Ctrl+1) and **Zoom to selection** (Ctrl+2), in every kind of diagram. Zoom to selection with nothing picked fits the whole diagram, as Fit to window does. The zoom goes from 20% to 200%, so a diagram too large for the window stops fitting at 20%. The wheel zooms around the pointer. Each diagram remembers where you were looking, so coming back to it from another diagram shows the same view, until the app is closed. Each diagram opens at the place and zoom it was left at, also after Aekumi was closed. This is kept on your computer, not in the project file.

The canvas is an A4 page. It grows by whole pages when an element is moved past its edge.


## Board

Switch to **Board** to plan the work. Tasks move from **Backlog** to **Ready**, **In Progress**, **Review** and **Done**.

- **+** at the top of a column adds a task to it, and its title is picked in the task panel, so you can type over it.
- Drag a card to another column, or change its **Status** in the task panel. A line shows where it will go: drop it on the top half of a card to put it above that card, or on the bottom half to put it below. Drag a card up or down in its own column to change the order.
- Select a card to edit its title and description.
- **Link element** ties the task to a class or building block. Linked elements show on the card.
- Click a linked element, on the card or in the task panel, to go to the model: the diagram that has it opens with the element picked and in view. From an element in the model, **Show usages** lists its tasks and opens them on the board.
- **Delete task** removes it.


## Undo and redo

Use the arrows above the diagram, or **Edit** > Undo and Redo. Typing in one field counts as a single step. Undo also brings back things you deleted, with their connections and task links.


## Saving and files

- **Save** is for a new project. It asks where to put the file.
- If you start a new project or close the window with unsaved changes, Aekumi asks whether to save, with **Save**, **Don't Save** and **Cancel**.
- If a change cannot be written to the file, for example because the disk is full or the file is in use, a red strip under the title bar says **Changes are not saved** and why. Your changes stay on screen, and Aekumi tries again every few seconds. **Retry** tries at once. **Save as** keeps the project, with those changes, in another file. If you close the project or the window while changes are not saved, Aekumi asks first, and anything not saved is lost if you leave.
- **Close project** takes you back to the start screen.
- A project open on one computer is marked, so opening it on a second one shows a warning. Opening it anyway is possible, but changes made in both places could clash.
- If you open a file from an older version of Aekumi, it is updated, and a backup copy is kept next to it (for example `Shop.aekumi.v1.bak`).
- You can keep your projects in a folder that a cloud drive syncs, but avoid opening the same project on two computers at once.


## Templates

A template is a project, a diagram or an element written as text (JSON), so it can be copied out, changed by hand or by an AI, and pasted back. It is made from the project each time, so it is always as the project is now. Nothing is stored apart from the project.

- Choose **Template** in the toolbar. The template takes the place of the panels at the right, wider so the text can be read, and the panels come back as they were when you close it with the **X** in its heading, or with **Ctrl+J**. It can be opened with the panels at the right hidden. The buttons under it choose what the template is of: the picked **Element**, the **Diagram**, or the **Project**. With an element picked it is that element, with the lines that touch it, and with nothing picked it is the diagram. Drag its left edge to make it wider or narrower.
- **Copy** puts the template on the clipboard. **Copy** copies only the template. **Copy AI guide** copies a short guide, with the fields, the rules and an example, to give to an AI with a description of what you want. Everything copied out has an `id` on what is already in the project.
- To use text that you changed or pasted, type or paste it over the template. **Review** then reads it, checks it, and lists what it would change, and nothing is changed yet. **Discard** goes back to the project as it is.
- **Changes** are to what is already there, which is found by its `id` and changed in place, so it keeps its place on every diagram and its lines. Each change has a tick, and each shows what it changes, before and after, where the element is used, and how many messages in sequence diagrams are affected. Untick a change to leave it as it is. A field that is left out of the template is not changed, and a field that is set to nothing is cleared. Nothing is ever deleted because it is missing from a template.
- **Add** is what is new: elements, connections, diagrams, notes and messages that have no `id`. It is ticked or not as a whole. New boxes on a diagram that is there go in a block below what is on it, and new diagrams are arranged. A new element with the name and kind of one that is there gives a warning, in case it should have had its `id`.
- A template with a problem is never applied. The problems are listed with where each is, and nothing changes. An `id` that is not in this project is a problem, so a template from another project is not added by mistake. Remove the `id` to add it as something new.
- **Apply** makes the accepted changes and what is new as one step, so one **Undo** takes all of it back. If the project changes after a review, the review has to be made again. The panel keeps changed text until you apply or discard it, even when you pick something else.
- A template cannot change the kind of an element, the kind or the ends of a connection, or the ends and order of messages that are there. The text and the kind of a message that is there can change. Fragments, tasks, line styles and positions are not in a template.
- **File > Export as template** saves the project as a template file.
- A wireframe is written as its screens, with the parts inside each screen, and its template is version 2. Parts have an `id` once they are in the project, and a `key` where an event goes to them. A place in the template is from the part it is inside. Leave out the places and sizes of new parts and Aekumi puts them in order without overlap, and a place or size that is given is kept. **Copy AI guide** copies the part of the guide for what is open: a wireframe, the other diagrams, or all of them for the project. What a template changes on a part that is there is listed one by one in the review, and a part cannot change its type or move into another part by a template. Notes on a wireframe are not in a template.


## Exporting

**File** > **Export diagram as** saves the diagram that is open as a **PNG**, a **JPEG** or an **SVG**. It is greyed out on the board and on a diagram with nothing on it.

- The picture is the whole diagram on a white page, always in the light theme, with room round it. Everything meaningful is in it: boxes, lines with their arrowheads and end shapes, text on the lines, notes, text boxes, and the messages, bars and fragments of a sequence diagram. The marks that are only for editing are not: the arrows and crosses that start a line, the resize points, the handles of a picked line or message, and what is picked or pointed at.
- A PNG or a JPEG is made at twice the size of the diagram on the screen, so the text stays sharp. PNG is the better choice for diagrams, because JPEG blurs thin lines and text a little.
- An SVG is made of plain shapes and text, so it opens in a browser and in programs for drawing. Another program may use a different font from the one in Aekumi, so the text can look a little different.
- A diagram that is large is saved at a smaller size, in proportion, and Aekumi says how much smaller before it saves. One that is far too large is not exported, and Aekumi suggests splitting it into smaller diagrams. This does not stop you editing or saving the project.

**File** > **Export as template** saves the whole project as a template, in JSON: the elements with their members, the connections with their text, and for each diagram what is on it, its notes, and for a sequence diagram its lifelines and messages. It does not include the layout, the line styles or the tasks. It is the same text as the **Template** tab shows for the project.


## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| New project | Ctrl+N |
| Open project | Ctrl+O |
| Save | Ctrl+S |
| Save as | Ctrl+Shift+S |
| Close project | Ctrl+W |
| Undo | Ctrl+Z |
| Redo | Ctrl+Y or Ctrl+Shift+Z |
| Move around the canvas | Ctrl + drag, or Space + drag |
| Select several elements | Shift + click, or drag a box |
| Rename the selected element | F2 |
| Next or previous attribute | Tab or Shift+Tab |
| Place a line end freely | Hold Ctrl while dropping the line |
| Remove selection from diagram | Delete |
| Show or hide the panels at the left | Ctrl+B |
| Show or hide the panels at the right | Ctrl+J |
| Full screen | F11 |
