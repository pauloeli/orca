import { useEffect, useState } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { ThreadDelegations } from '../../../../../shared/threads/chat-delegation'
import { THREAD_DELEGATIONS_MAX_IDS } from '../../../../../shared/rpc-contract/threads/thread-delegations-params'

const none: ThreadDelegations = { parents: {}, chats: {} }
const REFRESH_MS = 60_000

/** The same, read now, along with every chat below `tops`. */
export const readDelegationsBelow = (tops: readonly string[], ids: readonly string[]) =>
  callRuntimeRpc<ThreadDelegations>(
    { kind: 'local' },
    'threads.delegations',
    { ids: [...new Set([...tops, ...ids])].slice(0, THREAD_DELEGATIONS_MAX_IDS), below: [...tops] },
    { suppressFeatureInteraction: true }
  )

/** Who handed work to these chats on this computer; `revision` moves when one takes a new turn. */
export function useThreadDelegations(ids: readonly string[], revision: string): ThreadDelegations {
  const [delegations, setDelegations] = useState(none)
  const minute = useNow(REFRESH_MS, ids.length > 0)
  const key = JSON.stringify(ids.toSorted().slice(0, THREAD_DELEGATIONS_MAX_IDS))
  useEffect(() => {
    let disposed = false
    void callRuntimeRpc<ThreadDelegations>(
      { kind: 'local' },
      'threads.delegations',
      { ids: JSON.parse(key) },
      { suppressFeatureInteraction: true }
    )
      .then((next) => {
        if (!disposed) {
          setDelegations((previous) =>
            JSON.stringify(previous) === JSON.stringify(next) ? previous : next
          )
        }
      })
      // A runtime from before delegations were recorded has none to tell; the list stays flat.
      .catch(() => undefined)
    return () => {
      disposed = true
    }
  }, [key, revision, minute])
  return delegations
}
