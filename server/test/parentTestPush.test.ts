import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

/**
 * POST /api/parent-invitations/parents/:id/test-push — the office's answer to
 * "I'm not getting notifications". One send per device, so the result says
 * which device Google accepted and which is gone.
 */
const prismaMock = {
  user: { findFirst: vi.fn() },
  deviceToken: { findMany: vi.fn() },
}
vi.mock('../src/services/prisma', () => ({ default: prismaMock }))
const sendPushNotification = vi.fn()
const removeInvalidTokens = vi.fn()
vi.mock('../src/services/firebase', () => ({ sendPushNotification, removeInvalidTokens }))
vi.mock('../src/services/jwt', () => ({
  generateAccessToken: vi.fn(), generateRefreshToken: vi.fn(), revokeRefreshToken: vi.fn(),
  rotateRefreshToken: vi.fn(), verifyAccessToken: vi.fn(),
}))
vi.mock('../src/services/email', () => ({
  sendMagicLinkEmail: vi.fn(), sendInvitationEmail: vi.fn(), sendLoginCodeEmail: vi.fn(),
}))
vi.mock('../src/services/audit', () => ({ logAudit: vi.fn(), computeChanges: vi.fn(() => ({})) }))
vi.mock('../src/middleware/auth', () => {
  const setAdmin = (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    ;(req as express.Request & { user: unknown }).user = { id: 'admin-1', schoolId: 'school-A' }
    next()
  }
  return { isAuthenticated: setAdmin, isAdmin: setAdmin, loadUserWithRelations: vi.fn() }
})

const { default: router } = await import('../src/routes/parentInvitations')
const app = express()
app.use(express.json())
app.use('/api/parent-invitations', router)

const sent = { successCount: 1, failureCount: 0, failedTokens: [], unavailable: false }
const dead = (t: string) => ({ successCount: 0, failureCount: 1, failedTokens: [t], unavailable: false })
const blip = { successCount: 0, failureCount: 1, failedTokens: [], unavailable: true }

let n = 0
const parentId = () => `parent-${++n}` // the route rate-limits per parent

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.user.findFirst.mockResolvedValue({ id: 'p', email: 'p@example.com' })
})

describe('test push', () => {
  it('reports each device separately and removes only the dead one', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValue([
      { id: 'd1', token: 'tok-phone', platform: 'ios', label: 'iPhone app' },
      { id: 'd2', token: 'tok-laptop', platform: 'web', label: 'Mac · Chrome' },
      { id: 'd3', token: 'tok-old', platform: 'web', label: null },
    ])
    sendPushNotification
      .mockResolvedValueOnce(sent)
      .mockResolvedValueOnce(blip)
      .mockResolvedValueOnce(dead('tok-old'))

    const res = await request(app).post(`/api/parent-invitations/parents/${parentId()}/test-push`)
    expect(res.status).toBe(200)
    expect(res.body.results).toEqual([
      { id: 'd1', platform: 'ios', label: 'iPhone app', outcome: 'DELIVERED' },
      { id: 'd2', platform: 'web', label: 'Mac · Chrome', outcome: 'FAILED' },
      { id: 'd3', platform: 'web', label: null, outcome: 'GONE' },
    ])
    expect(sendPushNotification).toHaveBeenCalledTimes(3)
    expect(sendPushNotification.mock.calls.map(c => c[0])).toEqual([['tok-phone'], ['tok-laptop'], ['tok-old']])
    expect(removeInvalidTokens).toHaveBeenCalledWith(['tok-old'])
    // Tokens never leave the server.
    expect(JSON.stringify(res.body)).not.toContain('tok-')
  })

  it('is scoped to parents in the admin’s school', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    const res = await request(app).post(`/api/parent-invitations/parents/${parentId()}/test-push`)
    expect(res.status).toBe(404)
    expect(prismaMock.user.findFirst.mock.calls[0][0].where).toMatchObject({ schoolId: 'school-A', role: 'PARENT' })
    expect(sendPushNotification).not.toHaveBeenCalled()
  })

  it('says so when there is nothing to send to', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValue([])
    const res = await request(app).post(`/api/parent-invitations/parents/${parentId()}/test-push`)
    expect(res.body).toEqual({ results: [], unavailable: false })
    expect(removeInvalidTokens).not.toHaveBeenCalled()
  })

  it('will not buzz the same parent twice within half a minute', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValue([{ id: 'd1', token: 't', platform: 'ios', label: null }])
    sendPushNotification.mockResolvedValue(sent)
    const id = parentId()
    expect((await request(app).post(`/api/parent-invitations/parents/${id}/test-push`)).status).toBe(200)
    expect((await request(app).post(`/api/parent-invitations/parents/${id}/test-push`)).status).toBe(429)
    expect(sendPushNotification).toHaveBeenCalledTimes(1)
  })
})
