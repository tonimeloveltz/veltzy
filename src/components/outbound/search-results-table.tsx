import { useMemo, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { companySituation, situationLabel, type CompanySituation } from '@/lib/outbound-search-progress'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

const situationTone: Record<CompanySituation, string> = {
  analyzing: 'bg-muted text-muted-foreground',
  good: 'bg-primary/15 text-primary',
  discarded: 'bg-destructive/10 text-destructive',
}

interface SearchResultsTableProps {
  companies: OutboundCompanyWithContacts[]
  onOpen: (id: string) => void
}

const hostOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

/** Resultados da busca atual, por nota. Descartadas escondidas por padrão. */
export const SearchResultsTable = ({ companies, onOpen }: SearchResultsTableProps) => {
  const [showDiscarded, setShowDiscarded] = useState(false)
  const discardedCount = companies.filter((c) => c.stage === 'discarded').length
  const rows = useMemo(
    () =>
      companies
        .filter((c) => showDiscarded || c.stage !== 'discarded')
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name)),
    [companies, showDiscarded],
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{rows.length} {rows.length === 1 ? 'empresa' : 'empresas'}</p>
        {discardedCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Switch checked={showDiscarded} onCheckedChange={setShowDiscarded} />
            Mostrar descartadas ({discardedCount})
          </label>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Empresa</th>
              <th className="px-3 py-2 text-right font-medium">Nota</th>
              <th className="px-3 py-2 font-medium">Situação</th>
              <th className="px-3 py-2 font-medium">Quem decide</th>
              <th className="px-3 py-2 font-medium">Telefone</th>
              <th className="px-3 py-2 font-medium">Site</th>
              <th className="px-3 py-2 font-medium">Cidade</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((c) => {
              const situation = companySituation(c)
              const primary = c.contacts?.find((p) => p.is_primary && !p.deleted_at) ?? c.contacts?.find((p) => !p.deleted_at)
              return (
                <tr key={c.id} onClick={() => onOpen(c.id)} className="cursor-pointer hover:bg-accent">
                  <td className="max-w-[220px] truncate px-3 py-2 font-medium">{c.name}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{c.score ?? '–'}</td>
                  <td className="px-3 py-2">
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', situationTone[situation])}>{situationLabel[situation]}</span>
                  </td>
                  <td className="max-w-[200px] truncate px-3 py-2">
                    {primary?.full_name ? `${primary.full_name}${primary.role ? ` · ${primary.role}` : ''}` : <span className="text-muted-foreground">–</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{c.phone ?? '–'}</td>
                  <td className="max-w-[160px] truncate px-3 py-2">
                    {c.website ? (
                      <a href={c.website} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-primary hover:underline">
                        {hostOf(c.website)} <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : '–'}
                  </td>
                  <td className="max-w-[140px] truncate px-3 py-2">{c.address?.city ?? '–'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
