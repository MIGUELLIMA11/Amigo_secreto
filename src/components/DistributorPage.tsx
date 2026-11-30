import { useEffect, useState } from 'react'
import { eventId, supabase } from '../lib/supabase'
import { invitationMessage, whatsappLink } from '../lib/whatsapp'
import type { EventSettings } from '../lib/event'

type DistributorPerson = { id: string; name: string; whatsapp: string }
type LinkRow = { participantId: string; token: string }

function responseStatus(error: unknown) {
  if (!error || typeof error !== 'object' || !('context' in error)) return undefined
  return (error as { context?: { status?: number } }).context?.status
}

export function DistributorPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [people, setPeople] = useState<DistributorPerson[]>([])
  const [event, setEvent] = useState<EventSettings>()
  const [links, setLinks] = useState<LinkRow[]>([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string>()
  const [dataLoading, setDataLoading] = useState(false)
  const [dataReady, setDataReady] = useState(false)

  async function loadData() {
    if (!supabase) return
    setDataLoading(true); setDataReady(false); setError('')
    try {
      const { data, error: loadError } = await supabase.functions.invoke('distribute-invites', { body: { eventId } })
      if (loadError || !data) throw loadError ?? new Error('Evento indisponível.')
      setPeople(data.participants as DistributorPerson[])
      setEvent(data.event as EventSettings)
      setDataReady(true)
    } catch (loadError) {
      setError(responseStatus(loadError) === 401 || responseStatus(loadError) === 403
        ? 'Acesso não autorizado a este evento.'
        : 'Não foi possível carregar o evento.')
      throw loadError
    } finally { setDataLoading(false) }
  }

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return
      setSignedIn(true)
      try { await loadData() } catch { /* loadData presents the specific error */ }
    })
  }, [])

  async function signIn(formEvent: React.FormEvent) {
    formEvent.preventDefault()
    if (!supabase) return
    setError('')
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) setError('Conta do distribuidor inválida.')
    else {
      setSignedIn(true)
      try { await loadData() } catch { /* loadData presents the specific error */ }
    }
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    setSignedIn(false); setPeople([]); setEvent(undefined); setLinks([]); setDataReady(false); setError('')
  }

  async function generateLink(participantId: string) {
    if (!supabase || !dataReady || !event) return
    if (event.draw_status !== 'completed') {
      setError('Aguardando a realização do sorteio.')
      return
    }
    setBusyId(participantId); setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('distribute-invites', { body: { eventId, participantId } })
      if (invokeError || !data?.link) throw invokeError ?? new Error('Convite indisponível.')
      setLinks((current) => [...current.filter(({ participantId: id }) => id !== participantId), data.link as LinkRow])
    } catch { setError('Não foi possível gerar o convite deste participante.') }
    finally { setBusyId(undefined) }
  }

  if (!supabase) return <main className="grid min-h-screen place-items-center bg-cream p-5"><p className="text-pine">Configure o Supabase para usar a distribuição segura.</p></main>
  if (!signedIn) return <main className="grid min-h-screen place-items-center bg-cream p-5"><form onSubmit={(eventForm) => void signIn(eventForm)} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm"><p className="text-sm font-bold uppercase tracking-wider text-berry">Distribuição segura</p><h1 className="font-display text-3xl font-bold text-pine">Entrar como distribuidor</h1><input className="field" type="email" required placeholder="E-mail autorizado" value={email} onChange={(e) => setEmail(e.target.value)} /><input className="field" type="password" required placeholder="Senha" value={password} onChange={(e) => setPassword(e.target.value)} />{error && <p role="alert" className="text-sm text-berry">{error}</p>}<button className="w-full rounded-xl bg-pine px-4 py-3 font-bold text-white">Entrar</button></form></main>
  if (dataLoading) return <main className="grid min-h-screen place-items-center bg-cream p-5"><div className="space-y-3 text-center"><p className="text-pine">Carregando dados reais do evento…</p><button onClick={() => void signOut()} className="rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine">Sair</button></div></main>
  if (!dataReady || !event) return <main className="grid min-h-screen place-items-center bg-cream p-5"><div className="space-y-3 text-center"><p role="alert" className="text-sm text-berry">{error || 'Não foi possível carregar o evento.'}</p><button onClick={() => void signOut()} className="rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine">Sair</button></div></main>

  const date = event.celebration_date ? new Date(`${event.celebration_date}T12:00:00`).toLocaleDateString('pt-BR') : 'a definir'
  const value = event.suggested_gift_value ? `R$ ${event.suggested_gift_value.toFixed(2).replace('.', ',')}` : 'a definir'
  const drawPending = event.draw_status !== 'completed'
  return <main className="min-h-screen bg-cream p-5 text-slate-800"><section className="mx-auto max-w-2xl space-y-5"><header className="flex items-start justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-wider text-berry">Pessoa de confiança</p><h1 className="font-display text-3xl font-bold text-pine">Enviar convites</h1><p className="mt-2 text-slate-600">Gere ou reenvie cada convite individualmente. Os links nunca ficam armazenados em texto puro.</p></div><button onClick={() => void signOut()} className="rounded-lg border border-pine px-3 py-2 text-sm font-bold text-pine">Sair</button></header>{drawPending && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-pine">Aguardando a realização do sorteio.</p>}{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-berry">{error}</p>}{people.length === 0 ? <div className="rounded-2xl border border-dashed border-gold bg-amber-50/50 p-6 text-center text-slate-600">Nenhum participante cadastrado ainda.</div> : <div className="space-y-3">{people.map((person) => { const link = links.find(({ participantId }) => participantId === person.id); const message = link ? invitationMessage(person.name, `${window.location.origin}/reveal/${link.token}`, date, value) : ''; return <article key={person.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm"><div><p className="font-bold text-pine">{person.name}</p><p className="text-sm text-slate-500">{person.whatsapp}</p></div>{link ? <a className="rounded-lg bg-berry px-3 py-2 text-sm font-bold text-white" target="_blank" rel="noreferrer" href={whatsappLink(person.whatsapp, message)}>Abrir WhatsApp</a> : <button onClick={() => void generateLink(person.id)} disabled={drawPending || busyId === person.id} className="rounded-lg bg-pine px-3 py-2 text-sm font-bold text-white disabled:opacity-60">{busyId === person.id ? 'Gerando…' : drawPending ? 'Aguardando sorteio' : 'Gerar convite'}</button>}</article> })}</div>}</section></main>
}
