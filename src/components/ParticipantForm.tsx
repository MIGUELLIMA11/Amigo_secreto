import { useEffect, useState } from 'react'
import { z } from 'zod'
import { compressImage } from '../lib/image'
import { brazilianWhatsAppPattern } from '../lib/whatsapp'
import type { Participant } from '../domain/draw'

const schema = z.object({ name: z.string().trim().min(2, 'Informe o nome completo.').max(80), whatsapp: z.string().trim().regex(brazilianWhatsAppPattern, 'Informe um WhatsApp válido.') })
type Props = { participant?: Participant; onSave: (participant: Participant) => Promise<void> | void; onCancel: () => void }

export function ParticipantForm({ participant, onSave, onCancel }: Props) {
  const [name, setName] = useState(participant?.name ?? '')
  const [whatsapp, setWhatsapp] = useState(participant?.whatsapp ?? '')
  const [photoUrl, setPhotoUrl] = useState(participant?.photoUrl)
  const [photoFile, setPhotoFile] = useState<File>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => () => { if (photoUrl?.startsWith('blob:')) URL.revokeObjectURL(photoUrl) }, [photoUrl])
  async function onPhotoChange(file?: File) {
    if (!file) return
    try { setBusy(true); setError(''); const compressed = await compressImage(file); setPhotoFile(compressed); setPhotoUrl(URL.createObjectURL(compressed)) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro ao carregar foto.') } finally { setBusy(false) }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); const parsed = schema.safeParse({ name, whatsapp })
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    setBusy(true); setError('')
    try { await onSave({ id: participant?.id ?? crypto.randomUUID(), ...parsed.data, photoUrl, photoFile }) }
    catch { /* O painel exibe a causa segura do erro de persistência. */ }
    finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="space-y-4 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm" aria-label={participant ? 'Editar participante' : 'Novo participante'}>
    <div className="flex items-center justify-between"><h2 className="font-display text-xl font-bold text-pine">{participant ? 'Editar participante' : 'Adicionar participante'}</h2><button type="button" onClick={onCancel} className="text-sm text-slate-500 underline">Fechar</button></div>
    <label className="block text-sm font-bold text-slate-700">Nome completo<input required value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="Ex.: Marina Oliveira" /></label>
    <label className="block text-sm font-bold text-slate-700">WhatsApp<input required value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className="field" placeholder="(11) 99999-9999" inputMode="tel" /></label>
    <div><span className="block text-sm font-bold text-slate-700">Foto <span className="font-normal text-slate-400">(opcional)</span></span><div className="mt-2 flex items-center gap-4"><div className="avatar">{photoUrl ? <img src={photoUrl} alt="Prévia da foto" /> : '🎁'}</div><label className="cursor-pointer rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine hover:bg-emerald-50"><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void onPhotoChange(e.target.files?.[0])} />Escolher foto</label></div></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-berry">{error}</p>}
    <button disabled={busy} className="w-full rounded-xl bg-berry px-4 py-3 font-bold text-white shadow-sm hover:bg-red-800 disabled:opacity-50">{busy ? 'Processando foto…' : participant ? 'Salvar alterações' : 'Adicionar à família'}</button>
  </form>
}
