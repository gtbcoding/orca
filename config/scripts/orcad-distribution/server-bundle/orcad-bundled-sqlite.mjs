import { spawnSync } from 'node:child_process'

/** Returns the SQLite version the compiled server loads. */
export function verifyOrcadSqlite(orcadBinPath, { cwd, timeout }) {
  const probe = spawnSync(orcadBinPath, ['--orca-internal-child', 'sqlite-probe'], {
    cwd,
    encoding: 'utf8',
    timeout
  })
  const sqlite = probe.status === 0 ? JSON.parse(probe.stdout) : null
  if (sqlite?.matches !== 1) {
    throw new Error(
      `SQLite probe failed: status=${probe.status} stdout=${probe.stdout} stderr=${probe.stderr}`
    )
  }
  return sqlite.version
}
