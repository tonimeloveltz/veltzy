import { useState } from 'react'
import { Plus, Search, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { useRoles } from '@/hooks/use-roles'
import { campaignStatusLabel } from '@/lib/outbound-labels'
import { CampaignFormDialog } from '@/components/outbound/campaign-form-dialog'
import type { OutboundCampaign, OutboundCampaignStatus } from '@/types/outbound'

const statusTone: Record<OutboundCampaignStatus, string> = {
  draft: 'bg-muted text-muted-foreground',
  active: 'bg-primary/15 text-primary',
  paused: 'bg-accent text-accent-foreground',
  archived: 'bg-muted text-muted-foreground',
}

export const CampaignsList = () => {
  const { data: campaigns, isLoading } = useOutboundCampaigns()
  // Escrita (INSERT/UPDATE) é só admin/super_admin pela RLS; gerente só vê.
  const { isAdmin } = useRoles()
  const [editing, setEditing] = useState<OutboundCampaign | null>(null)
  const [open, setOpen] = useState(false)

  const openForm = (c: OutboundCampaign | null) => {
    setEditing(c)
    setOpen(true)
  }

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="flex justify-end">
          <Button onClick={() => openForm(null)}>
            <Plus className="mr-1.5 h-4 w-4" /> Nova campanha
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
      ) : !campaigns?.length ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-16 text-center">
          <Search className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">Nenhuma campanha ainda</p>
          <p className="max-w-sm text-sm text-muted-foreground">Crie uma campanha com os segmentos e regiões que você quer prospectar.</p>
        </div>
      ) : (
        <div className="divide-y rounded-lg border">
          {campaigns.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-4 p-4">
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
              {isAdmin && (
                <Button variant="ghost" size="sm" onClick={() => openForm(c)}>
                  <Pencil className="mr-1.5 h-4 w-4" /> Editar
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <CampaignFormDialog open={open} onClose={() => setOpen(false)} campaign={editing} />
    </div>
  )
}
