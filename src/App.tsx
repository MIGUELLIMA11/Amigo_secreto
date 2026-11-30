import { useCallback, useEffect, useState } from 'react'
import { ParticipantForm } from './components/ParticipantForm'
import type { Participant } from './domain/draw'
import { deleteParticipant, listParticipants, saveParticipant } from './lib/participants'
import { supabase, supabaseConfigured } from './lib/supabase'
import { listRevealedParticipantIds, loadEvent, saveEvent, startDraw, type EventSettings } from './lib/event'
import { deleteRestriction, listRestrictions, saveRestriction, type RestrictionRow } from './lib/restrictions'
import './index.css'

export default function App() {
  const [participants, setParticipants] = useState<Participant[]>([])
  const [event, setEvent] = useState<EventSettings>()
  const [restrictions, setRestrictions] = useState<RestrictionRow[]>([])
  const [revealed, setRevealed] = useState<string[]>([])
  const [editing, setEditing] = useState<Participant>()
  const [showForm, setShowForm] = useState(false)
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [mutual, setMutual] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const [session, setSession] = useState(false)
  const [dataReady, setDataReady] = useState(false)
  const [dataLoading, setDataLoading] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')

  function clearEventData() {
    setParticipants([])
    setEvent(undefined)
    setRestrictions([])
    setRevealed([])
    setDataReady(false)
  }

  const loadRealData = useCallback(async () => {
    if (!supabase) return
    setDataLoading(true)
    setDataReady(false)
    try {
      const [loaded, settings, rules, revealedIds] = await Promise.all([
        listParticipants(),
        loadEvent(),
        listRestrictions(),
        listRevealedParticipantIds(),
      ])
      setParticipants(loaded)
      setEvent(settings)
      setRestrictions(rules)
      setRevealed(revealedIds)
      setMessage('')
      setDataReady(true)
    } catch {
      clearEventData()
      setMessage('Não foi possível carregar os dados reais do evento.')
    } finally {
      setDataLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setSessionReady(true)
      return
    }
    let mounted = true
    void (async () => {
      const { data } = await supabase.auth.getSession()
      if (!mounted) return
      const signedIn = Boolean(data.session)
      setSession(signedIn)
      setSessionReady(true)
      if (signedIn) await loadRealData()
    })()
    const { data: listener } = supabase.auth.onAuthStateChange((_authEvent, current) => {
      if (!mounted) return
      const signedIn = Boolean(current)
      setSession(signedIn)
      if (!signedIn) clearEventData()
    })
    return () => { mounted = false; listener.subscription.unsubscribe() }
  }, [loadRealData])

  async function signIn(formEvent: React.FormEvent) {
    formEvent.preventDefault()
    if (!supabase) return
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setMessage('E-mail ou senha inválidos.')
    else await loadRealData()
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    clearEventData()
    setMessage('')
  }

  async function saveParticipantData(participant: Participant) {
    if (!dataReady || !event || event.draw_status !== 'pending') return
    try {
      const stored = await saveParticipant(participant)
      setParticipants((current) => current.some(({ id }) => id === stored.id) ? current.map((item) => item.id === stored.id ? stored : item) : [...current, stored])
      setShowForm(false)
      setEditing(undefined)
    } catch (error) {
      const details = error as { code?: string; message?: string; statusCode?: string | number }
      if (details.code === '23514' || details.message?.includes('participants_whatsapp_check')) setMessage('WhatsApp inválido. Use apenas números, espaços, parênteses, hífen e +, com 10 a 20 caracteres.')
      else if (details.code === '42501') setMessage('Você não tem permissão para alterar participantes.')
      else if (details.statusCode === 413) setMessage('A foto é muito grande. Escolha uma imagem menor.')
      else setMessage('Não foi possível salvar o participante. Verifique os dados e tente novamente.')
      throw error
    }
  }

  async function removeParticipant(id: string) {
    if (!dataReady || !event || event.draw_status !== 'pending' || !window.confirm('Remover este participante?')) return
    try {
      await deleteParticipant(id)
      setParticipants((current) => current.filter((item) => item.id !== id))
    } catch { setMessage('Não foi possível excluir. O sorteio pode já ter começado.') }
  }

  async function updateEvent(field: 'name' | 'celebration_date' | 'suggested_gift_value', value: string) {
    if (!event || !dataReady || event.draw_status !== 'pending') return
    const next = { ...event, [field]: field === 'suggested_gift_value' ? Number(value) : value }
    setEvent(next)
    try { await saveEvent({ name: next.name, celebration_date: next.celebration_date, suggested_gift_value: next.suggested_gift_value }) }
    catch { setMessage('Não foi possível salvar os detalhes do evento.') }
  }

  async function addRestriction(formEvent: React.FormEvent) {
    formEvent.preventDefault()
    if (!dataReady || !event || event.draw_status !== 'pending') return
    if (!fromId || !toId || fromId === toId) { setMessage('Escolha duas pessoas diferentes para a restrição.'); return }
    try {
      await saveRestriction(fromId, toId, mutual)
      const rules = await listRestrictions()
      setRestrictions(rules)
      setFromId(''); setToId(''); setMessage('Restrição adicionada.')
    } catch { setMessage('Não foi possível salvar a restrição.') }
  }

  async function removeRestriction(rule: RestrictionRow) {
    try { await deleteRestriction(rule.id); setRestrictions((current) => current.filter(({ id }) => id !== rule.id)) }
    catch { setMessage('Não foi possível excluir a restrição.') }
  }

  async function confirmDraw() {
    if (!dataReady || !event || event.draw_status !== 'pending' || participants.length < 2) return
    if (!window.confirm('O sorteio será definitivo e bloqueará alterações. Continuar?')) return
    try {
      await startDraw()
      setEvent((current) => current ? { ...current, draw_status: 'completed' } : current)
      setMessage('Sorteio realizado. Os resultados não aparecem neste painel.')
    } catch { setMessage('Não foi possível realizar o sorteio. Nenhum resultado foi salvo.') }
  }

  if (!sessionReady) return <main className="grid min-h-screen place-items-center bg-cream p-5"><p className="text-pine">Carregando área do organizador…</p></main>
  if (!supabaseConfigured) return <main className="grid min-h-screen place-items-center bg-cream p-5"><p className="text-pine">Configure o Supabase para acessar o painel.</p></main>
  if (!session) return <main className="grid min-h-screen place-items-center bg-cream p-5"><form onSubmit={(eventForm) => void signIn(eventForm)} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm"><p className="text-sm font-bold uppercase tracking-wider text-berry">Área protegida</p><h1 className="font-display text-3xl font-bold text-pine">Entrar como organizador</h1><input className="field" type="email" required placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} /><input className="field" type="password" required placeholder="Sua senha" value={password} onChange={(e) => setPassword(e.target.value)} />{message && <p role="alert" className="text-sm text-berry">{message}</p>}<button className="w-full rounded-xl bg-pine px-4 py-3 font-bold text-white">Entrar</button></form></main>
  if (dataLoading || !dataReady || !event) return <main className="grid min-h-screen place-items-center bg-cream p-5"><div className="space-y-3 text-center"><p className="text-pine">Carregando dados reais do evento…</p>{message && <p role="alert" className="text-sm text-berry">{message}</p>}<button onClick={() => void signOut()} className="rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine">Sair</button></div></main>

  const locked = event.draw_status !== 'pending'
  return <main className="min-h-screen bg-cream text-slate-800"><header className="bg-pine text-white"><div className="mx-auto flex max-w-5xl items-start justify-between gap-4 px-5 py-8"><div><p className="mb-2 text-sm font-bold uppercase tracking-[0.2em] text-gold">✦ Painel do organizador</p><h1 className="font-display text-3xl font-black md:text-4xl">{event.name}</h1><p className="mt-2 text-emerald-100">Organize um momento especial com quem você ama.</p></div><button onClick={() => void signOut()} className="rounded-lg border border-white/50 px-3 py-2 text-sm font-bold text-white hover:bg-white/10">Sair</button></div></header>
    <div className="mx-auto grid max-w-5xl gap-6 px-5 py-7 lg:grid-cols-[1fr_360px]"><section className="space-y-6"><div className="flex items-end justify-between"><div><p className="text-sm font-bold uppercase tracking-wider text-berry">Participantes</p><h2 className="font-display text-2xl font-extrabold text-pine">Sua família</h2></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-bold text-pine">{participants.length} pessoas</span></div>
      {participants.length === 0 ? <div className="rounded-2xl border border-dashed border-gold bg-amber-50/50 p-6 text-center text-slate-600">Nenhum participante cadastrado ainda.</div> : <div className="space-y-3">{participants.map((participant) => <article key={participant.id} className="flex items-center gap-3 rounded-2xl border border-amber-100 bg-white p-3 shadow-sm"><div className="avatar small">{participant.photoUrl ? <img src={participant.photoUrl} alt="" /> : '🎄'}</div><div className="min-w-0 flex-1"><p className="truncate font-bold text-pine">{participant.name}</p><p className="text-sm text-slate-500">{participant.whatsapp}</p></div>{revealed.includes(participant.id) && <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-pine">Revelou</span>}{!locked && <><button onClick={() => { setEditing(participant); setShowForm(true) }} className="rounded-lg px-2 py-1 text-sm font-bold text-pine hover:bg-emerald-50">Editar</button><button onClick={() => void removeParticipant(participant.id)} className="rounded-lg px-2 py-1 text-sm font-bold text-berry hover:bg-red-50" aria-label={`Excluir ${participant.name}`}>Excluir</button></>}</article>)}</div>}
      {!locked && (showForm ? <ParticipantForm participant={editing} onSave={(value) => saveParticipantData(value)} onCancel={() => { setShowForm(false); setEditing(undefined) }} /> : <button onClick={() => setShowForm(true)} className="w-full rounded-2xl border-2 border-dashed border-gold bg-amber-50/50 p-4 font-bold text-pine hover:bg-amber-100">＋ Adicionar participante</button>)}
      {!locked && <form onSubmit={(formEvent) => void addRestriction(formEvent)} className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5"><h2 className="font-display text-xl font-bold text-pine">Restrições opcionais</h2><div className="grid gap-3 sm:grid-cols-2"><select className="field mt-0" value={fromId} onChange={(e) => setFromId(e.target.value)} aria-label="Quem não pode tirar"><option value="">Quem não pode tirar…</option>{participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><select className="field mt-0" value={toId} onChange={(e) => setToId(e.target.value)} aria-label="Quem não pode ser tirado"><option value="">Quem não pode ser tirado…</option>{participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div><label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={mutual} onChange={(e) => setMutual(e.target.checked)} /> Aplicar nos dois sentidos</label><button className="rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine">Adicionar restrição</button>{restrictions.map((rule) => <div key={rule.id} className="flex justify-between text-sm text-slate-600"><span>{participants.find(({ id }) => id === rule.from_participant_id)?.name} → {participants.find(({ id }) => id === rule.to_participant_id)?.name}{rule.mutual ? ' (mútua)' : ''}</span><button type="button" onClick={() => void removeRestriction(rule)} className="font-bold text-berry">Remover</button></div>)}</form>}
    </section><aside className="h-fit space-y-5 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm"><div><p className="text-sm font-bold uppercase tracking-wider text-berry">Detalhes do encontro</p><label className="mt-2 block text-sm font-bold text-slate-700">Nome do evento<input className="field" value={event.name} disabled={locked} onChange={(e) => void updateEvent('name', e.target.value)} /></label><label className="mt-3 block text-sm font-bold text-slate-700">Data<input type="date" value={event.celebration_date ?? ''} disabled={locked} onChange={(e) => void updateEvent('celebration_date', e.target.value)} className="field" /></label><label className="mt-3 block text-sm font-bold text-slate-700">Valor sugerido<div className="relative"><span className="absolute left-3 top-3 text-slate-400">R$</span><input type="number" min="0" value={event.suggested_gift_value ?? ''} disabled={locked} onChange={(e) => void updateEvent('suggested_gift_value', e.target.value)} className="field pl-10" /></div></label></div><div className="rounded-xl bg-emerald-50 p-4 text-sm text-pine"><p className="font-bold">🔒 {locked ? 'Sorteio concluído' : 'Sorteio pendente'}</p><p className="mt-1 text-emerald-800">{revealed.length} de {participants.length} participantes já revelaram.</p></div>{locked ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Participantes, evento e restrições estão bloqueados.</p> : <><button disabled={!dataReady || participants.length < 2} onClick={() => void confirmDraw()} className="w-full rounded-xl bg-pine px-4 py-3 font-bold text-white hover:bg-emerald-950 disabled:cursor-not-allowed disabled:opacity-50">Realizar sorteio definitivo</button><p className="text-xs text-slate-500">A distribuição deve ser feita por uma pessoa de confiança; este painel não recebe tokens individuais.</p></>}</aside></div>{message && <p role="status" className="mx-auto max-w-5xl px-5 pb-4 text-sm font-bold text-pine">{message}</p>}<footer className="mx-auto max-w-5xl px-5 pb-8 text-center text-xs text-slate-400">Links individuais são acessados em /reveal/[token]</footer></main>
}
