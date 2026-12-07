// Pushing one inbox message to one person's devices — the step both reply
// paths (Connect's own inbox and Desk's partner inbox) run per recipient.
//
// Inbox pushes are sent at once rather than through the outbox, so the sender
// can be told straight away whether the message reached the parent's phone.
// The cost was that a send which failed for a passing reason was simply lost:
// no retry, and the message recorded no outcome. Over 27 Nov – 7 Dec about 1
// in 20 teacher replies ended like that.
//
// Now:
//   - accepted by at least one device      → 'SENT', as before.
//   - every device's token is dead         → tokens removed, and 'NO_DEVICE':
//     after the clean-up the parent HAS no registered phone, which is what
//     staff need to hear ("ring them"), not silence.
//   - nothing accepted, some tokens alive  → handed to the outbox, which backs
//     off and retries (1m, 5m, 15m, 1h, 6h). No outcome is claimed yet; the
//     retry may well succeed.
import { sendPushNotification, removeInvalidTokens } from './firebase.js'
import { enqueuePush } from './outbox.js'
import { pushOutcomeFor, type PushOutcome } from './pushOutcome.js'

export interface DirectPush {
  title: string
  body: string
  data: Record<string, string>
  badge?: number
}

export async function sendDirectMessagePush(
  schoolId: string,
  tokens: string[],
  message: DirectPush,
): Promise<{ outcome: PushOutcome | null; retrying: boolean }> {
  if (tokens.length === 0) return { outcome: 'NO_DEVICE', retrying: false }

  const result = await sendPushNotification(tokens, message)
  if (result.failedTokens.length > 0) {
    await removeInvalidTokens(result.failedTokens)
  }
  if (result.successCount > 0) {
    return { outcome: pushOutcomeFor({ muted: false, tokenCount: tokens.length, successCount: result.successCount }), retrying: false }
  }

  const dead = new Set(result.failedTokens)
  const live = tokens.filter((t) => !dead.has(t))
  if (live.length === 0) return { outcome: 'NO_DEVICE', retrying: false }

  // Nothing landed, but these devices are still registered: a passing failure.
  // The retry carries no badge (the count would be stale by then anyway).
  try {
    await enqueuePush(schoolId, { tokens: live, title: message.title, body: message.body, data: message.data })
    return { outcome: null, retrying: true }
  } catch (err) {
    console.error('Failed to queue inbox push for retry:', err)
    return { outcome: null, retrying: false }
  }
}
