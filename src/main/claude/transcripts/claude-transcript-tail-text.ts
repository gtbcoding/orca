import type { FileHandle } from 'node:fs/promises'
import { openLocalRegularFile } from '../../filesystem/local-file-io/local-regular-file-read'

/** The last `maxBytes` of a transcript as text; null unless the path is a regular file, since a
 *  FIFO or device would never finish a read. Its first line may be cut. */
export async function readClaudeTranscriptTailText(
  transcriptPath: string,
  maxBytes: number
): Promise<string | null> {
  let file: FileHandle | null = null
  try {
    const opened = await openLocalRegularFile(transcriptPath)
    const { stats } = opened
    file = opened.handle
    const length = Math.min(stats.size, maxBytes)
    const { buffer, bytesRead } = await file.read(
      Buffer.alloc(length),
      0,
      length,
      stats.size - length
    )
    return buffer.subarray(0, bytesRead).toString('utf8')
  } catch {
    return null
  } finally {
    await file?.close().catch(() => {})
  }
}
