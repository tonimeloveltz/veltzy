import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useOutboundFunnel } from '@/hooks/use-outbound-funnel'
import { FUNNEL_COLUMNS, formatUsd, type FunnelColumn } from '@/lib/outbound-labels'

interface FunnelPanelProps {
  campaignId: string | null
  from: string
  to: string
  selected: FunnelColumn['key'] | null
  onSelect: (column: FunnelColumn) => void
}

/** 7 colunas cumulativas (empresas distintas com evento daquele tipo no período). */
export const FunnelPanel = ({ campaignId, from, to, selected, onSelect }: FunnelPanelProps) => {
  const { data, isLoading } = useOutboundFunnel(campaignId, from, to)

  if (isLoading) {
    return <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">{FUNNEL_COLUMNS.map((c) => <Skeleton key={c.key} className="h-24" />)}</div>
  }

  const base = data?.found ?? 0
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {FUNNEL_COLUMNS.map((col) => {
          const value = data?.[col.key] ?? 0
          const pct = base > 0 && col.key !== 'found' ? Math.round((value / base) * 100) : null
          return (
            <button
              key={col.key}
              type="button"
              onClick={() => onSelect(col)}
              className={cn(
                'rounded-lg border p-4 text-left transition-colors hover:bg-accent',
                selected === col.key && 'bg-primary/10',
              )}
            >
              <p className="text-xs text-muted-foreground">{col.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
              <p className="text-xs text-muted-foreground">{pct === null ? ' ' : `${pct}% das encontradas`}</p>
            </button>
          )
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        Descartadas no período: <span className="tabular-nums">{data?.discarded ?? 0}</span> · Custo de IA no período: <span className="tabular-nums">{formatUsd(data?.cost_usd ?? 0)}</span>
      </p>
    </div>
  )
}
