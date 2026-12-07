import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { useRoles } from '@/hooks/use-roles'
import { CampaignFormDialog } from '@/components/outbound/campaign-form-dialog'
import { CampaignRow } from '@/components/outbound/campaign-row'
import { SearchRequestDialog } from '@/components/outbound/search-request-dialog'
import type { OutboundCampaign } from '@/types/outbound'

export const CampaignsList = () => {
  const { data: campaigns, isLoading } = useOutboundCampaigns()
  // Escrita (INSERT/UPDATE) é só admin/super_admin pela RLS; gerente só vê.
  const { isAdmin } = useRoles()
  const [editing, setEditing] = useState<OutboundCampaign | null>(null)
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState<OutboundCampaign | null>(null)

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
            <CampaignRow key={c.id} campaign={c} isAdmin={isAdmin} onEdit={() => openForm(c)} onSearch={() => setSearching(c)} />
          ))}
        </div>
      )}

      <CampaignFormDialog open={open} onClose={() => setOpen(false)} campaign={editing} />
      <SearchRequestDialog key={searching?.id ?? 'none'} campaign={searching} onClose={() => setSearching(null)} />
    </div>
  )
}
