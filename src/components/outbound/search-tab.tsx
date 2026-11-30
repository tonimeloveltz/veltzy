import { lazy, Suspense, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { useRoles } from '@/hooks/use-roles'
import { useIsMobile } from '@/hooks/use-mobile'
import { useGeocode } from '@/hooks/use-geocode'
import { useSearchForm } from '@/hooks/use-search-form'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { useOutboundSearches } from '@/hooks/use-outbound-searches'
import { useOutboundCompanies } from '@/hooks/use-outbound-companies'
import { useOutboundQuickSearch } from '@/hooks/use-outbound-quick-search'
import { queueAheadOf, searchProgress } from '@/lib/outbound-search-progress'
import { QTY_OPTIONS, QUICK_PROFILE, zoomForKm } from '@/lib/outbound-place'
import { downloadCompaniesCsv } from '@/lib/outbound-export'
import type { MapCircle } from '@/components/outbound/search-map'
import { SearchForm } from '@/components/outbound/search-form'
import { SearchList } from '@/components/outbound/search-list'
import { LiveBar } from '@/components/outbound/live-bar'
import { ResultsBoard } from '@/components/outbound/results-board'
import { CompanyDossierSheet } from '@/components/outbound/company-dossier-sheet'

const SearchMap = lazy(() => import('@/components/outbound/search-map'))

type View = 'map' | 'board'
const PANEL_WIDTH = 372

const parseTerms = (text: string) => [...new Set(text.split(',').map((t) => t.trim()).filter(Boolean))]

/** Aba Buscar com a interface do Prospecta: mapa, painel lateral, buscas ao vivo e Painel (tabela). */
export const SearchTab = () => {
  const { isAdmin } = useRoles()
  const isMobile = useIsMobile()
  const { data: campaigns } = useOutboundCampaigns()
  const { data: searches } = useOutboundSearches({ limit: 20 })
  const form = useSearchForm(campaigns)
  const geocode = useGeocode(form.value.location)
  const quick = useOutboundQuickSearch()
  const [view, setView] = useState<View>('map')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [openCompanyId, setOpenCompanyId] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null)

  const current = searches?.find((s) => s.id === pickedId) ?? searches?.[0] ?? null
  const { data: companiesData } = useOutboundCompanies({ searchId: current?.id, limit: 1000 }, !!current)
  const companies = useMemo(() => (current ? companiesData ?? [] : []), [current, companiesData])
  const progress = current ? searchProgress(current, companies, queueAheadOf(current, searches ?? [])) : null

  // Círculo: o local digitado enquanto se monta a busca; senão, o da busca exibida.
  const typing = !!form.value.location.trim()
  const circle = useMemo<MapCircle | null>(() => {
    if (typing && geocode.geo) return { lat: geocode.geo.lat, lon: geocode.geo.lon, km: form.value.radiusKm }
    if (!typing && current?.lat != null && current?.lon != null) return { lat: current.lat, lon: current.lon, km: (current.radius_m ?? 5000) / 1000 }
    return null
  }, [typing, geocode.geo, form.value.radiusKm, current])
  const fitKey = typing ? `geo:${geocode.geo?.lat},${geocode.geo?.lon},${form.value.radiusKm}` : `search:${current?.id}`

  const terms = parseTerms(form.value.terms)
  const isQuick = form.value.profile === QUICK_PROFILE
  const canSubmit = isAdmin && terms.length > 0 && !!form.value.location.trim() && (!isQuick || !!form.value.icp.trim()) && !geocode.loading

  const submit = () => {
    if (!canSubmit || quick.isPending) return
    const qty = QTY_OPTIONS[form.value.qty]
    const geo = geocode.geo
    quick.mutate(
      {
        niches: terms,
        region: form.value.location.trim(),
        campaignId: isQuick ? undefined : form.value.profile,
        icp: form.value.icp,
        geo: geo ? { location_label: geo.label, lat: geo.lat, lon: geo.lon, radius_m: form.value.radiusKm * 1000, zoom: zoomForKm(form.value.radiusKm) } : null,
        depth: qty.depth,
        maxTimeSeconds: qty.maxTime,
        targetQty: form.value.qty,
      },
      {
        onSuccess: (rows) => {
          if (!rows[0]) return
          form.rememberCampaign(rows[0].campaign_id)
          setPickedId(rows[0].id)
          form.patch({ location: '' }) // passa a mostrar o círculo da busca criada
        },
      },
    )
  }

  const select = (id: string) => {
    setPickedId(id)
    if (form.value.location.trim()) form.patch({ location: '' })
  }
  const showOnMap = (id: string) => {
    setView('map')
    setFocus({ id, nonce: Date.now() })
  }
  const failed = current?.status === 'failed' || current?.status === 'blocked'
  const openCompany = companies.find((c) => c.id === openCompanyId) ?? null
  const leftInset = isMobile ? 0 : PANEL_WIDTH + 12

  return (
    <div className="flex flex-col gap-3 lg:relative lg:block lg:h-[calc(100dvh-12rem)] lg:min-h-[620px] lg:overflow-hidden lg:rounded-lg lg:border">
      <aside className="z-10 flex flex-col rounded-lg border bg-background lg:absolute lg:inset-y-3 lg:left-3 lg:shadow-lg" style={isMobile ? undefined : { width: PANEL_WIDTH }}>
        <header className="flex items-center justify-between gap-2 border-b p-3">
          <div>
            <p className="font-semibold">Buscar empresas</p>
            <p className="text-xs text-muted-foreground">No Google Maps, com nota da IA</p>
          </div>
          <div className="flex rounded-md bg-muted p-0.5 text-sm">
            {(['map', 'board'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)}
                className={cn('rounded px-3 py-1', view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}>
                {v === 'map' ? 'Mapa' : 'Painel'}
              </button>
            ))}
          </div>
        </header>
        <div className="space-y-5 overflow-y-auto p-3 lg:flex-1">
          {isAdmin ? (
            <SearchForm value={form.value} onChange={form.patch} geocode={geocode} campaigns={campaigns ?? []}
              canSubmit={canSubmit} pending={quick.isPending} onSubmit={submit} />
          ) : (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">Só administradores podem pedir buscas. Você acompanha os resultados aqui.</p>
          )}
          <SearchList searches={searches ?? []} currentId={current?.id ?? null} onSelect={select} canCancel={isAdmin} />
        </div>
      </aside>

      <div className={cn('relative h-[60vh] overflow-hidden rounded-lg border lg:absolute lg:inset-0 lg:h-auto lg:rounded-none lg:border-0', view === 'board' && isMobile && 'hidden')}>
        <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-muted" />}>
          <SearchMap circle={circle} fitKey={fitKey} companies={companies} onOpenDossier={setOpenCompanyId} focus={focus} leftInset={leftInset} />
        </Suspense>
      </div>

      {view === 'map' && current && progress && (
        <div className="z-10 lg:absolute lg:right-3 lg:top-3 lg:flex lg:justify-start" style={isMobile ? undefined : { left: leftInset + 12 }}>
          <LiveBar progress={progress} failed={failed} canDownload={progress.done && companies.length > 0}
            onDownload={() => downloadCompaniesCsv(companies, current.query)} />
        </div>
      )}

      {view === 'board' && (
        <main className="z-10 rounded-lg border bg-background lg:absolute lg:inset-y-0 lg:right-0 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:border-l" style={isMobile ? undefined : { left: leftInset + 12 }}>
          <ResultsBoard search={current} companies={companies} onOpenDossier={setOpenCompanyId} onShowOnMap={showOnMap} />
        </main>
      )}

      <CompanyDossierSheet company={openCompany} onClose={() => setOpenCompanyId(null)} />
    </div>
  )
}
