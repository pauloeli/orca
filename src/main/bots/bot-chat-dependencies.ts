import type { Bot } from '../../shared/bot-types'
import type { BotHomeOf } from '../../shared/bots/bot-home-of'
import type { StructuredAgentSessionCloseOutcome } from '../runtime/agent-session/lifecycle/structured-agent-session-close'
import type { StructuredAgentTurnHost } from '../runtime/orchestration/turn-delivery/send-agent-turn'
import type { BotController } from './bot-controller'
import type { QueuedCarryHost } from './bot-chat-queued-carry'
import type { BotHomeHost } from './bot-home-chat-name'
import type { BotSessionTabHost } from './bot-session-tab-show'

export type BotChatHost = StructuredAgentTurnHost &
  BotHomeHost &
  QueuedCarryHost &
  BotSessionTabHost

export type BotChatDependencies = {
  bots: Pick<BotController, 'list' | 'setHome'>
  /** Installs the native-chat host on first use. */
  host: () => Promise<BotChatHost>
  /** Creates `sessionId` at rest, with its tab, in the agent's home, acting for the Home's person; its
   *  first message starts it. */
  createChat: (bot: Bot, sessionId: string, of: BotHomeOf) => Promise<void>
  /** Shows the owner's Home tab again if it was closed. */
  showTab: (bot: Bot, sessionId: string) => Promise<void>
  /** Whether the chat's tab is the one the agent's home has active. */
  isTabActive?: (bot: Bot, sessionId: string) => boolean
  /** Makes the chat's tab its workspace's active one without showing that workspace. */
  activateTab?: (bot: Bot, sessionId: string) => Promise<void>
  /** Repairs a persisted-visible tab missing from the live snapshot without reloading durable visibility. */
  syncVisibleTab?: (host: BotChatHost, bot: Bot, sessionId: string) => boolean
  /** Stops the Chat and removes its tab; its history stays. A close that cannot be proven keeps the tab. */
  closeChat: (
    sessionId: string
  ) => Promise<Pick<StructuredAgentSessionCloseOutcome, 'stopped' | 'reason'>>
  /** Hands active Runs and chat-bound waits from a replaced Home Chat to its replacement. */
  handOverRuns?: (
    bot: Bot,
    of: BotHomeOf,
    replacedSessionId: string | null,
    nextSessionId: string
  ) => Promise<void>
  /** Ends the mail a replaced Chat never read; its senders hear the bot started a new Chat. */
  dropUnreadMail: (bot: Bot, replacedSessionId: string | null) => Promise<void>
  /** True when the chat is linked to an external conversation thread. */
  isThreadLinked?: (sessionId: string) => boolean
  /** Whose Home the chat acts for, so a teammate's side chat never becomes the owner's Home. */
  homeOfChat?: (bot: Bot, sessionId: string) => BotHomeOf
}
