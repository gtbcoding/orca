import { createRequire } from 'node:module'
import type { DatabaseSync } from 'node:sqlite'

type NodeSqlite = { DatabaseSync: typeof DatabaseSync }

const load = createRequire(import.meta.url)

function openMemoryDatabase(): DatabaseSync {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a Bun builtin.
  const { DatabaseSync } = load('node:sqlite') as NodeSqlite
  return new DatabaseSync(':memory:')
}

/** Runs the SQL features chats and search need, for build and packaging smoke tests. */
export function probeSqlite(): string {
  const db = openMemoryDatabase()
  try {
    db.exec("CREATE VIRTUAL TABLE probe USING fts5(content); INSERT INTO probe VALUES ('orca')")
    return JSON.stringify(
      db
        .prepare(
          `SELECT sqlite_version() AS version, octet_length('é') AS octets,
            (SELECT count(*) FROM jsonb_each('[1,2]')) AS jsonRows,
            (SELECT count(*) FROM probe WHERE probe MATCH 'orca') AS matches`
        )
        .get()
    )
  } finally {
    db.close()
  }
}
