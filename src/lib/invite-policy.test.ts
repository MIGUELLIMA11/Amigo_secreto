import { describe, expect, it } from 'vitest'
import { canEditParticipants, isSecretTokenShape, resultIsScopedToParticipant, shouldMarkRevealed } from './invite-policy'

describe('políticas dos convites', () => {
  it('rejeita formato de token inválido', () => { expect(isSecretTokenShape('curto')).toBe(false); expect(isSecretTokenShape('a'.repeat(43))).toBe(true) })
  it('só marca revelação após ação explícita', () => { expect(shouldMarkRevealed(false)).toBe(false); expect(shouldMarkRevealed(true)).toBe(true) })
  it('limita o resultado ao participante do token', () => { expect(resultIsScopedToParticipant('a', 'a')).toBe(true); expect(resultIsScopedToParticipant('a', 'b')).toBe(false) })
  it('bloqueia alterações quando o sorteio não está pendente', () => { expect(canEditParticipants('pending')).toBe(true); expect(canEditParticipants('running')).toBe(false); expect(canEditParticipants('completed')).toBe(false) })
})
