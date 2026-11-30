import { cn } from '@/lib/utils'
import { SITUATIONS, situationDot, situationLabel, type CompanySituation, type SituationCounts } from '@/lib/outbound-search-progress'

interface SituationLegendProps {
  counts: SituationCounts
  active: CompanySituation | null
  onToggle: (s: CompanySituation | null) => void
}

/** Legenda com contagem por situação; clique filtra pinos e tabela (clique de novo limpa). */
export const SituationLegend = ({ counts, active, onToggle }: SituationLegendProps) => (
  <div className="flex flex-wrap gap-1 rounded-lg border bg-background p-1 shadow-md">
    {SITUATIONS.map((s) => (
      <button
        key={s}
        type="button"
        onClick={() => onToggle(active === s ? null : s)}
        disabled={counts[s] === 0 && active !== s}
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2 py-1 text-xs disabled:opacity-40',
          active === s ? 'bg-primary/10 font-medium' : 'hover:bg-accent',
        )}
      >
        <span className={cn('h-2.5 w-2.5 rounded-full', situationDot[s])} />
        {situationLabel[s]} <span className="tabular-nums text-muted-foreground">{counts[s]}</span>
      </button>
    ))}
  </div>
)
