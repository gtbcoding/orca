import { join } from 'node:path'
import { readNodeFileWithinLimit } from '#shared/file-content/node-bounded-file-reader'

export const BINDING_FILE_NAME = 'browser-route-partition-bindings.json'
export const PENDING_DELETES_FILE_NAME = 'browser-route-partition-pending-deletes.json'

// Both files remain after the last removal. Only parse small, potentially empty files at boot.
async function hasEntries(path: string): Promise<boolean> {
  try {
    const { buffer } = await readNodeFileWithinLimit(path, 64)
    const data: unknown = JSON.parse(buffer.toString('utf8'))
    if (Array.isArray(data)) {
      return data.length > 0
    }
    if (
      data &&
      typeof data === 'object' &&
      'bindings' in data &&
      data.bindings &&
      typeof data.bindings === 'object'
    ) {
      return Object.keys(data.bindings).length > 0
    }
    return true
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
  }
}

export async function hasBrowserRoutePartitionMaintenance(
  profileDirectory: string
): Promise<boolean> {
  const files = [BINDING_FILE_NAME, PENDING_DELETES_FILE_NAME]
  return (await Promise.all(files.map((file) => hasEntries(join(profileDirectory, file))))).some(
    Boolean
  )
}
