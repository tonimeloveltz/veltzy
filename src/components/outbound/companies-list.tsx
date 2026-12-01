import { useState } from 'react'
import { Building2 } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useOutboundCompanies } from '@/hooks/use-outbound-companies'
import { companyOriginText, companyStageLabel } from '@/lib/outbound-labels'
import { SearchFilter, ALL_SEARCHES } from '@/components/outbound/search-filter'
import { CompanyDossierSheet } from '@/components/outbound/company-dossier-sheet'
import { NetworkBadge } from '@/components/outbound/network-badge'
import type { OutboundCompanyStage, OutboundCompanyWithContacts } from '@/types/outbound'

interface CompaniesListProps {
  campaignId: string | null
  stages: OutboundCompanyStage[]
  from: string
  to: string
  title: string
}

export const CompaniesList = ({ campaignId, stages, from, to, title }: CompaniesListProps) => {
  const [searchId, setSearchId] = useState(ALL_SEARCHES)
  const { data: companies, isLoading } = useOutboundCompanies({
    campaignId: campaignId ?? undefined,
    searchId: searchId === ALL_SEARCHES ? undefined : searchId,
    stages,
    from,
    to,
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = companies?.find((c) => c.id === selectedId) ?? null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}{companies ? ` (${companies.length})` : ''}</h2>
        <SearchFilter campaignId={campaignId} value={searchId} onChange={setSearchId} />
      </div>
      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : !companies?.length ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-12 text-center">
          <Building2 className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nenhuma empresa nesta etapa no período.</p>
        </div>
      ) : (
        <div className="divide-y rounded-lg border">
          {companies.map((c) => (
            <CompanyRow key={c.id} company={c} onOpen={() => setSelectedId(c.id)} />
          ))}
        </div>
      )}
      <CompanyDossierSheet company={selected} onClose={() => setSelectedId(null)} />
    </div>
  )
}

const CompanyRow = ({ company, onOpen }: { company: OutboundCompanyWithContacts; onOpen: () => void }) => {
  const primary = company.contacts?.find((p) => p.is_primary && !p.deleted_at) ?? company.contacts?.find((p) => !p.deleted_at)
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 p-4 text-left hover:bg-accent">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate font-medium">{company.name}</p>
          <NetworkBadge domain={company.domain} />
        </div>
        <p className="truncate text-sm text-muted-foreground">
          {[company.category, company.address?.city].filter(Boolean).join(' · ') || 'Sem categoria'}
          {primary?.full_name ? ` · ${primary.full_name}${primary.role ? ` (${primary.role})` : ''}` : ''}
        </p>
        <p className="truncate text-xs text-muted-foreground">{companyOriginText(company)}</p>
      </div>
      <span className="hidden text-sm text-muted-foreground sm:inline">{companyStageLabel[company.stage]}</span>
      <span className="w-12 text-right text-lg font-semibold tabular-nums">{company.score ?? '–'}</span>
    </button>
  )
}
