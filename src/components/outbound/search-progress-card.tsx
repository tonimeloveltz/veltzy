import { Loader2, CheckCircle2, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useRoles } from '@/hooks/use-roles'
import { useCancelOutboundSearch } from '@/hooks/use-outbound-searches'
import { formatDateTime } from '@/lib/outbound-labels'
import type { SearchProgress } from '@/lib/outbound-search-progress'
import type { OutboundSearch } from '@/types/outbound'

interface SearchProgressCardProps {
  search: OutboundSearch
  progress: SearchProgress
}

export const SearchProgressCard = ({ search, progress }: SearchProgressCardProps) => {
  const { isAdmin } = useRoles()
  const cancel = useCancelOutboundSearch()
  const failed = search.status === 'failed' || search.status === 'blocked'
  const Icon = failed ? AlertTriangle : progress.done ? CheckCircle2 : Loader2

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{search.query}</p>
          <p className="text-xs text-muted-foreground">Pedida em {formatDateTime(search.created_at)}</p>
        </div>
        {isAdmin && search.status === 'queued' && (
          <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(search.id)}>
            Cancelar
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Icon className={failed ? 'h-4 w-4 text-destructive' : progress.done ? 'h-4 w-4 text-primary' : 'h-4 w-4 animate-spin text-muted-foreground'} />
        <span>{progress.text}</span>
      </div>
      {progress.ratio !== null && !progress.done && <Progress value={Math.round(progress.ratio * 100)} />}
    </div>
  )
}
