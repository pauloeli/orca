// Expose latest main-framed workspaces for reopen checks without importing frame sync.

import type { PublishedWorkspaceLayout } from '../../../../../shared/workspace-layout/published-layout/workspace-layout-published'

type WorkspaceReader = (worktreeId: string) => PublishedWorkspaceLayout | undefined

let reader: WorkspaceReader | null = null
const listeners = new Set<() => void>()

/** Set by the window's layout stream when it starts; the returned stop clears it if still current. */
export function provideLayoutFrameWorkspaces(next: WorkspaceReader): () => void {
  reader = next
  notifyLayoutFrameWorkspaces()
  return () => {
    if (reader === next) {
      reader = null
      notifyLayoutFrameWorkspaces()
    }
  }
}

/** Fires after each batch of frames, including those for workspaces this window does not draw. */
export function subscribeLayoutFrameWorkspaces(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function notifyLayoutFrameWorkspaces(): void {
  for (const listener of listeners) {
    listener()
  }
}

/** Main's workspace in the latest frames; undefined before a stream starts or once it closed. */
export function layoutFrameWorkspace(worktreeId: string): PublishedWorkspaceLayout | undefined {
  return reader?.(worktreeId)
}
