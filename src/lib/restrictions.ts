import { eventId, supabase } from './supabase'
export type RestrictionRow = { id: string; from_participant_id: string; to_participant_id: string; mutual: boolean }
function client() { if (!supabase || !eventId) throw new Error('Supabase ainda não foi configurado.'); return supabase }
export async function listRestrictions(): Promise<RestrictionRow[]> { const { data, error } = await client().from('draw_restrictions').select('id,from_participant_id,to_participant_id,mutual').eq('event_id', eventId); if (error) throw error; return data as RestrictionRow[] }
export async function saveRestriction(fromId: string, toId: string, mutual: boolean): Promise<void> { const { error } = await client().from('draw_restrictions').upsert({ event_id: eventId, from_participant_id: fromId, to_participant_id: toId, mutual }); if (error) throw error }
export async function deleteRestriction(id: string): Promise<void> { const { error } = await client().from('draw_restrictions').delete().eq('id', id); if (error) throw error }
