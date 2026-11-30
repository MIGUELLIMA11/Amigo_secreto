import { describe, expect, it } from 'vitest'
import { createSecretToken, hashSecretToken } from './secret'

describe('tokens secretos', () => {
  it('gera tokens longos, não sequenciais e distintos', () => {
    const first = createSecretToken(); const second = createSecretToken()
    expect(first).toHaveLength(43); expect(second).toHaveLength(43); expect(first).not.toBe(second)
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/)
  })
  it('persiste apenas um hash irreversível do token', async () => {
    const token = createSecretToken(); const hash = await hashSecretToken(token)
    expect(hash).toHaveLength(64); expect(hash).not.toContain(token)
    expect(await hashSecretToken(token)).toBe(hash)
  })
})
