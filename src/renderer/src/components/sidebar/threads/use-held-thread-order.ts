import { useEffect, useState } from 'react'
import { reuseArrayIfEqual } from '../workspace-card/activity/worktree-agent-row-selectors'
import { useListEngaged } from '../worktree-list/listing/use-order-hold'

/** Statuses arrive after the rows do, so the order right after start is not the user's yet. */
const START_MS = 10_000

/**
 * The order rows keep while the user reads: another chat's update never moves them. It settles when the
 * user goes to another chat, filter or search, once the pointer has left the list.
 */
export function useHeldThreadOrder(place: string | null) {
  const engaged = useListEngaged('threads')
  const [starting, setStarting] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setStarting(false), START_MS)
    return () => clearTimeout(timer)
  }, [])
  const [shown, setShown] = useState<{ place: string | null; order: readonly string[] }>({
    place: null,
    order: []
  })
  const reading = place !== null && place === shown.place && !starting
  return {
    held: engaged || reading ? shown.order : undefined,
    keep(next: readonly string[]) {
      const order = reuseArrayIfEqual([...shown.order], [...next])
      const same =
        order.length === shown.order.length && order.every((key, i) => key === shown.order[i])
      const settledPlace = engaged ? shown.place : place
      if (!same || settledPlace !== shown.place) {
        setShown({ place: settledPlace, order: same ? shown.order : next })
      }
    }
  }
}
