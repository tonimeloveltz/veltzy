import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { useRoles } from '@/hooks/use-roles'
import { useIsMobile } from '@/hooks/use-mobile'
import { reverseGeocode, useGeocode } from '@/hooks/use-geocode'
import { useSearchForm } from '@/hooks/use-search-form'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { useOutboundSearches, useSearchCompanies } from '@/hooks/use-outbound-searches'
import { useOutboundQuickSearch } from '@/hooks/use-outbound-quick-search'
import { companySituation, queueInfoOf, searchProgress, type CompanySituation } from '@/lib/outbound-search-progress'
import { QTY_OPTIONS, QUICK_PROFILE, zoomForKm } from '@/lib/outbound-place'
import { downloadCompaniesCsv } from '@/lib/outbound-export'
import type { MapCircle, MapItem } from '@/components/outbound/search-map'
import { SearchForm } from '@/components/outbound/search-form'
import { SearchList } from '@/components/outbound/search-list'
import { LiveBar } from '@/components/outbound/live-bar'
import { SituationLegend } from '@/components/outbound/situation-legend'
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
  const { value } = form
  const geocode = useGeocode(value.pinned ? '' : value.location)
  const quick = useOutboundQuickSearch()
  const [view, setView] = useState<View>('map')
  const [pickedId, setPickedId] = useState<string | null>(null)
  // true: o mapa mostra o círculo da busca exibida; false: o do formulário (montando uma busca).
  const [showSearchArea, setShowSearchArea] = useState(true)
  const [fitNonce, setFitNonce] = useState(0)
  const [situation, setSituation] = useState<CompanySituation | null>(null)
  const [openCompanyId, setOpenCompanyId] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null)

  const current = searches?.find((s) => s.id === pickedId) ?? searches?.[0] ?? null
  const { data: companies } = useSearchCompanies(current?.id)
  const allItems = useMemo<MapItem[]>(
    () => (current ? (companies ?? []).map((c) => ({ company: c, situation: companySituation(c, current.status) })) : []),
    [companies, current],
  )
  const visibleItems = useMemo(() => (situation ? allItems.filter((i) => i.situation === situation) : allItems), [allItems, situation])
  const counts = useMemo(() => {
    const c = { good: 0, analyzing: 0, waiting: 0, discarded: 0, known: 0 }
    for (const i of allItems) c[i.situation] += 1
    return c
  }, [allItems])
  const progress = current ? searchProgress(current, companies ?? [], queueInfoOf(current, searches ?? [])) : null

  // Centro do formulário: ponto escolhido no mapa > local digitado (Nominatim).
  const formGeo = value.pinned ?? geocode.geo
  const circle = useMemo<MapCircle | null>(() => {
    if (!showSearchArea && formGeo) return { lat: formGeo.lat, lon: formGeo.lon, km: value.radiusKm }
    if (showSearchArea && current?.lat != null && current?.lon != null) return { lat: current.lat, lon: current.lon, km: (current.radius_m ?? 5000) / 1000 }
    return null
  }, [showSearchArea, formGeo, value.radiusKm, current])
  const editingArea = !showSearchArea && !!formGeo
  const fitKey = editingArea ? `form:${formGeo?.lat},${formGeo?.lon}:${fitNonce}` : `search:${current?.id}:${fitNonce}`

  const onFormChange: typeof form.patch = (p) => {
    if (p.location !== undefined || p.radiusKm !== undefined) setShowSearchArea(false)
    form.patch(p)
  }

  const pickCenter = useCallback(async (lat: number, lon: number) => {
    setShowSearchArea(false)
    form.patch({ pinned: { lat, lon, label: 'Buscando o nome do local...' }, location: '' })
    const label = await reverseGeocode(lat, lon)
    form.patch({ pinned: { lat, lon, label }, location: label })
  }, [form])

  const terms = parseTerms(value.terms)
  const isQuick = value.profile === QUICK_PROFILE
  const missing = !isAdmin ? 'Só administradores podem buscar'
    : !terms.length ? 'Diga o que buscar'
    : !value.location.trim() && !value.pinned ? 'Diga onde buscar ou clique no mapa'
    : geocode.loading ? 'Procurando o local...'
    : isQuick && !value.icp.trim() ? 'Descreva o que é um bom cliente'
    : null

  const submit = () => {
    if (missing || quick.isPending) return
    const qty = QTY_OPTIONS[value.qty]
    const region = value.pinned?.label ?? value.location.trim()
    quick.mutate(
      {
        niches: terms,
        region,
        campaignId: isQuick ? undefined : value.profile,
        icp: value.icp,
        icpChanged: form.icpChanged,
        geo: formGeo ? { location_label: formGeo.label, lat: formGeo.lat, lon: formGeo.lon, radius_m: value.radiusKm * 1000, zoom: zoomForKm(value.radiusKm) } : null,
        depth: qty.depth,
        maxTimeSeconds: qty.maxTime,
        targetQty: value.qty,
      },
      {
        onSuccess: (rows) => {
          if (!rows[0]) return
          form.afterSearch(rows[0].campaign_id)
          setPickedId(rows[0].id)
          setSituation(null)
          setShowSearchArea(true) // campos mantêm o valor; o mapa passa a mostrar a área da busca criada
        },
      },
    )
  }

  const selectSearch = (id: string) => {
    setPickedId(id)
    setSituation(null)
    setShowSearchArea(true)
  }
  const showSearchOnMap = (id: string) => {
    selectSearch(id)
    setView('map')
    setFitNonce((n) => n + 1)
  }
  const showCompanyOnMap = (id: string) => {
    setView('map')
    setFocus({ id, nonce: Date.now() })
  }
  const failed = current?.status === 'failed' || current?.status === 'blocked'
  const openCompany = companies?.find((c) => c.id === openCompanyId) ?? null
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
            <SearchForm value={value} onChange={onFormChange} geocode={geocode} campaigns={campaigns ?? []}
              missing={missing} pending={quick.isPending} onSubmit={submit} />
          ) : (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">Só administradores podem pedir buscas. Você acompanha os resultados aqui.</p>
          )}
          <SearchList searches={searches ?? []} currentId={current?.id ?? null} onSelect={selectSearch} onShowOnMap={showSearchOnMap} isAdmin={isAdmin} />
        </div>
      </aside>

      <div className={cn('relative h-[60vh] overflow-hidden rounded-lg border lg:absolute lg:inset-0 lg:h-auto lg:rounded-none lg:border-0', view === 'board' && isMobile && 'hidden')}>
        <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-muted" />}>
          <SearchMap circle={circle} editable={editingArea && isAdmin} fitKey={fitKey} items={visibleItems}
            onOpenDossier={setOpenCompanyId} onPickCenter={isAdmin ? pickCenter : undefined}
            onRadiusChange={(km) => onFormChange({ radiusKm: km })} focus={focus} leftInset={leftInset} />
        </Suspense>
      </div>

      {view === 'map' && current && progress && (
        <div className="z-10 space-y-2 lg:absolute lg:right-3 lg:top-3" style={isMobile ? undefined : { left: leftInset + 12 }}>
          <LiveBar progress={progress} failed={failed} canDownload={progress.done && allItems.length > 0}
            onDownload={() => downloadCompaniesCsv(allItems, current.query)} onShowBoard={() => setView('board')} />
          {allItems.length > 0 && <div className="flex"><SituationLegend counts={counts} active={situation} onToggle={setSituation} /></div>}
        </div>
      )}

      {view === 'board' && (
        <main className="z-10 rounded-lg border bg-background lg:absolute lg:inset-y-0 lg:right-0 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:border-l" style={isMobile ? undefined : { left: leftInset + 12 }}>
          <ResultsBoard search={current} allItems={allItems} situation={situation} onSituation={setSituation}
            onOpenDossier={setOpenCompanyId} onShowOnMap={showCompanyOnMap} />
        </main>
      )}

      <CompanyDossierSheet company={openCompany} onClose={() => setOpenCompanyId(null)} />
    </div>
  )
}
