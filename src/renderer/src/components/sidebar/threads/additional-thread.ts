import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'

/** A bot's or worker's conversation: kept in the tree's own memory, never saved to this history. */
export type AdditionalThread = {
  /** Host, workspace and session; pane keys alone repeat across hosts. */
  key: string
  origin: 'bot' | 'delegated'
  host: ExecutionHostId
  owner?: string
  /** It lives in the owner's own folder, so the folder's name adds nothing. */
  ownsWorkspace: boolean
  /** Its tab is open now. */
  open: boolean
  roomId?: string
  /** A bot's Home chat, whose tab never closes. */
  home?: boolean
  paneKeys: string[]
}
