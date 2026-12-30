import { join } from 'node:path'
import { MAX_HASHED_CONFIG_BYTES } from '../native-chat/agent-model-catalog/agent-model-catalog-input-stamp'
import { readNodeFileWithinLimit } from '#shared/file-content/node-bounded-file-reader'

/** Providers with a credential Pi's /login saved in auth.json, sorted; [] when it is missing or unreadable. */
export async function piStoredCredentialProviders(accountDir: string): Promise<string[]> {
  try {
    const authPath = join(accountDir, 'auth.json')
    const { buffer } = await readNodeFileWithinLimit(authPath, MAX_HASHED_CONFIG_BYTES)
    const auth: unknown = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''))
    return auth && typeof auth === 'object' ? Object.keys(auth).sort() : []
  } catch {
    return []
  }
}
