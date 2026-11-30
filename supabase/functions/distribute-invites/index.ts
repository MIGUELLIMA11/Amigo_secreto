import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
function token() { const bytes = new Uint8Array(32); crypto.getRandomValues(bytes); return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
async function hash(value: string) { const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)); return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') }
Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Método não permitido', { status: 405 })
  const auth = request.headers.get('Authorization'); if (!auth) return new Response('Não autorizado', { status: 401 })
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }); const { data: { user: account } } = await user.auth.getUser(); if (!account) return new Response('Não autorizado', { status: 401 })
  const { eventId } = await request.json() as { eventId?: string }; if (!eventId) return new Response('eventId obrigatório', { status: 400 })
  const { data: event } = await admin.from('event_settings').select('distributor_id,draw_status').eq('id', eventId).single(); if (!event || event.distributor_id !== account.id || event.draw_status !== 'completed') return new Response('Distribuidor não autorizado', { status: 403 })
  const { data: people } = await admin.from('participants').select('id').eq('event_id', eventId); if (!people) return new Response('Evento indisponível', { status: 404 })
  const links = await Promise.all(people.map(async ({ id }) => { const value = token(); const { error } = await admin.from('participant_secret_tokens').upsert({ participant_id: id, token_hash: await hash(value), created_at: new Date().toISOString() }); if (error) throw error; return { participantId: id, token: value } }))
  return new Response(JSON.stringify({ links }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
})
