import { Loader2, MapPin, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { QTY_OPTIONS, QUICK_PROFILE, type Qty, type SearchFormValue } from '@/lib/outbound-place'
import type { GeocodeState } from '@/hooks/use-geocode'
import type { OutboundCampaign } from '@/types/outbound'

// Input sem caixa própria dentro da caixa única O que/Onde: zera borda, fundo (input-clean tinge e troca no foco),
// outline e ring do Input base. O destaque de foco fica no contêiner (focus-within).
const BARE_INPUT =
  'h-full rounded-none border-0 bg-transparent px-0 py-0 shadow-none outline-none focus:border-0 focus:bg-transparent focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0'

interface SearchFormProps {
  value: SearchFormValue
  onChange: (patch: Partial<SearchFormValue>) => void
  geocode: GeocodeState
  campaigns: OutboundCampaign[]
  /** O que falta para buscar (vira o texto do botão desabilitado); null = pode buscar. */
  missing: string | null
  pending: boolean
  onSubmit: () => void
}

export const SearchForm = ({ value, onChange, geocode, campaigns, missing, pending, onSubmit }: SearchFormProps) => {
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      onSubmit()
    }
  }
  const hint = value.pinned
    ? `Ponto escolhido no mapa: ${value.pinned.label}`
    : !value.location.trim()
    ? <>Ex.: <b>dentista</b> em <b>Batel, Curitiba</b>. Ou clique no mapa. Várias buscas? Separe por vírgula.</>
    : geocode.loading ? 'Procurando o local no mapa...'
    : geocode.geo ? geocode.geo.label
    : geocode.notFound ? 'Não achei esse local no mapa. A busca ainda funciona, só sem raio.'
    : ''

  return (
    <div className="space-y-4">
      <div className="divide-y overflow-hidden rounded-lg border bg-background focus-within:ring-1 focus-within:ring-ring">
        <label className="flex h-11 items-center gap-2.5 px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input value={value.terms} onChange={(e) => onChange({ terms: e.target.value })} onKeyDown={onEnter}
            placeholder="O que você procura?" className={BARE_INPUT} aria-label="O que você procura?" />
        </label>
        <label className="flex h-11 items-center gap-2.5 px-3">
          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input value={value.location} onChange={(e) => onChange({ location: e.target.value })} onKeyDown={onEnter}
            placeholder="Onde? Bairro, cidade" className={BARE_INPUT} aria-label="Onde?" />
          {geocode.loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
        </label>
      </div>
      {hint && <p className={cn('-mt-2 text-xs', geocode.geo || value.pinned ? 'text-primary' : 'text-muted-foreground')}>{hint}</p>}

      <div className="space-y-4 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Quantidade</p>
            <p className="text-xs text-muted-foreground">Aproximado, leva {QTY_OPTIONS[value.qty].label}</p>
          </div>
          <div className="flex gap-1">
            {(Object.keys(QTY_OPTIONS).map(Number) as Qty[]).map((q) => (
              <button key={q} type="button" onClick={() => onChange({ qty: q })}
                className={cn('rounded-md border px-2 py-1 text-sm', value.qty === q ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}>
                {q === 200 ? '200+' : q}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Raio</p>
              <p className="text-xs text-muted-foreground">Área da busca em volta do local</p>
            </div>
            <span className="text-sm font-medium tabular-nums">{value.radiusKm} km</span>
          </div>
          <input type="range" min={1} max={30} step={1} value={value.radiusKm} aria-label="Raio em km"
            onChange={(e) => onChange({ radiusKm: Number(e.target.value) })} className="w-full accent-primary" />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Perfil de cliente</p>
          <Select value={value.profile} onValueChange={(v) => onChange({ profile: v })}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {campaigns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              <SelectItem value={QUICK_PROFILE}>Nova busca rápida</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-icp" className="text-sm">O que é um bom cliente?</Label>
          <Textarea id="profile-icp" rows={3} value={value.icp} onChange={(e) => onChange({ icp: e.target.value })}
            placeholder="Ex.: clínicas com 3 ou mais dentistas, site próprio e boas avaliações" />
          <p className="text-xs text-muted-foreground">
            A IA dá uma nota de 0 a 100 para cada empresa comparando com este texto.
            {value.profile !== QUICK_PROFILE && ' Se mudar, salvamos no perfil ao buscar.'}
          </p>
        </div>
      </div>

      <Button className="w-full" onClick={onSubmit} disabled={!!missing || pending}>
        {pending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
        {pending ? 'Enviando...' : missing ?? 'Buscar empresas'}
      </Button>
    </div>
  )
}
