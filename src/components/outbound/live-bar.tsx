import { Download, Table2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import type { SearchProgress } from '@/lib/outbound-search-progress'

interface LiveBarProps {
  progress: SearchProgress
  failed: boolean
  canDownload: boolean
  onDownload: () => void
  onShowBoard: () => void
}

/** Barra ao vivo sobre o mapa durante/depois da busca. Contagem por situação fica na legenda logo abaixo. */
export const LiveBar = ({ progress, failed, canDownload, onDownload, onShowBoard }: LiveBarProps) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-background px-3 py-2 text-sm shadow-md">
    <span className={cn('h-2 w-2 shrink-0 rounded-full', failed ? 'bg-destructive' : progress.done ? 'bg-primary' : 'animate-pulse bg-primary')} />
    <span className="min-w-0 truncate">{progress.text}</span>
    {progress.ratio !== null && !progress.done && (
      <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-muted sm:block">
        <span className="block h-full bg-primary" style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
      </span>
    )}
    <div className="ml-auto flex gap-1">
      <Button variant="ghost" size="sm" onClick={onShowBoard}><Table2 className="mr-1.5 h-4 w-4" /> Ver no painel</Button>
      {canDownload && (
        <Button variant="ghost" size="sm" onClick={onDownload}><Download className="mr-1.5 h-4 w-4" /> Baixar planilha</Button>
      )}
    </div>
  </div>
)
