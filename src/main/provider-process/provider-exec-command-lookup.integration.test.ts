import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, expect, it } from 'vitest'

const SOURCE = resolve(__dirname, '../../../native/provider-exec/provider-exec.c')
let dir = ''

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

// execvp reads an empty or relative PATH entry as a folder under the current one: the repository.
it.runIf(process.platform === 'linux')(
  'never runs a command planted in the folder it starts in',
  async () => {
    dir = await mkdtemp(join(tmpdir(), 'provider-exec-lookup-'))
    const binary = join(dir, 'orca-provider-exec')
    execFileSync('cc', ['-std=c11', '-O2', SOURCE, '-o', binary])
    const [repo, installed] = [join(dir, 'repo'), join(dir, 'installed')]
    for (const [folder, says] of [
      [repo, 'planted'],
      [installed, 'installed']
    ]) {
      await mkdir(folder)
      await writeFile(join(folder, 'some-cli'), `#!/bin/sh\necho ${says} "$1"\n`, { mode: 0o755 })
    }
    const run = (path: string) =>
      spawnSync(binary, ['--exec-without-inherited-fds', '--', 'some-cli', 'a b'], {
        cwd: repo,
        env: { PATH: path },
        encoding: 'utf8'
      })

    for (const entry of ['', '.', '../repo']) {
      expect(run(`${entry}:${installed}`).stdout).toBe('installed a b\n')
      expect(run(entry).status).toBe(127)
    }
  }
)
