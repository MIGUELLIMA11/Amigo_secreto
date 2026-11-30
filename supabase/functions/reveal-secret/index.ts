import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
async function hash(token: string) { const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)); return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') }

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Método não permitido', { status: 405 })
  const { token, preview } = await request.json() as { token?: string; preview?: boolean }
  if (!token || token.length < 40) return new Response('Link inválido', { status: 401 })
  const { data: secret } = await admin.from('participant_secret_tokens').select('participant_id,expires_at, participant:participant_id(name)').eq('token_hash', await hash(token)).single()
  if (!secret || (secret.expires_at && new Date(secret.expires_at) < new Date())) return new Response('Link inválido ou expirado', { status: 401 })
  const { data: result } = await admin.from('draw_results').select('event_id,receiver_id, participants:receiver_id(name,photo_path), event:event_id(celebration_date,suggested_gift_value)').eq('giver_id', secret.participant_id).single()
  if (!result) return new Response('Resultado indisponível', { status: 404 })
  const person = Array.isArray(result.participants) ? result.participants[0] : result.participants
  const event = Array.isArray(result.event) ? result.event[0] : result.event
  let photoUrl: string | null = null
  if (person?.photo_path) photoUrl = (await admin.storage.from('participant-photos').createSignedUrl(person.photo_path, 600)).data?.signedUrl ?? null
  const giver = Array.isArray(secret.participant) ? secret.participant[0] : secret.participant
  if (preview) return new Response(JSON.stringify({ participantId: secret.participant_id, participantName: giver?.name, event }), { headers: { 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
  await admin.from('reveal_state').upsert({ participant_id: secret.participant_id, revealed_at: new Date().toISOString() })
  return new Response(JSON.stringify({ participantId: secret.participant_id, participantName: giver?.name, result: { receiver_id: result.receiver_id, participant: { name: person?.name, photoUrl }, event } }), { headers: { 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
})
