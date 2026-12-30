// Ownership classification for Orca-written per-chat session files inside agent homes.

import { isAbsolute, resolve } from 'node:path'
import {
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  SHARED_TOOL_PROCESS_BOT_FIELD,
  SHARED_TOOL_PROCESS_VISUALS_PROMPT_FIELD
} from '#shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { readNodeFileWithinLimit } from '#shared/file-content/node-bounded-file-reader'

const MAX_SESSION_FILE_BYTES = 64 * 1024
const CLOSED_BOT_MARK_MS = 7 * 86_400_000

export const normalizeHomePath = (p: string, platform: NodeJS.Platform): string =>
  platform === 'win32' ? resolve(p).toLowerCase() : resolve(p)

async function readRegularFileBounded(
  filePath: string
): Promise<{ text: string; mtimeMs: number } | null> {
  try {
    const { buffer, stats } = await readNodeFileWithinLimit(filePath, MAX_SESSION_FILE_BYTES - 1, {
      noFollow: true
    })
    return buffer.length > 0 ? { text: buffer.toString('utf8'), mtimeMs: stats.mtimeMs } : null
  } catch {
    return null
  }
}

function parseOrcaSessionObject(text: string): Record<string, string | null> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null
    }
    const out: Record<string, string | null> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (
        (k !== SHARED_TOOL_PROCESS_BOT_FIELD &&
          k !== SHARED_TOOL_PROCESS_VISUALS_PROMPT_FIELD &&
          !k.startsWith('ORCA_')) ||
        (typeof v !== 'string' && v !== null)
      ) {
        return null
      }
      out[k] = v
    }
    return Object.keys(out).length > 0 ? out : null
  } catch {
    return null
  }
}

export async function isRemovableOrcaSessionFile(
  filePath: string,
  stateDirectory: string,
  platform: NodeJS.Platform,
  isTokenLive: (token: string) => boolean,
  nowMs: number
): Promise<boolean> {
  const file = await readRegularFileBounded(filePath)
  const record = file ? parseOrcaSessionObject(file.text) : null
  if (!file || !record) {
    return false
  }
  // Any bot session file (closed stub or crash leftover) keeps its 7-day refusal window.
  if (
    record[SHARED_TOOL_PROCESS_BOT_FIELD] === '1' &&
    (nowMs - file.mtimeMs < CLOSED_BOT_MARK_MS || Object.keys(record).length === 1)
  ) {
    return nowMs - file.mtimeMs >= CLOSED_BOT_MARK_MS
  }
  const fileUserData = record.ORCA_USER_DATA_PATH
  const rawToken = record[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV]
  return (
    typeof fileUserData === 'string' &&
    fileUserData.trim().length > 0 &&
    isAbsolute(fileUserData) &&
    normalizeHomePath(fileUserData, platform) === normalizeHomePath(stateDirectory, platform) &&
    typeof rawToken === 'string' &&
    rawToken.trim().length > 0 &&
    !isTokenLive(rawToken.trim())
  )
}
