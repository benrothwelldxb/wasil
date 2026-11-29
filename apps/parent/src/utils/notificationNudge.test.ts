import { describe, it, expect } from 'vitest'
import { nudgeDue, NUDGE_EVERY_DAYS } from './notificationNudge'

const NOW = Date.parse('2026-11-29T09:00:00Z')
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString()

describe('when the notifications card comes back', () => {
  it('shows for a parent who has never dismissed it', () => {
    expect(nudgeDue(null, NOW)).toBe(true)
  })
  it('stays away for four weeks after "not now"', () => {
    expect(nudgeDue(daysAgo(3), NOW)).toBe(false)
    expect(nudgeDue(daysAgo(NUDGE_EVERY_DAYS - 1), NOW)).toBe(false)
    expect(nudgeDue(daysAgo(NUDGE_EVERY_DAYS + 1), NOW)).toBe(true)
  })
  // Before this, one swipe hid it forever ('true'). Those parents are the
  // ones being asked again.
  it('treats the old permanent dismissal as long ago', () => {
    expect(nudgeDue('true', NOW)).toBe(true)
  })
})
