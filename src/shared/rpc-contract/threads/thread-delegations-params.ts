import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const THREAD_DELEGATIONS_MAX_IDS = 2000

/** Orca session ids, or pane keys for terminal agents. */
export const ThreadDelegationsRead = lazyZodSchema(() =>
  z.object({
    ids: z.array(z.string().min(1).max(512)).max(THREAD_DELEGATIONS_MAX_IDS),
    /** Also tell of every chat below these, whether or not `ids` names it. */
    below: z.array(z.string().min(1).max(512)).max(THREAD_DELEGATIONS_MAX_IDS).optional()
  })
)
