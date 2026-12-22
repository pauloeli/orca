import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const THREAD_SEARCH_MAX_CHATS = 2000

const id = lazyZodSchema(() => z.string().min(1).max(512))

export const ThreadSearch = lazyZodSchema(() =>
  z.object({
    query: z.string().max(500),
    chats: z
      .array(
        z.object({
          key: z.string().min(1).max(2048),
          ids: z.array(id).max(200),
          source: z.discriminatedUnion('kind', [
            z.object({ kind: z.literal('chat'), sessionId: id }),
            z.object({ kind: z.literal('room'), roomId: id }),
            z.object({
              kind: z.literal('terminal'),
              agent: z.string().min(1).max(64),
              providerSessionId: id,
              cwd: z.string().max(4096).optional()
            }),
            z.object({ kind: z.literal('unknown') })
          ])
        })
      )
      .max(THREAD_SEARCH_MAX_CHATS)
  })
)
