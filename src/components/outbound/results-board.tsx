import { useMemo, useState } from 'react'
import { ArrowUpRight, Copy, Download, MapPin, Search } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { companySituation, situationLabel, type CompanySituation } from '@/lib/outbound-search-progress'
import { domainOf, formatRating, placeOf, siteKindOf, whatsappOf } from '@/lib/outbound-place'
import { downloadCompaniesCsv } from '@/lib/outbound-export'
import { formatDateTime } from '@/lib/outbound-labels'
import type { OutboundCompanyWithContacts, OutboundSearch } from '@/types/outbound'

type Filter = 'all' | 'nosite' | 'social' | 'whats' | 'email' | 'good' | 'discarded'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'nosite', label: 'Sem site' },
  { key: 'social', label: 'Só rede social' },
  { key: 'whats', label: 'WhatsApp' },
  { key: 'email', label: 'Com e-mail' },
  { key: 'good', label: 'Boas' },
  { key: 'discarded', label: 'Descartadas' },
]

const situationTone: Record<CompanySituation, string> = {
  analyzing: 'bg-muted text-muted-foreground',
  good: 'bg-primary/15 text-primary',
  discarded: 'bg-destructive/10 text-destructive',
}

const emailOf = (c: OutboundCompanyWithContacts) =>
  c.contacts?.find((x) => x.email && !x.deleted_at)?.email ?? placeOf(c).emails[0] ?? null

/** "Todas" esconde as descartadas; elas têm filtro próprio. */
const matches = (c: OutboundCompanyWithContacts, f: Filter): boolean => {
  const s = companySituation(c)
  if (f === 'discarded') return s === 'discarded'
  if (s === 'discarded') return false
  if (f === 'nosite') return siteKindOf(c.website) === 'none'
  if (f === 'social') return siteKindOf(c.website) === 'social'
  if (f === 'whats') return !!whatsappOf(c.phone)
  if (f === 'email') return !!emailOf(c)
  if (f === 'good') return s === 'good'
  return true
}

interface ResultsBoardProps {
  search: OutboundSearch | null
  companies: OutboundCompanyWithContacts[]
  onOpenDossier: (id: string) => void
  onShowOnMap: (id: string) => void
}

export const ResultsBoard = ({ search, companies, onOpenDossier, onShowOnMap }: ResultsBoardProps) => {
  const [filter, setFilter] = useState<Filter>('all')
  const [text, setText] = useState('')

  const rows = useMemo(() => {
    const t = text.trim().toLowerCase()
    return companies
      .filter((c) => matches(c, filter))
      .filter((c) => !t || `${c.name} ${placeOf(c).borough ?? ''} ${c.category ?? ''}`.toLowerCase().includes(t))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
  }, [companies, filter, text])

  if (!search) {
    return <p className="p-8 text-center text-sm text-muted-foreground">Escolha uma busca em <b>Suas buscas</b> pra ver as empresas aqui.</p>
  }

  const count = (pred: (c: OutboundCompanyWithContacts) => boolean) => companies.filter(pred).length
  const stats: [number, string][] = [
    [companies.length, 'Empresas'],
    [count((c) => companySituation(c) === 'good'), 'Boas'],
    [count((c) => !!whatsappOf(c.phone)), 'Com WhatsApp'],
    [count((c) => siteKindOf(c.website) === 'none'), 'Sem site'],
    [count((c) => siteKindOf(c.website) === 'social'), 'Só rede social'],
  ]

  const copyPhones = async () => {
    const phones = rows.map((c) => c.phone).filter(Boolean)
    if (!phones.length) return
    try {
      await navigator.clipboard.writeText(phones.join('\n'))
      toast.success(`${phones.length} telefones copiados`)
    } catch {
      toast.error('Não foi possível copiar')
    }
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{search.query}</h2>
          <p className="text-xs text-muted-foreground">{formatDateTime(search.created_at)}{search.location_label ? ` · ${search.location_label}` : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={copyPhones}><Copy className="mr-1.5 h-4 w-4" /> Copiar telefones</Button>
          <Button size="sm" disabled={!rows.length} onClick={() => { downloadCompaniesCsv(rows, search.query); toast.success(`${rows.length} empresas exportadas`) }}>
            <Download className="mr-1.5 h-4 w-4" /> Baixar planilha ({rows.length})
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map(([n, label]) => (
          <div key={label} className="rounded-lg border p-3">
            <p className="text-xl font-semibold tabular-nums">{n.toLocaleString('pt-BR')}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)}
              className={cn('rounded-md border px-2.5 py-1 text-sm', filter === f.key ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filtrar por nome ou bairro" className="h-9 pl-8" />
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              {['Empresa', 'Bairro', 'Google', 'Nota da IA', 'Situação', 'Quem decide', 'Telefone', 'Site', ''].map((h, i) => (
                <th key={i} className={cn('px-3 py-2 font-medium', (h === 'Google' || h === 'Nota da IA') && 'text-right')}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">
                {companies.length ? 'Nenhuma empresa nesse filtro.' : 'As empresas aparecem aqui conforme a busca anda.'}
              </td></tr>
            ) : rows.map((c) => <BoardRow key={c.id} c={c} onOpen={() => onOpenDossier(c.id)} onMap={() => onShowOnMap(c.id)} />)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const stop = (e: React.MouseEvent) => e.stopPropagation()

const BoardRow = ({ c, onOpen, onMap }: { c: OutboundCompanyWithContacts; onOpen: () => void; onMap: () => void }) => {
  const p = placeOf(c)
  const situation = companySituation(c)
  const kind = siteKindOf(c.website)
  const wa = whatsappOf(c.phone)
  const primary = c.contacts?.find((x) => x.is_primary && !x.deleted_at) ?? c.contacts?.find((x) => !x.deleted_at)
  return (
    <tr onClick={onOpen} className="cursor-pointer hover:bg-accent">
      <td className="max-w-[240px] px-3 py-2">
        <p className="truncate font-medium">{c.name}</p>
        <p className="truncate text-xs text-muted-foreground">{c.category}</p>
      </td>
      <td className="max-w-[140px] truncate px-3 py-2">{p.borough ?? ''}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {p.googleRating ? <>★ {formatRating(p.googleRating)} <span className="text-xs text-muted-foreground">({(p.googleReviews ?? 0).toLocaleString('pt-BR')})</span></> : ''}
      </td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums">{c.score ?? '–'}</td>
      <td className="px-3 py-2"><span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', situationTone[situation])}>{situationLabel[situation]}</span></td>
      <td className="max-w-[200px] truncate px-3 py-2">
        {primary?.full_name ? `${primary.full_name}${primary.role ? ` · ${primary.role}` : ''}` : <span className="text-muted-foreground">–</span>}
      </td>
      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
        {!c.phone ? <span className="text-xs text-muted-foreground">sem telefone</span>
          : wa ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" onClick={stop} className="text-primary hover:underline">{c.phone} <span className="text-[10px] font-semibold">WHATS</span></a>
          : c.phone}
      </td>
      <td className="max-w-[180px] truncate px-3 py-2">
        {kind === 'none' ? <span className="rounded bg-muted px-1.5 py-0.5 text-xs">Sem site</span> : (
          <a href={c.website!} target="_blank" rel="noopener noreferrer" onClick={stop} className="text-primary hover:underline">
            {domainOf(c.website!)}{kind === 'social' && <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">Rede social</span>}
          </a>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        <div className="flex gap-1">
          <button type="button" title="Ver no mapa" aria-label="Ver no mapa" onClick={(e) => { stop(e); onMap() }} className="rounded p-1 hover:bg-background"><MapPin className="h-4 w-4" /></button>
          {p.mapsLink && <a href={p.mapsLink} target="_blank" rel="noopener noreferrer" onClick={stop} title="Abrir no Google Maps" aria-label="Abrir no Google Maps" className="rounded p-1 hover:bg-background"><ArrowUpRight className="h-4 w-4" /></a>}
        </div>
      </td>
    </tr>
  )
}
