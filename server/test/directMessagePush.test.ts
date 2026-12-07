import { describe, it, expect, vi, beforeEach } from 'vitest'

// An inbox push that fails for a passing reason used to be lost: no retry and
// no outcome on the message. These pin what happens now.
const sendPushNotification = vi.fn()
const removeInvalidTokens = vi.fn(async () => {})
const enqueuePush = vi.fn(async () => {})
vi.mock('../src/services/firebase', () => ({ sendPushNotification, removeInvalidTokens }))
vi.mock('../src/services/outbox', () => ({ enqueuePush }))

const { sendDirectMessagePush } = await import('../src/services/directMessagePush')
const MSG = { title: 'Message from Ms Lee', body: 'Thanks!', data: { route: '/inbox/c1' }, badge: 3 }

beforeEach(() => vi.clearAllMocks())

describe('pushing one inbox message to a parent', () => {
  it('reports SENT when any device accepts it, and queues no retry', async () => {
    sendPushNotification.mockResolvedValue({ successCount: 1, failureCount: 1, failedTokens: ['dead'], unavailable: false })
    const r = await sendDirectMessagePush('sch-1', ['ok', 'dead'], MSG)
    expect(r).toEqual({ outcome: 'SENT', retrying: false })
    expect(removeInvalidTokens).toHaveBeenCalledWith(['dead'])
    expect(enqueuePush).not.toHaveBeenCalled()
  })

  it('retries through the outbox when nothing landed but the devices are still registered', async () => {
    sendPushNotification.mockResolvedValue({ successCount: 0, failureCount: 2, failedTokens: [], unavailable: true })
    const r = await sendDirectMessagePush('sch-1', ['a', 'b'], MSG)
    expect(r).toEqual({ outcome: null, retrying: true })
    expect(enqueuePush).toHaveBeenCalledWith('sch-1', { tokens: ['a', 'b'], title: MSG.title, body: MSG.body, data: MSG.data })
  })

  it('retries only the live devices when some tokens were dead and the rest failed in passing', async () => {
    sendPushNotification.mockResolvedValue({ successCount: 0, failureCount: 2, failedTokens: ['dead'], unavailable: false })
    const r = await sendDirectMessagePush('sch-1', ['dead', 'alive'], MSG)
    expect(r.retrying).toBe(true)
    expect(enqueuePush.mock.calls[0][1]).toMatchObject({ tokens: ['alive'] })
  })

  it('says NO_DEVICE when every registered device turned out to be gone', async () => {
    sendPushNotification.mockResolvedValue({ successCount: 0, failureCount: 2, failedTokens: ['x', 'y'], unavailable: false })
    const r = await sendDirectMessagePush('sch-1', ['x', 'y'], MSG)
    expect(r).toEqual({ outcome: 'NO_DEVICE', retrying: false })
    expect(enqueuePush).not.toHaveBeenCalled()
  })
})
