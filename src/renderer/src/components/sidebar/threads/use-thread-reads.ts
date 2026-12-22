import { useCallback, useMemo, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { ThreadReads } from './thread-unread'

export function useThreadReads(since: number): ThreadReads {
  const acknowledgedAgentsByPaneKey = useAppStoreKey('acknowledgedAgentsByPaneKey')
  const manuallyUnreadTurnsByPaneKey = useAppStoreKey('manuallyUnreadTurnsByPaneKey')
  return useMemo(
    () => ({ acknowledgedAgentsByPaneKey, manuallyUnreadTurnsByPaneKey, since }),
    [acknowledgedAgentsByPaneKey, manuallyUnreadTurnsByPaneKey, since]
  )
}

/** The row the user reads stays under the unread filter until they go to another chat or filter. */
export function useKeptUnreadRow(
  filtering: boolean,
  rows: readonly { key: string; unread?: boolean }[],
  selectedKey: string | undefined
) {
  // `front` once its chat is the one on screen: opening one takes a moment.
  const [kept, setKept] = useState<{ key: string; front: boolean } | null>(null)
  if (filtering && selectedKey !== undefined && kept?.key === selectedKey) {
    if (!kept.front) {
      setKept({ key: selectedKey, front: true })
    }
  } else if (filtering && kept?.front !== false) {
    if (selectedKey !== undefined && rows.some((row) => row.key === selectedKey && row.unread)) {
      setKept({ key: selectedKey, front: true })
    } else if (kept) {
      setKept(null)
    }
  }
  const keepRow = useCallback(
    (key: string) => {
      if (filtering) {
        setKept({ key, front: false })
      }
    },
    [filtering]
  )
  const dropRow = useCallback(() => setKept(null), [])
  return { kept: kept?.key, keepRow, dropRow }
}
