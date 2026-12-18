<img src="assets/icons/aekumi-symbol.svg" alt="" width="64">

# Aekumi

[![Release](https://img.shields.io/github/v/release/Asorajx/Aekumi)](https://github.com/Asorajx/Aekumi/releases/latest)
[![CI](https://github.com/Asorajx/Aekumi/actions/workflows/ci.yml/badge.svg)](https://github.com/Asorajx/Aekumi/actions/workflows/ci.yml)

Aekumi is a desktop app for designing software systems and planning the work to build them. It brings diagrams and a Scrumban board together on one shared model, so each part of a system is defined once and every diagram that shows it stays in step.

Each project is stored in a single file on your computer.

![A class diagram open in Aekumi](docs/images/aekumi.png)

## Features

- Class, architecture, use case, sequence and wireframe diagrams on one shared model
- A Scrumban board with tasks linked to the elements they build
- Editing directly on the diagram, with automatic arrangement and undo for every change
- Templates that turn a project into text for editing by hand or with an AI
- Export of diagrams as PNG, JPEG or SVG
- Crash recovery and automatic updates

## Download

Aekumi runs on Windows 10 and 11 (64-bit).

1. Download `Aekumi-Setup-<version>.exe` from the [latest release](https://github.com/Asorajx/Aekumi/releases/latest).
2. Run it and choose where to install.
3. New versions download by themselves. Restart the app when Settings shows **Restart to update**.

## Getting started

1. Choose **New project**. It opens with a class diagram.
2. Use **Add** > **Add class** to make two classes. Type a name for each, then drag one aside.
3. Point at one class and drag from an arrow onto the other to connect them.
4. Choose **Board** and click **+** in **Backlog** to add a task. **Link element** ties it to a class.
5. Press **Ctrl+S** to choose where the project is saved. After that, every change is saved automatically.

The [user manual](docs/USER_MANUAL.md) covers every feature.

## Running from source

You'll need Node.js 24 and npm. Open a terminal in the project folder, then install the dependencies and start the app:

```bash
npm install
npm run dev
```

Aekumi is built with Electron, React, TypeScript, React Flow and SQLite.

## Documentation

- [User manual](docs/USER_MANUAL.md)
- [Development](docs/DEVELOPMENT.md)
- [Testing](tests/TESTING.md)
- [Project report](docs/P07-aekumi.md)

## Feedback

Report a bug or suggest a feature on [GitHub Issues](https://github.com/Asorajx/Aekumi/issues).
