import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { errorResponse, jsonResponse, optionsResponse } from '../_shared/cors.ts'

type Person = { id: string }
type Restriction = { from_participant_id: string; to_participant_id: string; mutual: boolean }

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

function shuffle<T>(input: readonly T[]): T[] {
  const output = [...input]; const bytes = new Uint32Array(1)
  for (let i = output.length - 1; i > 0; i -= 1) {
    const limit = 2 ** 32 - (2 ** 32 % (i + 1))
    do crypto.getRandomValues(bytes); while (bytes[0] >= limit)
    const j = bytes[0] % (i + 1); [output[i], output[j]] = [output[j], output[i]]
  }
  return output
}

function valid(ids: string[], targets: string[], blocked: Map<string, Set<string>>) {
  return ids.every((id, index) => !blocked.get(id)?.has(targets[index]))
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse()
  if (request.method !== 'POST') return errorResponse('Método não permitido.', 405)

  try {
    const auth = request.headers.get('Authorization')
    if (!auth) return errorResponse('Não autorizado.', 401)
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return errorResponse('Não autorizado.', 401)

    const { eventId } = await request.json() as { eventId?: string }
    if (!eventId) return errorResponse('eventId obrigatório.', 400)
    const { data: event } = await supabase.from('event_settings').select('id,organizer_id,draw_status').eq('id', eventId).single()
    if (!event || event.organizer_id !== user.id) return errorResponse('Não autorizado.', 403)

    const { data: people, error: peopleError } = await supabase.from('participants').select('id').eq('event_id', eventId)
    const { data: restrictions, error: restrictionsError } = await supabase.from('draw_restrictions').select('from_participant_id,to_participant_id,mutual').eq('event_id', eventId)
    if (peopleError || restrictionsError || !people || !restrictions || event.draw_status !== 'pending') return errorResponse('Sorteio indisponível.', 409)

    const ids = (people as Person[]).map(({ id }) => id); const blocked = new Map(ids.map((id) => [id, new Set([id])]))
    for (const restriction of restrictions as Restriction[]) {
      blocked.get(restriction.from_participant_id)?.add(restriction.to_participant_id)
      if (restriction.mutual) blocked.get(restriction.to_participant_id)?.add(restriction.from_participant_id)
    }
    let assignments: { giver_id: string; receiver_id: string }[] | undefined
    for (let attempt = 0; attempt < 100_000 && !assignments; attempt += 1) {
      const targets = shuffle(ids)
      if (valid(ids, targets, blocked)) assignments = ids.map((giver_id, index) => ({ giver_id, receiver_id: targets[index] }))
    }
    if (!assignments) return errorResponse('Não foi possível gerar uma combinação dentro do limite.', 422)

    const tokens = await Promise.all(ids.map(async (participantId) => {
      const tokenBytes = new Uint8Array(32); crypto.getRandomValues(tokenBytes)
      const token = btoa(String.fromCharCode(...tokenBytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      return { participant_id: participantId, token_hash: await hashToken(token) }
    }))
    const { error } = await supabase.rpc('finalize_draw', { p_event_id: eventId, p_assignments: assignments, p_tokens: tokens })
    if (error) return errorResponse('Sorteio não concluído.', 409)

    // Tokens e links nunca são retornados ao painel administrativo.
    return jsonResponse({ status: 'completed' })
  } catch {
    return errorResponse('Sorteio não concluído.', 500)
  }
})
