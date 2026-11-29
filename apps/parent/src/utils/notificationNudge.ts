/** How long a dismissed "turn on notifications" card stays away. */
export const NUDGE_EVERY_DAYS = 28

/** Due unless dismissed within the last NUDGE_EVERY_DAYS. The old stored value
 *  'true' (a permanent dismissal, before the card came back) counts as long
 *  ago, so those parents are asked again — which is the point. */
export function nudgeDue(stored: string | null, now = Date.now()): boolean {
  if (!stored) return true
  const at = Date.parse(stored)
  if (Number.isNaN(at)) return true
  return now - at > NUDGE_EVERY_DAYS * 24 * 60 * 60 * 1000
}
