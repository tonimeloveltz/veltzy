import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useCancelOutboundSearch } from '@/hooks/use-outbound-searches'
import { formatDateTime, searchStatusText } from '@/lib/outbound-labels'
import type { OutboundSearch } from '@/types/outbound'

interface SearchListProps {
  searches: OutboundSearch[]
  currentId: string | null
  onSelect: (id: string) => void
  canCancel: boolean
}

/** "Suas buscas" com status ao vivo; clique troca a busca exibida no mapa e no painel. */
export const SearchList = ({ searches, currentId, onSelect, canCancel }: SearchListProps) => {
  const cancel = useCancelOutboundSearch()
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">Suas buscas</h2>
      {searches.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma busca ainda. A primeira aparece aqui.</p>
      ) : (
        <div className="space-y-1">
          {searches.map((s) => {
            const running = s.status === 'queued' || s.status === 'running'
            return (
              <div key={s.id} className={cn('flex items-center gap-2 rounded-md p-2 text-sm hover:bg-accent', s.id === currentId && 'bg-primary/10')}>
                <button type="button" onClick={() => onSelect(s.id)} className="min-w-0 flex-1 text-left">
                  <p className="truncate font-medium">{s.query}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className={cn(running && 'text-primary')}>{searchStatusText(s)}</span> · {formatDateTime(s.created_at)}
                  </p>
                </button>
                {canCancel && s.status === 'queued' && (
                  <Button variant="ghost" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(s.id)}>Cancelar</Button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
