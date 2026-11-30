import { cn } from '@/lib/utils'
import { formatDateTime, searchStatusText } from '@/lib/outbound-labels'
import type { OutboundSearch } from '@/types/outbound'

interface PreviousSearchesProps {
  searches: OutboundSearch[]
  currentId: string | null
  onSelect: (id: string) => void
}

/** Troca a busca exibida na aba Buscar. */
export const PreviousSearches = ({ searches, currentId, onSelect }: PreviousSearchesProps) => (
  <div className="space-y-2">
    <h2 className="text-sm font-semibold">Buscas anteriores</h2>
    {searches.length === 0 ? (
      <p className="text-sm text-muted-foreground">Nenhuma busca ainda.</p>
    ) : (
      <div className="divide-y rounded-lg border">
        {searches.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelect(s.id)}
            className={cn('block w-full p-3 text-left text-sm hover:bg-accent', s.id === currentId && 'bg-primary/10')}
          >
            <p className="truncate font-medium">{s.query}</p>
            <p className="truncate text-xs text-muted-foreground">{searchStatusText(s)} · {formatDateTime(s.created_at)}</p>
          </button>
        ))}
      </div>
    )}
  </div>
)
