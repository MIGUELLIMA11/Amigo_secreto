import { describe, expect, it } from 'vitest'
import { brazilianWhatsAppPattern, invitationMessage, normalizeBrazilianWhatsApp, whatsappLink } from './whatsapp'

describe('convites WhatsApp', () => {
  it.each([['(11) 99999-1111', '5511999991111'], ['5511999991111', '5511999991111'], ['11 9999-1111', '551199991111']])('normaliza %s', (input, expected) => expect(normalizeBrazilianWhatsApp(input)).toBe(expected))
  it('compartilha a mesma forma de validacao aceita pela constraint do banco', () => {
    expect(brazilianWhatsAppPattern.test('+55 (11) 99999-1111')).toBe(true)
    expect(brazilianWhatsAppPattern.test('11.99999-1111')).toBe(false)
    expect(brazilianWhatsAppPattern.test('123')).toBe(false)
  })
  it('rejeita número inválido', () => expect(() => normalizeBrazilianWhatsApp('123')).toThrow())
  it('não coloca o resultado no convite', () => { const message = invitationMessage('Ana', 'https://exemplo.test/reveal/x', '20/12/2026', 'R$ 80'); expect(message).toContain('Ana'); expect(message).toContain('https://exemplo.test/reveal/x'); expect(message).not.toContain('Bruno') })
  it('gera somente um link wa.me explícito', () => expect(whatsappLink('(11) 99999-1111', 'Olá')).toBe('https://wa.me/5511999991111?text=Ol%C3%A1'))
})
