import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useRoles } from '@/hooks/use-roles'
import { useTeamMembers } from '@/hooks/use-team'
import { useOutboundSearches, useCancelOutboundSearch } from '@/hooks/use-outbound-searches'
import { formatDateTime, searchStatusText, searchStatusTone } from '@/lib/outbound-labels'
import type { OutboundSearch } from '@/types/outbound'

interface SearchesBlockProps {
  campaignId?: string
  limit: number
  title?: string
}

/** Buscas com status ao vivo (Realtime via useOutboundRealtime na página). */
export const SearchesBlock = ({ campaignId, limit, title }: SearchesBlockProps) => {
  const { data: searches, isLoading } = useOutboundSearches({ campaignId, limit })
  const { data: members } = useTeamMembers()
  const { isAdmin } = useRoles()
  const cancel = useCancelOutboundSearch()

  // requested_by é auth.users.id: casa com profiles.user_id.
  const nameByUserId = useMemo(() => new Map((members ?? []).map((m) => [m.user_id, m.name])), [members])
  const requesterOf = (s: OutboundSearch) =>
    s.origin === 'scheduled' ? 'automática' : (s.requested_by && nameByUserId.get(s.requested_by)) || 'manual'

  return (
    <div className="space-y-2">
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      {isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : !searches?.length ? (
        <p className="text-sm text-muted-foreground">Nenhuma busca ainda.</p>
      ) : (
        <div className="divide-y rounded-lg border">
          {searches.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.query}</p>
                <p className="text-xs text-muted-foreground">{requesterOf(s)} · {formatDateTime(s.created_at)}</p>
              </div>
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', searchStatusTone[s.status])} title={s.error ?? undefined}>
                {searchStatusText(s)}
              </span>
              {isAdmin && s.status === 'queued' && (
                <Button variant="ghost" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(s.id)}>
                  Cancelar
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
