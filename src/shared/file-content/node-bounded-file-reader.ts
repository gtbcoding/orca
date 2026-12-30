import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  statSync,
  type Stats
} from 'node:fs'
import { lstat, open, stat, type FileHandle } from 'node:fs/promises'
import { hasErrorCode } from '../errors/errno-code'
import { formatFileSize } from '../text/format-bytes'

const MIN_GROWTH_BYTES = 64 * 1024

export class NodeFileReadTooLargeError extends Error {
  constructor(
    readonly observedBytes: number,
    readonly maxBytes: number
  ) {
    super(
      `File too large: ${formatFileSize(observedBytes)} exceeds ${formatFileSize(maxBytes)} limit`
    )
    this.name = 'NodeFileReadTooLargeError'
  }
}

export class NodeFileNotRegularError extends Error {
  constructor() {
    super('Expected a regular file')
    this.name = 'NodeFileNotRegularError'
  }
}

export type BoundedNodeFileRead = {
  buffer: Buffer
  stats: Stats
}

type NodeFileReadOptions = {
  beforeOpen?: () => void
  regularFileOnly?: boolean
  /** Regular files only, and never through a link in the last part of the path. */
  noFollow?: boolean
  /** The caller's own stat (lstat with `noFollow`) of the path, so it isn't looked up twice. */
  pathStats?: Stats
  signal?: AbortSignal
  window?: { offset: number; length?: number }
}

function validateSize(size: number, maxBytes: number): void {
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error('File has an invalid byte size')
  }
  if (size > maxBytes) {
    throw new NodeFileReadTooLargeError(size, maxBytes)
  }
}

type NodeFileOpenOptions = Pick<NodeFileReadOptions, 'regularFileOnly' | 'noFollow' | 'pathStats'>

// Nonblocking open fences replacement with a FIFO after the path check.
function openFlags({ regularFileOnly, noFollow }: NodeFileOpenOptions): string | number {
  if (!regularFileOnly && !noFollow) {
    return 'r'
  }
  return process.platform === 'win32'
    ? constants.O_RDONLY
    : constants.O_RDONLY | constants.O_NONBLOCK | (noFollow ? constants.O_NOFOLLOW : 0)
}

function assertRegular(stats: Stats): void {
  if (!stats.isFile()) {
    throw new NodeFileNotRegularError()
  }
}

// Windows has no O_NOFOLLOW; a link swapped in after the path check opens a different file.
function assertNotSwapped(path: Stats | null, opened: Stats, options: NodeFileOpenOptions): void {
  if (
    process.platform === 'win32' &&
    options.noFollow &&
    path &&
    path.ino !== 0 &&
    opened.ino !== 0 &&
    path.ino !== opened.ino
  ) {
    throw new NodeFileNotRegularError()
  }
}

function openFailure(error: unknown, noFollow: boolean | undefined): unknown {
  return noFollow && hasErrorCode(error, 'ELOOP') ? new NodeFileNotRegularError() : error
}

export async function readNodeFileWithinLimit(
  filePath: string,
  maxBytes: number,
  options: NodeFileReadOptions = {}
): Promise<BoundedNodeFileRead> {
  options.signal?.throwIfAborted()
  let before: Stats | null = null
  if (options.regularFileOnly || options.noFollow) {
    before = options.pathStats ?? (await (options.noFollow ? lstat : stat)(filePath))
    assertRegular(before)
  }
  options.signal?.throwIfAborted()
  options.beforeOpen?.()
  const handle = await open(filePath, openFlags(options)).catch((error: unknown) => {
    throw openFailure(error, options.noFollow)
  })
  try {
    const read = await readNodeFileHandleWithinLimit(handle, maxBytes, options)
    assertNotSwapped(before, read.stats, options)
    return read
  } finally {
    await handle.close()
  }
}

export async function readNodeFileHandleWithinLimit(
  handle: FileHandle,
  maxBytes: number,
  options: NodeFileReadOptions = {}
): Promise<BoundedNodeFileRead> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('File read limit must be a non-negative safe integer')
  }

  options.signal?.throwIfAborted()
  const stats = await handle.stat()
  options.signal?.throwIfAborted()
  if (options.regularFileOnly || options.noFollow) {
    assertRegular(stats)
  }
  if (options.window) {
    validateSize(stats.size, Number.MAX_SAFE_INTEGER)
    const { offset, length = stats.size - options.window.offset } = options.window
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(length) ||
      length < 0
    ) {
      throw new RangeError('File read window must contain non-negative safe integers')
    }
    validateSize(length, maxBytes)
    if (offset > stats.size || length > stats.size - offset) {
      throw new Error('File is smaller than the requested window')
    }
    const buffer = Buffer.allocUnsafe(length)
    let read = 0
    while (read < length) {
      options.signal?.throwIfAborted()
      const { bytesRead } = await handle.read(buffer, read, length - read, offset + read)
      options.signal?.throwIfAborted()
      if (bytesRead === 0) {
        throw new Error('File is smaller than the requested window')
      }
      read += bytesRead
    }
    return { buffer, stats }
  }
  validateSize(stats.size, maxBytes)

  // Sysctl files report zero size and may return EOF after a partial first read.
  let buffer = Buffer.allocUnsafe(stats.size || Math.min(MIN_GROWTH_BYTES, maxBytes))
  let offset = 0
  while (true) {
    options.signal?.throwIfAborted()
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset)
      options.signal?.throwIfAborted()
      if (bytesRead === 0) {
        return { buffer: buffer.subarray(0, offset), stats }
      }
      offset += bytesRead
    }

    const probe = Buffer.allocUnsafe(1)
    const { bytesRead } = await handle.read(probe, 0, 1, offset)
    options.signal?.throwIfAborted()
    if (bytesRead === 0) {
      return { buffer: buffer.subarray(0, offset), stats }
    }
    if (offset >= maxBytes) {
      throw new NodeFileReadTooLargeError(offset + bytesRead, maxBytes)
    }

    // Why: ordinary readFile includes concurrent growth, so retain that behavior while capacity stays bounded.
    const nextCapacity = Math.min(
      maxBytes,
      Math.max(MIN_GROWTH_BYTES, buffer.length * 2, offset + bytesRead)
    )
    const expanded = Buffer.allocUnsafe(nextCapacity)
    buffer.copy(expanded, 0, 0, offset)
    expanded[offset] = probe[0]!
    buffer = expanded
    offset += bytesRead
  }
}

export function readNodeFileSyncWithinLimit(
  filePath: string,
  maxBytes: number,
  options: NodeFileOpenOptions = {}
): BoundedNodeFileRead {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('File read limit must be a non-negative safe integer')
  }

  let before: Stats | null = null
  if (options.regularFileOnly || options.noFollow) {
    before = options.pathStats ?? (options.noFollow ? lstatSync : statSync)(filePath)
    assertRegular(before)
  }
  let descriptor: number
  try {
    descriptor = openSync(filePath, openFlags(options))
  } catch (error) {
    throw openFailure(error, options.noFollow)
  }
  try {
    const stats = fstatSync(descriptor)
    assertNotSwapped(before, stats, options)
    if (options.regularFileOnly || options.noFollow) {
      assertRegular(stats)
    }
    validateSize(stats.size, maxBytes)

    // Sysctl files report zero size and may return EOF after a partial first read.
    let buffer = Buffer.allocUnsafe(stats.size || Math.min(MIN_GROWTH_BYTES, maxBytes))
    let offset = 0
    while (true) {
      while (offset < buffer.length) {
        const bytesRead = readSync(descriptor, buffer, offset, buffer.length - offset, offset)
        if (bytesRead === 0) {
          return { buffer: buffer.subarray(0, offset), stats }
        }
        offset += bytesRead
      }

      const probe = Buffer.allocUnsafe(1)
      const bytesRead = readSync(descriptor, probe, 0, 1, offset)
      if (bytesRead === 0) {
        return { buffer: buffer.subarray(0, offset), stats }
      }
      if (offset >= maxBytes) {
        throw new NodeFileReadTooLargeError(offset + bytesRead, maxBytes)
      }

      const nextCapacity = Math.min(
        maxBytes,
        Math.max(MIN_GROWTH_BYTES, buffer.length * 2, offset + bytesRead)
      )
      const expanded = Buffer.allocUnsafe(nextCapacity)
      buffer.copy(expanded, 0, 0, offset)
      expanded[offset] = probe[0]!
      buffer = expanded
      offset += bytesRead
    }
  } finally {
    closeSync(descriptor)
  }
}
