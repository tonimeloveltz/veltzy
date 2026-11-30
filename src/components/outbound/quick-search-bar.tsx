import { useState, type FormEvent } from 'react'
import { Loader2, MapPin, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuthStore } from '@/stores/auth.store'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { useOutboundQuickSearch } from '@/hooks/use-outbound-quick-search'
import { DEFAULT_ICP } from '@/lib/outbound-search-progress'
import type { OutboundSearch } from '@/types/outbound'

const QUICK = '__quick__'

// Preferência por pessoa (última campanha usada). localStorage pode falhar (aba privada): degrada para a mais recente.
const lastKey = (companyId: string | undefined) => `veltzy:outbound:last-campaign:${companyId ?? ''}`
const readLast = (companyId: string | undefined): string | null => {
  try { return localStorage.getItem(lastKey(companyId)) } catch { return null }
}
const writeLast = (companyId: string | undefined, id: string) => {
  try { localStorage.setItem(lastKey(companyId), id) } catch { /* sem persistência */ }
}

interface QuickSearchBarProps {
  onCreated: (search: OutboundSearch) => void
}

export const QuickSearchBar = ({ onCreated }: QuickSearchBarProps) => {
  const companyId = useAuthStore((s) => s.company?.id)
  const { data: campaigns, isLoading } = useOutboundCampaigns()
  const quick = useOutboundQuickSearch()
  const [niche, setNiche] = useState('')
  const [region, setRegion] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [icp, setIcp] = useState(DEFAULT_ICP)

  // Seleção efetiva: escolha da pessoa > última usada (se ainda existe) > mais recente > busca rápida.
  const last = readLast(companyId)
  const fallback = campaigns?.find((c) => c.id === last)?.id ?? campaigns?.[0]?.id ?? QUICK
  const selected = picked ?? fallback
  const isQuick = selected === QUICK

  const canSubmit = niche.trim() && region.trim() && (!isQuick || icp.trim()) && !quick.isPending

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    quick.mutate(
      { niche: niche.trim(), region: region.trim(), campaignId: isQuick ? undefined : selected, icp },
      {
        onSuccess: (search) => {
          writeLast(companyId, search.campaign_id)
          setPicked(search.campaign_id)
          onCreated(search)
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border p-4">
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="O que buscar (ex.: dentista)" className="pl-9" aria-label="O que buscar" />
        </div>
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Onde (ex.: Campinas, SP)" className="pl-9" aria-label="Onde" />
        </div>
        <Button type="submit" disabled={!canSubmit}>
          {quick.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
          Buscar
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Perfil de cliente:</span>
        <Select value={selected} onValueChange={setPicked} disabled={isLoading}>
          <SelectTrigger className="h-9 w-full sm:w-72"><SelectValue /></SelectTrigger>
          <SelectContent>
            {campaigns?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            <SelectItem value={QUICK}>Nova busca rápida</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isQuick && (
        <div className="space-y-1.5">
          <Label htmlFor="quick-icp">Que tipo de empresa é um bom cliente?</Label>
          <Textarea id="quick-icp" rows={2} value={icp} onChange={(e) => setIcp(e.target.value)} />
          <p className="text-xs text-muted-foreground">A IA dá uma nota de 0 a 100 para cada empresa comparando com este texto.</p>
        </div>
      )}
    </form>
  )
}
