import { realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  pluginHostCallFindings,
  type PluginCodeRead,
  type PluginHostCallFindings
} from '#shared/plugins/authoring/plugin-host-call-checks'
import type { PluginManifest } from '#shared/plugins/manifest/plugin-manifest'
import { isInsidePluginRoot } from './plugin-contained-artifact'
import {
  NodeFileNotRegularError,
  NodeFileReadTooLargeError,
  readNodeFileWithinLimit
} from '#shared/file-content/node-bounded-file-reader'

/** Reads a plugin file for the host-call scan: by its real path, and never past `maxBytes`. */
async function readPluginCode(
  root: string,
  rootReal: string,
  manifestPath: string,
  maxBytes: number
): Promise<PluginCodeRead> {
  let real: string
  try {
    real = await realpath(resolve(root, ...manifestPath.split('/')))
  } catch {
    // Why null: the scan probes import suffixes, so most misses are expected.
    return null
  }
  if (!isInsidePluginRoot(rootReal, real)) {
    return { skipped: 'a symlink takes it outside the plugin' }
  }
  try {
    // `real` has no links left, so one here now could lead outside the plugin.
    const { buffer } = await readNodeFileWithinLimit(real, maxBytes, { noFollow: true })
    return { text: buffer.toString('utf8') }
  } catch (error) {
    if (error instanceof NodeFileNotRegularError) {
      return null
    }
    if (error instanceof NodeFileReadTooLargeError) {
      return { skipped: `larger than ${maxBytes} bytes` }
    }
    throw error
  }
}

/** The host-call findings `orca plugin validate` and `pnpm validate:plugin` report for a folder. */
export async function validatePluginHostCalls(
  root: string,
  manifest: PluginManifest
): Promise<PluginHostCallFindings> {
  const rootReal = await realpath(resolve(root))
  return pluginHostCallFindings(manifest, (path, maxBytes) =>
    readPluginCode(root, rootReal, path, maxBytes)
  )
}
