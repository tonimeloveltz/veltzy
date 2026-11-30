import { useState } from 'react'
import { Search } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useRoles } from '@/hooks/use-roles'
import { useOutboundSearches } from '@/hooks/use-outbound-searches'
import { useOutboundCompanies } from '@/hooks/use-outbound-companies'
import { queueAheadOf, searchProgress } from '@/lib/outbound-search-progress'
import { QuickSearchBar } from '@/components/outbound/quick-search-bar'
import { SearchProgressCard } from '@/components/outbound/search-progress-card'
import { SearchResultsTable } from '@/components/outbound/search-results-table'
import { PreviousSearches } from '@/components/outbound/previous-searches'
import { CompanyDossierSheet } from '@/components/outbound/company-dossier-sheet'

/** Aba padrão: busca direta estilo Google Maps, progresso ao vivo e resultados. */
export const SearchTab = () => {
  const { isAdmin } = useRoles()
  const { data: searches, isLoading } = useOutboundSearches({ limit: 20 })
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [openCompanyId, setOpenCompanyId] = useState<string | null>(null)

  // Busca exibida: a escolhida, ou a mais recente.
  const current = searches?.find((s) => s.id === pickedId) ?? searches?.[0] ?? null
  const { data: companies } = useOutboundCompanies({ searchId: current?.id, limit: 500 }, !!current)
  const list = current ? companies ?? [] : []
  const progress = current ? searchProgress(current, list, queueAheadOf(current, searches ?? [])) : null
  const openCompany = list.find((c) => c.id === openCompanyId) ?? null

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="min-w-0 space-y-4">
        {isAdmin ? (
          <QuickSearchBar onCreated={(s) => setPickedId(s.id)} />
        ) : (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">Só administradores podem pedir buscas. Você acompanha os resultados aqui.</p>
        )}

        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : current && progress ? (
          <>
            <SearchProgressCard search={current} progress={progress} />
            {list.length > 0 && <SearchResultsTable companies={list} onOpen={setOpenCompanyId} />}
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-16 text-center">
            <Search className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium">Faça a primeira busca</p>
            <p className="max-w-sm text-sm text-muted-foreground">Diga o que buscar e onde. A IA dá uma nota para cada empresa e encontra quem decide.</p>
          </div>
        )}
      </div>

      <aside className="min-w-0">
        <PreviousSearches searches={searches ?? []} currentId={current?.id ?? null} onSelect={setPickedId} />
      </aside>

      <CompanyDossierSheet company={openCompany} onClose={() => setOpenCompanyId(null)} />
    </div>
  )
}
