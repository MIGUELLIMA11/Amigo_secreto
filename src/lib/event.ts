import { eventId, supabase } from './supabase'

export type EventSettings = { name: string; celebration_date: string | null; suggested_gift_value: number | null; draw_status: 'pending' | 'running' | 'completed' }
function client() { if (!supabase || !eventId) throw new Error('Supabase ainda não foi configurado.'); return supabase }
export async function loadEvent(): Promise<EventSettings> { const { data, error } = await client().from('event_settings').select('name,celebration_date,suggested_gift_value,draw_status').eq('id', eventId).single(); if (error) throw error; return data as EventSettings }
export async function saveEvent(settings: Pick<EventSettings, 'name' | 'celebration_date' | 'suggested_gift_value'>): Promise<void> { const { error } = await client().from('event_settings').update(settings).eq('id', eventId); if (error) throw error }
export async function startDraw(): Promise<void> { const { error } = await client().functions.invoke('draw-secret-friend', { body: { eventId } }); if (error) throw error }
export async function listRevealedParticipantIds(): Promise<string[]> { const { data, error } = await client().from('reveal_state').select('participant_id').not('revealed_at', 'is', null); if (error) throw error; return (data as { participant_id: string }[]).map(({ participant_id }) => participant_id) }
