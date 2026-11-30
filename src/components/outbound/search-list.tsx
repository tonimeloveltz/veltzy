import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  useCancelOutboundSearch, useHideOutboundSearch, useRepeatOutboundSearch, useStopOutboundSearch,
} from '@/hooks/use-outbound-searches'
import { formatDateTime, searchStatusText } from '@/lib/outbound-labels'
import { isSearchOpen } from '@/lib/outbound-search-progress'
import type { OutboundSearch } from '@/types/outbound'

interface SearchListProps {
  searches: OutboundSearch[]
  currentId: string | null
  onSelect: (id: string) => void
  /** Centraliza o mapa no círculo da busca. */
  onShowOnMap: (id: string) => void
  isAdmin: boolean
}

/** "Suas buscas" com status ao vivo e ações por busca. */
export const SearchList = ({ searches, currentId, onSelect, onShowOnMap, isAdmin }: SearchListProps) => {
  const cancel = useCancelOutboundSearch()
  const stop = useStopOutboundSearch()
  const repeat = useRepeatOutboundSearch()
  const hide = useHideOutboundSearch()

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">Suas buscas</h2>
      {searches.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma busca ainda. A primeira aparece aqui.</p>
      ) : (
        <div className="space-y-1">
          {searches.map((s) => {
            const open = isSearchOpen(s.status)
            return (
              <div key={s.id} className={cn('flex items-center gap-1 rounded-md p-2 text-sm hover:bg-accent', s.id === currentId && 'bg-primary/10')}>
                <button type="button" onClick={() => onSelect(s.id)} className="min-w-0 flex-1 text-left">
                  <p className="truncate font-medium">{s.query}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className={cn(open && 'text-primary')}>{searchStatusText(s)}</span> · {formatDateTime(s.created_at)}
                  </p>
                </button>
                {isAdmin && s.status === 'running' && (
                  <Button variant="ghost" size="sm" disabled={stop.isPending} onClick={() => stop.mutate(s.id)}>Parar</Button>
                )}
                {isAdmin && s.status === 'queued' && (
                  <Button variant="ghost" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(s.id)}>Cancelar</Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Mais ações">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onShowOnMap(s.id)}>Ver no mapa</DropdownMenuItem>
                    {isAdmin && (
                      <>
                        <DropdownMenuItem disabled={repeat.isPending} onClick={() => repeat.mutate(s)}>Repetir busca</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem disabled={open || hide.isPending} onClick={() => hide.mutate(s.id)}>Remover da lista</DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
