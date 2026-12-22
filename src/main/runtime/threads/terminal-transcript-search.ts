import { stat } from 'node:fs/promises'
import { BoundedMap } from '../../../shared/collections/bounded-map'
import { nativeChatFindSource } from '../../../shared/native-chat/find/native-chat-find-text'
import { threadSearchExcerpt, type ThreadSearchChat } from '../../../shared/threads/thread-search'
import { resolveSessionFilePath } from '../../native-chat/session-file-resolver'
import { readNativeChatTranscript } from '../../native-chat/transcript-reader'

type TerminalSource = Extract<ThreadSearchChat['source'], { kind: 'terminal' }>

// A typing burst reads the same files; only what people read is kept, never tool output.
const texts = new BoundedMap<string, string[]>({
  maxEntries: 500,
  maxBytes: 32 * 2 ** 20,
  sizeOf: (lines, key) => 2 * lines.reduce((sum, line) => sum + line.length, key.length)
})

async function transcriptTexts({ agent, providerSessionId, cwd }: TerminalSource) {
  const file = await resolveSessionFilePath(agent, providerSessionId, {
    ...(cwd ? { cwd } : {}),
    includeCompressedCodex: true
  }).catch(() => null)
  const version = file ? await stat(file).catch(() => null) : null
  const key = version && `${agent}:${file}:${version.mtimeMs}:${version.size}`
  const known = key && texts.get(key)
  if (known) {
    return known
  }
  const read = await readNativeChatTranscript(agent, providerSessionId, {
    ...(cwd ? { cwd } : {}),
    ...(file ? { filePath: file } : {})
  })
  if ('error' in read) {
    throw new Error(read.error)
  }
  const lines = read.messages.flatMap((message) => nativeChatFindSource(message) ?? [])
  if (key) {
    texts.set(key, lines)
  }
  return lines
}

/** The newest message of a terminal agent's saved transcript that holds the phrase. */
export async function searchTerminalTranscript(
  source: TerminalSource,
  phrase: string
): Promise<string | null> {
  const lines = await transcriptTexts(source)
  for (const line of lines.toReversed()) {
    const excerpt = threadSearchExcerpt(line, phrase)
    if (excerpt !== null) {
      return excerpt
    }
  }
  return null
}
