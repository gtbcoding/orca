// Shared test key helpers for the Cloudflare de-risk tools. Test keys only.
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { exportJWK, generateKeyPair, type JWK } from 'jose'

export type SpikeKeys = {
  privateJwk: JWK
  publicJwk: JWK
  phoneToken: string
  phoneTokenHash: string
}
const KEYS_PATH = new URL('./.keys.json', import.meta.url) // gitignored

export async function loadOrCreateKeys(): Promise<SpikeKeys> {
  try {
    return JSON.parse(readFileSync(KEYS_PATH, 'utf8')) as SpikeKeys
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error
    }
  }
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true })
  const phoneToken = randomBytes(32).toString('base64url')
  const keys: SpikeKeys = {
    privateJwk: { ...(await exportJWK(privateKey)), kid: 'spike', alg: 'ES256' },
    publicJwk: { ...(await exportJWK(publicKey)), kid: 'spike', alg: 'ES256', use: 'sig' },
    phoneToken,
    phoneTokenHash: createHash('sha256').update(phoneToken).digest('base64url')
  }
  writeFileSync(KEYS_PATH, JSON.stringify(keys, null, 2), { flag: 'wx', mode: 0o600 })
  return keys
}

export const jwksOf = (keys: SpikeKeys) => JSON.stringify({ keys: [keys.publicJwk] })
