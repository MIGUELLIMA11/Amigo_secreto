import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { errorResponse, jsonResponse, optionsResponse } from '../_shared/cors.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

function token() {
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hash(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse()
  if (request.method !== 'POST') return errorResponse('Método não permitido.', 405)

  try {
    const auth = request.headers.get('Authorization')
    if (!auth) return errorResponse('Não autorizado.', 401)
    const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: { user: account } } = await user.auth.getUser()
    if (!account) return errorResponse('Não autorizado.', 401)

    const { eventId, participantId } = await request.json() as { eventId?: string; participantId?: string }
    if (!eventId) return errorResponse('eventId obrigatório.', 400)
    const { data: event, error: eventError } = await admin.from('event_settings').select('name,celebration_date,suggested_gift_value,draw_status,distributor_id').eq('id', eventId).single()
    if (eventError || !event) return errorResponse('Evento indisponível.', 404)
    if (event.distributor_id !== account.id) return errorResponse('Distribuidor não autorizado.', 403)

    const { data: people, error: peopleError } = await admin.from('participants').select('id,name,whatsapp').eq('event_id', eventId).order('created_at')
    if (peopleError || !people) return errorResponse('Evento indisponível.', 404)
    const eventData = { name: event.name, celebration_date: event.celebration_date, suggested_gift_value: event.suggested_gift_value, draw_status: event.draw_status }

    // Sem participantId, a função só entrega os dados necessários para montar a lista.
    if (!participantId) return jsonResponse({ participants: people, event: eventData })
    if (event.draw_status !== 'completed') return errorResponse('Aguardando a realização do sorteio.', 409)
    const participant = people.find(({ id }) => id === participantId)
    if (!participant) return errorResponse('Participante não encontrado.', 404)

    // Cada reenvio rotaciona somente o token do participante escolhido.
    const value = token()
    const { error: tokenError } = await admin.from('participant_secret_tokens').upsert({ participant_id: participant.id, token_hash: await hash(value), created_at: new Date().toISOString() })
    if (tokenError) return errorResponse('Não foi possível gerar o convite.', 409)
    return jsonResponse({ participant, event: eventData, link: { participantId: participant.id, token: value } })
  } catch {
    return errorResponse('Não foi possível processar os convites.', 500)
  }
})
