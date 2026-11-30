export const brazilianWhatsAppPattern = /^[+]?[0-9 ()-]{10,20}$/

export function normalizeBrazilianWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  throw new Error('Informe um WhatsApp brasileiro válido com DDD.')
}

export function invitationMessage(name: string, link: string, date: string, value: string): string {
  return `Olá, ${name}! 🎄\n\nO sorteio do nosso Amigo Secreto foi realizado!\n\nAbra seu presente virtual para descobrir quem você tirou.\n\n${link}\n\nData: ${date}\nValor sugerido: ${value}\n\nNão conte para ninguém! 🎁`
}

export function whatsappLink(phone: string, message: string): string { return `https://wa.me/${normalizeBrazilianWhatsApp(phone)}?text=${encodeURIComponent(message)}` }
