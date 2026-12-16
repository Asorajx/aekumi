import fs from 'node:fs'
import os from 'node:os'
import Database from 'better-sqlite3'
import { lockText } from '../shared/lock'
import { Bar, DiagramLine, Element, Fragment, Message, Relationship, Task } from '../shared/schema'
import type { Diagram, DiagramType, Op, Snapshot } from '../shared/schema'


/* =========================
   Lock file
   ========================= */

const lockPath = (file: string) => `${file}.lock`

// Returns who holds the lock, or null when free.
export const readLock = (file: string) => (fs.existsSync(lockPath(file)) ? fs.readFileSync(lockPath(file), 'utf8') : null)

export const writeLock = (file: string) => fs.writeFileSync(lockPath(file), lockText(os.hostname(), process.pid))

export const releaseLock = (file: string) => fs.rmSync(lockPath(file), { force: true })


/* =========================
   Open and create
   ========================= */

const SCHEMA_VERSION = 9

const TASK_SCHEMA = `
  CREATE TABLE task (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL, position REAL NOT NULL
  );
  CREATE TABLE task_element (
    task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
    element_id TEXT NOT NULL REFERENCES element(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, element_id)
  );
`

// How each diagram draws a relationship: where the line leaves each box, how it bends, and how it looks.
const LINE_SCHEMA = `
  CREATE TABLE diagram_relationship (
    diagram_id TEXT NOT NULL REFERENCES diagram(id) ON DELETE CASCADE,
    relationship_id TEXT NOT NULL REFERENCES relationship(id) ON DELETE CASCADE,
    properties TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (diagram_id, relationship_id)
  );
`

// Version 8 is the first version that is supported. A project made before it is refused. Each entry upgrades a project to that
// version, and a new project gets the latest schema directly.
const FIRST_VERSION = 8
const MIGRATIONS: Record<number, string | ((db: Database.Database) => void)> = {
  // Boxes of a diagram that share a group are picked and moved together.
  9: 'ALTER TABLE diagram_node ADD COLUMN group_id TEXT',
}

const SCHEMA = `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE element (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    parent_id TEXT REFERENCES element(id) ON DELETE SET NULL, properties TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE relationship (
    id TEXT PRIMARY KEY, type TEXT NOT NULL,
    from_id TEXT NOT NULL REFERENCES element(id) ON DELETE CASCADE,
    to_id TEXT NOT NULL REFERENCES element(id) ON DELETE CASCADE,
    properties TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE diagram (id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, source_id TEXT, dismissed TEXT NOT NULL DEFAULT '[]', messages TEXT NOT NULL DEFAULT '[]', bars TEXT NOT NULL DEFAULT '[]', fragments TEXT NOT NULL DEFAULT '[]');
  CREATE TABLE diagram_node (
    diagram_id TEXT NOT NULL REFERENCES diagram(id) ON DELETE CASCADE,
    element_id TEXT NOT NULL REFERENCES element(id) ON DELETE CASCADE,
    x REAL NOT NULL, y REAL NOT NULL, width REAL, height REAL, group_id TEXT,
    PRIMARY KEY (diagram_id, element_id)
  );
`

export function createProject(file: string) {
  if (fs.existsSync(file)) throw new Error('File already exists')
  const db = new Database(file)
  db.pragma('foreign_keys = ON')
  db.exec(SCHEMA + LINE_SCHEMA + TASK_SCHEMA)
  db.prepare('INSERT INTO meta VALUES (?, ?)').run('schema_version', String(SCHEMA_VERSION))
  db.prepare('INSERT INTO diagram (id, type, name) VALUES (?, ?, ?)').run('d1', 'class', 'Class diagram 1')
  return db
}

export function openProject(file: string) {
  const db = new Database(file, { fileMustExist: true })
  db.pragma('foreign_keys = ON')
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string } | undefined
  if (!row) throw new Error('Not an Aekumi project')
  const version = Number(row.value)
  if (version > SCHEMA_VERSION) {
    db.close()
    throw new Error('Project was made by a newer version')
  }
  if (version < FIRST_VERSION) {
    db.close()
    throw new Error('Project was made by a version from before the first release, which cannot open it')
  }

  if (version < SCHEMA_VERSION) {
    // Keep a copy of the old file first, in case the upgrade goes wrong.
    fs.copyFileSync(file, `${file}.v${version}.bak`)
    db.transaction(() => {
      for (let v = version + 1; v <= SCHEMA_VERSION; v++) {
        const migration = MIGRATIONS[v]
        if (typeof migration === 'string') db.exec(migration)
        else migration(db)
      }
      db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(String(SCHEMA_VERSION))
    })()
  }
  return db
}


/* =========================
   Read
   ========================= */

export function load(db: Database.Database, file: string, untitled = false): Snapshot {
  const elements = (db.prepare('SELECT * FROM element').all() as Record<string, string>[]).map((r) =>
    Element.parse({ id: r.id, type: r.type, name: r.name, description: r.description, parentId: r.parent_id, properties: JSON.parse(r.properties) }),
  )
  const relationships = (db.prepare('SELECT * FROM relationship').all() as Record<string, string>[]).map((r) =>
    Relationship.parse({ id: r.id, type: r.type, from: r.from_id, to: r.to_id, ...JSON.parse(r.properties) }),
  )
  const nodes = db.prepare('SELECT * FROM diagram_node ORDER BY rowid').all() as { diagram_id: string; element_id: string; x: number; y: number; width: number | null; height: number | null; group_id: string | null }[]
  const diagrams = (db.prepare('SELECT * FROM diagram').all() as { id: string; type: DiagramType; name: string; source_id: string | null; dismissed: string; messages: string; bars: string; fragments: string }[]).map(
    (d): Diagram => ({
      id: d.id,
      type: d.type,
      name: d.name,
      ...(d.source_id ? { sourceId: d.source_id } : {}),
      ...(JSON.parse(d.dismissed).length ? { dismissed: JSON.parse(d.dismissed) as string[] } : {}),
      ...(JSON.parse(d.messages).length ? { messages: Message.array().parse(JSON.parse(d.messages)) } : {}),
      ...(JSON.parse(d.bars).length ? { bars: Bar.array().parse(JSON.parse(d.bars)) } : {}),
      ...(JSON.parse(d.fragments).length ? { fragments: Fragment.array().parse(JSON.parse(d.fragments)) } : {}),
      nodes: nodes.filter((n) => n.diagram_id === d.id).map((n) => ({ elementId: n.element_id, x: n.x, y: n.y, ...(n.width === null ? {} : { width: n.width }), ...(n.height === null ? {} : { height: n.height }), ...(n.group_id === null ? {} : { groupId: n.group_id }) })),
    }),
  )
  const links = db.prepare('SELECT * FROM task_element ORDER BY rowid').all() as { task_id: string; element_id: string }[]
  const tasks = (db.prepare('SELECT * FROM task').all() as Record<string, string | number>[]).map((r) =>
    Task.parse({ ...r, elementIds: links.filter((l) => l.task_id === r.id).map((l) => l.element_id) }),
  )
  const lines = (db.prepare('SELECT * FROM diagram_relationship').all() as { diagram_id: string; relationship_id: string; properties: string }[]).map((r) =>
    DiagramLine.parse({ diagramId: r.diagram_id, relationshipId: r.relationship_id, ...JSON.parse(r.properties) }),
  )
  return { file, untitled, elements, relationships, diagrams, lines, tasks }
}


/* =========================
   Write
   ========================= */

export function apply(db: Database.Database, op: Op) {
  switch (op.t) {
    case 'element': {
      const e = Element.parse(op.element)
      db.prepare(
        `INSERT INTO element (id, type, name, description, parent_id, properties) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, parent_id = excluded.parent_id, properties = excluded.properties`,
      ).run(e.id, e.type, e.name, e.description, e.parentId, JSON.stringify(e.properties))
      break
    }
    case 'elementDelete':
      db.prepare('DELETE FROM element WHERE id = ?').run(op.id)
      break
    case 'relationship': {
      const r = Relationship.parse(op.relationship)
      // What a relationship means is its kind and its two ends. The text on it is kept in the properties.
      const { id, type, from, to, ...text } = r
      db.prepare('INSERT OR REPLACE INTO relationship (id, type, from_id, to_id, properties) VALUES (?, ?, ?, ?, ?)').run(id, type, from, to, JSON.stringify(text))
      break
    }
    case 'relationshipDelete':
      db.prepare('DELETE FROM relationship WHERE id = ?').run(op.id)
      break
    // Updates the row if it exists instead of replacing it, because replacing would also delete the diagram's nodes.
    case 'diagram':
      db.prepare(
        'INSERT INTO diagram (id, type, name, source_id, dismissed, messages, bars, fragments) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, source_id = excluded.source_id, dismissed = excluded.dismissed, messages = excluded.messages, bars = excluded.bars, fragments = excluded.fragments',
      ).run(op.diagram.id, op.diagram.type, op.diagram.name, op.diagram.sourceId ?? null, JSON.stringify(op.diagram.dismissed ?? []), JSON.stringify(op.diagram.messages ?? []), JSON.stringify(op.diagram.bars ?? []), JSON.stringify(op.diagram.fragments ?? []))
      break
    case 'task': {
      const t = Task.parse(op.task)
      db.prepare(
        `INSERT INTO task (id, title, description, status, position) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, description = excluded.description, status = excluded.status, position = excluded.position`,
      ).run(t.id, t.title, t.description, t.status, t.position)
      db.prepare('DELETE FROM task_element WHERE task_id = ?').run(t.id)
      for (const elementId of t.elementIds) db.prepare('INSERT INTO task_element VALUES (?, ?)').run(t.id, elementId)
      break
    }
    case 'taskDelete':
      db.prepare('DELETE FROM task WHERE id = ?').run(op.id)
      break
    case 'diagramDelete':
      db.prepare('DELETE FROM diagram WHERE id = ?').run(op.id)
      break
    case 'node':
      db.prepare(
        `INSERT INTO diagram_node (diagram_id, element_id, x, y, width, height, group_id) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(diagram_id, element_id) DO UPDATE SET x = excluded.x, y = excluded.y, width = excluded.width, height = excluded.height, group_id = excluded.group_id`,
      ).run(op.diagramId, op.node.elementId, op.node.x, op.node.y, op.node.width ?? null, op.node.height ?? null, op.node.groupId ?? null)
      break
    case 'nodeDelete':
      db.prepare('DELETE FROM diagram_node WHERE diagram_id = ? AND element_id = ?').run(op.diagramId, op.elementId)
      break
    case 'line': {
      const { diagramId, relationshipId, ...look } = DiagramLine.parse(op.line)
      db.prepare(
        `INSERT INTO diagram_relationship (diagram_id, relationship_id, properties) VALUES (?, ?, ?)
         ON CONFLICT(diagram_id, relationship_id) DO UPDATE SET properties = excluded.properties`,
      ).run(diagramId, relationshipId, JSON.stringify(look))
      break
    }
    case 'lineDelete':
      db.prepare('DELETE FROM diagram_relationship WHERE diagram_id = ? AND relationship_id = ?').run(op.diagramId, op.relationshipId)
      break
  }
}
