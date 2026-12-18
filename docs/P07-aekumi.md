# Project 07 - Aekumi

Last updated: 18 December 2026

Duration: 26 November - 10 December 2026

Source code: [github.com/Asorajx/Aekumi](https://github.com/Asorajx/Aekumi)

## 1. Overview

Aekumi is a Windows desktop app for designing software systems and planning the work to build them.

It brings class, architecture, use case, sequence and wireframe diagrams together with a Scrumban board, on one shared model. Each project is stored in a single file on the user's computer.

### 1.1 Problem

When design diagrams are drawn as separate drawings, the same class has to be drawn again on each diagram that shows it, and renaming it means finding and changing every copy by hand. Planned work kept in a separate tool has no link back to the parts of the design it builds.

As a result, diagrams can fall out of step with each other, and the link between tasks and the design is not recorded anywhere.

### 1.2 Solution

Aekumi keeps one model of the system. Each element, such as a class, a container or an actor, is defined once and can appear on any diagram that suits it. Renaming it in one place renames it everywhere.

A Scrumban board sits beside the model, and each task can be linked to the elements it builds. Clicking a linked element on a card opens the diagram that shows it.

### 1.3 Goals

- Define each element once and reuse it on every diagram
- Keep the design and the planned work together
- Keep each project in a single file on the user's computer
- Edit names, attributes and lines directly on the diagram
- Keep the interface small and familiar

### 1.4 Key Features

| Feature | Description |
|---|---|
| Shared Model | Each class, container or actor is defined once and can appear on any diagram that suits it. |
| Five Diagram Types | Class, architecture, use case, sequence and wireframe diagrams, with diagrams that can be filled in from a use case. |
| Direct Editing | Names, attributes and lines are edited on the diagram. Lines can be bent by hand, boxes line up with guides, can be aligned, distributed and grouped, and every change can be undone. |
| Automatic Arrangement | Arrange puts a whole diagram, or the boxes picked, in order, and keeps lines apart and off other boxes. On architecture and class diagrams it also tidies the lines. Hand-set line ends, bends and names are kept. |
| Properties Panel | One panel for every kind of element, line, message and task, built from the same few controls, with sections that open and close and show what is in them while closed. |
| Scrumban Board | Tasks move from Backlog to Done and link to the elements they build. |
| Templates | A project, diagram or element can be copied out as JSON text, changed by hand or by an AI, and pasted back. |
| Export | Diagrams can be saved as PNG, JPEG or SVG images. |
| Data Safety | Changes are saved as you work, failed saves are retried, and unsaved projects survive a crash. |
| Automatic Updates | New versions download in the background and install on restart. |

## 2. Scope

The current implementation does not provide:

- Accounts, cloud storage or live collaboration
- Two people editing the same project at once (a second computer is warned, not blocked)
- Platforms other than Windows
- Code generation from diagrams, or diagrams read from code
- Diagram types other than the five listed
- Export to formats other than PNG, JPEG, SVG and JSON templates

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement |
|---|---|
| FR-01 | Create, open, save and save as projects, each stored as a single `.aekumi` file. |
| FR-02 | Write each change to the project file as it is made, once the project has been saved. |
| FR-03 | Store each element once, so renaming it updates every diagram that shows it. |
| FR-04 | Provide class, architecture, use case, sequence and wireframe diagrams, each limited to its own kinds of element. |
| FR-05 | Refuse a line that the connection rules do not allow, and give a short reason. |
| FR-06 | Join a sequence diagram call to the operation it names. A name alone is joined only when exactly one operation has it. |
| FR-07 | Suggest controller and page classes from a use case diagram, and fill in a sequence diagram from one use case. |
| FR-08 | Undo and redo every change. Typing in the same field within one second counts as one step. |
| FR-09 | Arrange a whole diagram, or the boxes picked, automatically as one undo step. |
| FR-10 | Move tasks between Backlog, Ready, In Progress, Review and Done, reorder them within a column, and link them to elements. |
| FR-11 | Open the diagram that shows a linked element from a task, and list the tasks that use an element. |
| FR-12 | Review a pasted template as a list of changes before applying it, refuse a template with problems, and apply accepted changes as one undo step. |
| FR-13 | Export a diagram as PNG, JPEG or SVG. |
| FR-14 | List up to 10 recent projects, with Open, Show in folder and Remove from list. |
| FR-15 | Open a `.aekumi` file dropped onto the home screen, and ignore files dropped anywhere else. |
| FR-16 | Offer an unsaved project left behind by a crash on the home screen, with Restore and Discard. |
| FR-17 | Warn when a project is already open on another computer. |
| FR-18 | Update a project file from an older version when it is opened, and keep a backup copy next to it. |
| FR-19 | Check for updates when the installed app starts, download them in the background, and install them on restart. |
| FR-20 | Show guides while a box is dragged, for lining up with other boxes and for equal gaps, and drop the box where it is shown. |
| FR-21 | Align two or more picked boxes, and distribute three or more with equal gaps, by rows, columns or both, as one undo step. |
| FR-22 | Keep boxes that Arrange Selection moves at least 40 units from boxes that were not picked, which never move. |
| FR-23 | Group picked boxes so that they are picked and moved together, and ungroup them again. |
| FR-24 | Add, move and remove bends on a line by hand, and keep them when boxes move or are pasted. |
| FR-25 | Choose where line ends meet a box. Ends placed by hand stay where they are when the diagram is arranged. |
| FR-26 | Choose a line's style (straight or elbow), and name a line by typing on it. Names are placed clear of boxes and other names. |
| FR-27 | Draw use case lines straight to begin with, keeping any style set by hand. |
| FR-28 | Arrange a use case diagram with the actors outside the system boundary and the use cases lined up in columns with equal gaps, in the order that keeps lines apart. A single system boundary takes every use case and is made to fit them. |
| FR-29 | Tidy the lines of an architecture or class diagram, either together with Arrange or on their own without moving any box, as one undo step. Ends, bends and names placed by hand stay as they are. |

### 3.2 Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Reliability | A change that cannot be written is held and retried every 5 seconds, and later changes wait behind it, so the file never has a gap. |
| NFR-02 | Reliability | The changes from one command are written together or not at all. |
| NFR-03 | Security | The backend only opens files and links it already knows about, and checks elements, relationships, tasks and lines with Zod before writing them. |
| NFR-04 | Security | Template text longer than 500,000 characters is refused before it is read. |
| NFR-05 | Privacy | Projects are stored only as local files, with no accounts. The app goes online only to check for updates and to open links the user clicks. |
| NFR-06 | Usability | Controls use short labels and familiar patterns, and common commands have keyboard shortcuts shown in menus and tooltips. |
| NFR-07 | Compatibility | Runs on Windows 10 and 11 (64-bit). |
| NFR-08 | Maintainability | Type-checking, the build and the unit tests run on every push and pull request. |
| NFR-09 | Maintainability | Third-party licence notices are generated by a script, and the unit tests fail when they are out of date. |
| NFR-10 | Compatibility | A project file is upgraded when it is opened, and a file saved by a newer version of the app is not opened by an older one. |
| NFR-11 | Quality | A baseline check counts drawing problems on generated diagrams (lines through boxes, crossings, lines on each other, names on boxes), and fails when a count rises above its limit. |

## 4. Setup & Design

### 4.1 Technology Stack

| Technology | Purpose |
|---|---|
| Electron | Desktop window, file access and installer |
| React | Application interface |
| TypeScript | Logic and type safety |
| CSS | Styling and design tokens |
| Vite | Development server and production build |
| React Flow | Diagram canvas |
| Dagre | Automatic diagram arrangement |
| SQLite (better-sqlite3) | Project file storage |
| Zod | Checking that stored and pasted data has the right shape |
| electron-updater | Automatic updates from GitHub Releases |
| electron-builder | Windows installer |
| Vitest, Playwright | Unit tests and end-to-end tests |

### 4.2 System Architecture

Aekumi is two programs in one window, joined by Electron.

- The backend runs in Electron's main process. It opens and writes the project file, shows the Windows file dialogs, keeps the recent list and checks for updates.
- The frontend is the interface the user sees. It holds the project in memory and asks the backend to write each change.
- A project file is a SQLite database. Every change is a short list of small steps, and the same steps update the screen and the file, so the two cannot drift apart.
- Code that both sides use, such as the data shapes, the connection rules and the templates, lives in a shared folder.
- The backend only opens files and links it already knows about, such as projects on the recent list, and checks elements, relationships, tasks and lines with Zod before writing them.

### 4.3 Design Decisions

- An element is stored once. A diagram only stores where it is drawn, so a rename reaches every diagram at once.
- The connection rules are kept in code, not in the database, because they are expected to change.
- Changes are written to the file as the user works, so there is no Save button for a project that already has a file.
- A new project lives in the app's data folder until it is saved, so a crash before the first save loses nothing.
- Diagrams made from other diagrams only suggest classes the names make clear. Entity classes are left for the user to add.
- Light, dark and system themes, following Windows by default, with a choice of accent colours. Fields, tiles and outlines take their colours from the theme, so every theme and accent follows without extra colours.
- The Properties panel is built from a few shared controls, so a new field looks and behaves like the others in every diagram type.

### 4.4 Installation & Usage

To install Aekumi, download `Aekumi-Setup-<version>.exe` from the [latest release](https://github.com/Asorajx/Aekumi/releases/latest) and run it. Later versions install themselves on restart.

To run it from source, you need Node.js 24 and npm. Electron and the database module come prebuilt, so nothing else needs installing. Run `npm install`, then `npm run dev` to start the app. `npm run dev:web` runs only the interface in a browser, with sample data.

Run `npm test` for the unit tests and the end-to-end test, and `npm run dist` to build the Windows installer. See [DEVELOPMENT.md](DEVELOPMENT.md) for all commands and the release steps.

## 5. Methodology

Aekumi was built one diagram type at a time, starting with class diagrams and the shared model. Each new diagram type reused the same model, selection, undo history and editing commands, so features such as copy and paste, align and arrangement reached every diagram once built.

Each feature was added together with its tests and its section of the user manual. The app was then used for real work, and the issues found were fixed and covered by new tests.

From version 0.2.0, changes to automatic layout were measured first. A baseline script builds class, architecture and use case diagrams of several sizes, arranges, distributes and drags them in the real app, and counts the problems in what is drawn. A change was kept only when the counts did not get worse, and the limits were set from what the code did at each step. The work was split into small commits, each checked on its own copy of the project.

Tidy was measured the same way before it was built. On random architecture diagrams of 8, 14 and 22 boxes, choosing line ends alone cut crossings from 1.2 to 0.1, from 3.8 to 1.1 and from 11.7 to 5.1, and no diagram got worse. It was then run on a copy of a real project, and on 240 random diagrams that mixed in hand-placed ends, bends and names. Class diagrams were measured next, and Tidy cut crossings from 2.3 to 0.8 on 10 classes, from 4.9 to 2.6 on 16 and from 17.7 to 9.5 on 24, with none worse. Sequence diagrams lay themselves out with straight messages, so they need no Tidy, and use case diagrams use straight lines, where choosing ends only trades crossings for lines through boxes.

GitHub Actions runs type-checking, the build and the unit tests on Windows for every push and pull request. The end-to-end test needs a real app window, so it is run by hand before a release. Releases are made by pushing a version tag, which builds the installer and attaches it to a draft release that is published by hand.

## 6. Testing & Findings

Aekumi has 1,087 unit tests and an end-to-end test of 20 sections with 833 checks, all passing. A separate baseline check measures the quality of drawn diagrams.

The unit tests cover the model, undo history, connection rules, templates, arrangement, alignment, grouping, line routing, export and the derived diagrams. The template guide's example is checked by the tests, so it cannot go out of date.

The end-to-end test opens the real app and works through each area: creating and saving projects, drawing every diagram type, the board, templates, export, crash recovery, failed writes, settings and the home screen. It also checks that a project file dropped onto the home screen opens.

The baseline check counts, on generated diagrams, boxes that overlap or nearly touch, names on boxes or bends, lines through boxes, lines lying on each other, crossings and ends on corners, in the opened, arranged, tidied, distributed and dragged states. It also times Tidy on diagrams of 100 and 300 boxes while sampling how long the screen takes to redraw. Tidy took about one second on 100 boxes and about 8 seconds on 300, with the slowest redraw under 0.2 seconds. Results from the use case measurements showed the largest change: on a diagram of 40 use cases, lines through boxes fell from 202 to 65 and crossings from 436 to 210 after Arranging.

The automated tests are in [tests/unit](../tests/unit), [tests/e2e/smoke.mjs](../tests/e2e/smoke.mjs) and [tests/e2e/baseline.mjs](../tests/e2e/baseline.mjs). See [TESTING.md](../tests/TESTING.md) for how to run them.

## 7. Limitations & Risks

- Only one person should edit a project at a time. Opening it on a second computer shows a warning, but changes made in both places could clash.
- Keeping projects in a synced cloud folder works, but the sync can conflict if the same project is open on two computers.
- Diagrams made from a use case only suggest controllers, pages and the calls between them. The rest of the design is left to the user.
- Templates do not carry tasks, line styles, fragments or positions.
- Files saved after groups were added (file format version 9) cannot be opened by earlier versions of the app.
- On a use case diagram, a straight line can still pass through a box in a middle column, and some actor lines can cross when only some of the use cases are in a system boundary.
- The installer is not code-signed, so Windows may show a warning the first time it is run.
- Version 0.1.0 has no updater, so moving from it to 0.2.0 needs one manual install.
- Automatic updates have only been tested up to the update check. A full download and install will first happen with the next release.
- The app is only built and tested for Windows.

## 8. Challenges

| Challenge | How it was handled |
|---|---|
| A failed write, such as a full disk, could lose changes or leave a gap in the file. | Changes are held in order and retried every 5 seconds, and a red strip says what went wrong. |
| A new id made only of digits was placed first by JavaScript object ordering, so a newer line could be drawn before older ones. | Ids made only of digits are never generated. |
| Fit to window left no space around the diagram, because React Flow rounded a small padding number down to zero. | The padding is given as a percentage instead. |
| Dropping a file anywhere in the window replaced the app with the file. | The window ignores dropped files, and only the home screen opens them. |
| Lines drawn across a diagram crossed each other and ran through boxes, and some ended at a box corner, after boxes were arranged or moved. | The layout was measured first with a baseline script. Line ends, bends and distances are then chosen by a search that avoids boxes and other lines, and the limits are lowered as the counts fall. |
| A change to Arrange or Distribute could move boxes the user had not picked, or undo a line end placed by hand. | Boxes not picked never move, picked boxes keep 40 units from them, and only ends the app placed itself are cleared when arranging. |
| Dragging a box in a large diagram was slow, because every line was planned again on every step. | Only lines that changed are redrawn, and a drag step that leaves every box where it was is skipped. |
| After Tidy, one line ran along the edge of a box it did not join, and a line name sat on a box. | Running along an edge now costs almost as much as going through a box, names keep a small gap from boxes, and the limits are checked on random diagrams and a real project. |
| An end-to-end check failed about half the time. | The check clicked a button outside the visible canvas. It now brings the diagram into view first, and the check itself is unchanged. |
| The database module is a native file that cannot run from inside the app's packed archive. | It is unpacked next to the archive, and only the Windows build of it is shipped. |

## 9. Lessons Learned

- Settle the core data model before building on it. Storing each element once made every later diagram type easier to add, and changing that later would have meant rewriting most of them.
- Design for failure from the start. Holding changes after a failed write was added once the app already worked, and it touched how every change is saved.
- Plan short rounds of real use alongside automated tests. Using the app for real work found problems the tests did not, such as typing going in front of a new name.
- Use unit tests for logic and end-to-end tests for whole tasks. End-to-end tests catch what matters most to users, but they are slower and easier to break.
- Measure before changing behaviour that is hard to judge by eye. Counting problems in drawn diagrams showed which changes helped, and stopped a fix in one place from quietly making another worse.
- Keep manual editing first-class. Every automatic step, such as Arrange or line routing, leaves what the user placed by hand where it is.
- Treat a flaky test as a question, not noise. The failing check was a real fault in the test, found by logging what was on screen when it failed, and fixing it did not need the check to be loosened.
- Ship the update mechanism in the first release. Version 0.1.0 had none, so moving from it needs a manual install.

## 10. Future Improvements

- **Home Screen**
  - Pin favourite projects to the top of the recent list.
  - Start a new project from a template.
- **Diagrams**
  - Store which system boundary each use case belongs to, so Arrange can keep that when there are several boundaries.
  - Tidy only the picked boxes, and use case diagrams.
  - Choose box positions by how their lines connect, so fewer lines cross and bend.
  - Run Tidy in a background thread so very large diagrams are quicker.
  - Allow boxes inside boxes.
- **Navigation**
  - Add a clearer way back to the home screen from an open project.
- **Release**
  - Test a full automatic update when the next version is released.
  - Sign the installer so Windows does not warn on first run.
