import { stripUnsafeDisplayCharacters } from '#shared/text/display-text-safety'
import { readNodeFileWithinLimit } from '#shared/file-content/node-bounded-file-reader'

const MAX_PLUGIN_METADATA_BYTES = 4 * 1024 * 1024

export function safePluginLabel(packageName: string): string {
  const safeLabel = stripUnsafeDisplayCharacters(packageName).slice(0, 80)
  return safeLabel || 'plugin'
}

/** A plugin's metadata file, or null when it is missing, not a file, too large or unreadable. */
export async function readPluginMetadataFile(
  pathValue: string,
  signal?: AbortSignal,
  maxBytes = MAX_PLUGIN_METADATA_BYTES
): Promise<string | null> {
  try {
    const options = { regularFileOnly: true, signal }
    return (await readNodeFileWithinLimit(pathValue, maxBytes, options)).buffer.toString('utf8')
  } catch {
    signal?.throwIfAborted()
    return null
  }
}
