import { useState } from 'react'
import { ChevronDown, ChevronRight, Pencil, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { campaignStatusLabel } from '@/lib/outbound-labels'
import { SearchesBlock } from '@/components/outbound/searches-block'
import type { OutboundCampaign, OutboundCampaignStatus } from '@/types/outbound'

const statusTone: Record<OutboundCampaignStatus, string> = {
  draft: 'bg-muted text-muted-foreground',
  active: 'bg-primary/15 text-primary',
  paused: 'bg-accent text-accent-foreground',
  archived: 'bg-muted text-muted-foreground',
}

interface CampaignRowProps {
  campaign: OutboundCampaign
  isAdmin: boolean
  onEdit: () => void
  onSearch: () => void
}

export const CampaignRow = ({ campaign: c, isAdmin, onEdit, onSearch }: CampaignRowProps) => {
  const [expanded, setExpanded] = useState(false)
  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setExpanded((v) => !v)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
          {expanded ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-medium">{c.name}</span>
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', statusTone[c.status])}>
                {campaignStatusLabel[c.status]}
              </span>
            </div>
            <p className="truncate text-sm text-muted-foreground">
              {c.niches.join(', ')} · {c.regions.join(', ')} · nota mínima {c.min_score}
            </p>
          </div>
        </button>
        {isAdmin && (
          <div className="flex gap-2">
            <Button size="sm" onClick={onSearch}>
              <Search className="mr-1.5 h-4 w-4" /> Buscar empresas
            </Button>
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil className="mr-1.5 h-4 w-4" /> Editar
            </Button>
          </div>
        )}
      </div>
      {expanded && (
        <div className="pl-6">
          <SearchesBlock campaignId={c.id} limit={20} title="Buscas" />
        </div>
      )}
    </div>
  )
}
