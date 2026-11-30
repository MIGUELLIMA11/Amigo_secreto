import { eventId, supabase } from './supabase'
import type { Participant } from '../domain/draw'

type ParticipantRow = { id: string; name: string; whatsapp: string; photo_path: string | null }
function requireClient() { if (!supabase || !eventId) throw new Error('Supabase ainda não foi configurado.') ; return supabase }
async function fromRow(row: ParticipantRow): Promise<Participant> { const photoUrl = row.photo_path ? (await requireClient().storage.from('participant-photos').createSignedUrl(row.photo_path, 3600)).data?.signedUrl : undefined; return { id: row.id, name: row.name, whatsapp: row.whatsapp, photoUrl } }

export async function listParticipants(): Promise<Participant[]> {
  const client = requireClient(); const { data, error } = await client.from('participants').select('id,name,whatsapp,photo_path').eq('event_id', eventId).order('created_at')
  if (error) throw error; return Promise.all((data as ParticipantRow[]).map(fromRow))
}
export async function saveParticipant(participant: Participant): Promise<Participant> {
  const client = requireClient()
  const existing = await client.from('participants').select('photo_path').eq('id', participant.id).eq('event_id', eventId).maybeSingle()
  if (existing.error) throw existing.error
  const previousPhotoPath = existing.data?.photo_path ?? null
  let photoPath: string | null = previousPhotoPath
  let uploadedPhotoPath: string | null = null
  if (participant.photoFile) {
    photoPath = `${eventId}/${participant.id}.webp`
    uploadedPhotoPath = photoPath
    const upload = await client.storage.from('participant-photos').upload(photoPath, participant.photoFile, { upsert: true, contentType: 'image/webp' })
    if (upload.error) {
      if (uploadedPhotoPath !== previousPhotoPath) {
        try { await client.storage.from('participant-photos').remove([uploadedPhotoPath]) } catch { /* preserva o erro original */ }
      }
      throw upload.error
    }
  }
  const { data, error } = await client.from('participants').upsert({ id: participant.id, event_id: eventId, name: participant.name, whatsapp: participant.whatsapp, photo_path: photoPath }).select('id,name,whatsapp,photo_path').single()
  if (error) {
    if (uploadedPhotoPath && uploadedPhotoPath !== previousPhotoPath) {
      try { await client.storage.from('participant-photos').remove([uploadedPhotoPath]) } catch { /* preserva o erro original */ }
    }
    throw error
  }
  return fromRow(data as ParticipantRow)
}
export async function deleteParticipant(id: string): Promise<void> { const { error } = await requireClient().from('participants').delete().eq('id', id).eq('event_id', eventId); if (error) throw error }
