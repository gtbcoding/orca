import { translateMain } from '../i18n/main-i18n'
import {
  NodeFileNotRegularError,
  NodeFileReadTooLargeError,
  readNodeFileWithinLimit
} from '#shared/file-content/node-bounded-file-reader'

// Bound config reads to avoid loading arbitrarily large files into main.
export const MAX_CONFIG_BYTES = 1_000_000

export type ConfigFileRead =
  | { ok: true; content: string }
  | { ok: false; error: string; missing?: boolean }

export async function readConfigFile(configPath: string): Promise<ConfigFileRead> {
  try {
    // Picked paths can be devices or FIFOs whose zero size would slip past the byte limit.
    const { buffer } = await readNodeFileWithinLimit(configPath, MAX_CONFIG_BYTES, {
      regularFileOnly: true
    })
    return { ok: true, content: buffer.toString('utf8') }
  } catch (err) {
    if (err instanceof NodeFileNotRegularError) {
      return {
        ok: false,
        error: translateMain(
          'settings.terminalImport.errors.notRegularFile',
          'Config path is not a regular file.'
        )
      }
    }
    if (err instanceof NodeFileReadTooLargeError) {
      return {
        ok: false,
        error: translateMain(
          'settings.terminalImport.errors.fileTooLarge',
          'Config file is too large to import ({{size}} bytes, limit {{limit}}).',
          { size: err.observedBytes, limit: MAX_CONFIG_BYTES }
        )
      }
    }
    const message =
      err instanceof Error
        ? err.message
        : translateMain(
            'settings.terminalImport.errors.readFileFallback',
            'Could not read config file'
          )
    const missing = err instanceof Error && 'code' in err && err.code === 'ENOENT'
    return {
      ok: false,
      error: translateMain(
        'settings.terminalImport.errors.readFailed',
        'Could not read config: {{message}}',
        { message }
      ),
      ...(missing ? { missing } : {})
    }
  }
}
