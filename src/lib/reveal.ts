import { supabase } from './supabase'

export type RevealPayload = { participantId: string; participantName: string; result: { receiver_id: string; participant: { name: string; photoUrl: string | null }; event: { celebration_date: string | null; suggested_gift_value: number | null } } }
export type RevealPreview = { participantId: string; participantName: string; event: { celebration_date: string | null; suggested_gift_value: number | null } }
export async function previewSecret(token: string): Promise<RevealPreview> {
  if (!supabase) throw new Error('O convite ainda não foi configurado.')
  const { data, error } = await supabase.functions.invoke('reveal-secret', { body: { token, preview: true } })
  if (error || !data) throw new Error('Este convite é inválido, expirou ou foi revogado.')
  return data as RevealPreview
}
export async function revealSecret(token: string): Promise<RevealPayload> {
  if (!supabase) throw new Error('O convite ainda não foi configurado.')
  const { data, error } = await supabase.functions.invoke('reveal-secret', { body: { token } })
  if (error || !data) throw new Error('Este convite é inválido, expirou ou foi revogado.')
  return data as RevealPayload
}
