import { stat } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { join } from 'node:path'
import { readNodeFileWithinLimit } from '#shared/file-content/node-bounded-file-reader'

// Mirrored networking needs Windows 11 22H2; older builds run NAT whatever .wslconfig says.
const MIRRORED_MIN_WINDOWS_BUILD = 22_621

let cached: { path: string; mtimeMs: number; size: number; mirrored: boolean } | null = null

/** Whether .wslconfig text selects mirrored networking; [wsl2] wins over the older [experimental]. */
export function wslConfigSelectsMirroredNetworking(text: string): boolean {
  const modes = new Map<string, string>()
  let section = ''
  // trim() also drops the byte-order mark Notepad writes before the first section.
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    const header = /^\[([^\]]+)\]$/.exec(line)
    if (header) {
      section = header[1].trim().toLowerCase()
      continue
    }
    const match = /^networkingmode\s*=\s*"?([A-Za-z]+)"?$/i.exec(line)
    if (match && (section === 'wsl2' || section === 'experimental')) {
      modes.set(section, match[1].toLowerCase())
    }
  }
  return (modes.get('wsl2') ?? modes.get('experimental')) === 'mirrored'
}

/** Mirrored mode from .wslconfig alone (no wsl.exe, no boot); a missing or unreadable file is NAT, the default. */
const MAX_WSL_CONFIG_BYTES = 1024 * 1024

export async function readWslMirroredNetworking(
  configPath = join(process.env.USERPROFILE || homedir(), '.wslconfig'),
  windowsRelease = release()
): Promise<boolean> {
  if (Number(windowsRelease.split('.')[2]) < MIRRORED_MIN_WINDOWS_BUILD) {
    return false
  }
  try {
    const info = await stat(configPath)
    if (
      cached?.path === configPath &&
      cached.mtimeMs === info.mtimeMs &&
      cached.size === info.size
    ) {
      return cached.mirrored
    }
    const { buffer, stats } = await readNodeFileWithinLimit(configPath, MAX_WSL_CONFIG_BYTES)
    const mirrored = wslConfigSelectsMirroredNetworking(buffer.toString('utf8'))
    cached = { path: configPath, mtimeMs: stats.mtimeMs, size: stats.size, mirrored }
    return mirrored
  } catch {
    return false
  }
}
