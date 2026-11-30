import { useMemo, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useCreateOutboundSearches, useOpenOutboundSearchesCount } from '@/hooks/use-outbound-searches'
import { MAX_OPEN_SEARCHES, type SearchCombo } from '@/services/outbound.service'
import type { OutboundCampaign } from '@/types/outbound'

const ALL = '__all__'

interface SearchRequestDialogProps {
  campaign: OutboundCampaign | null
  onClose: () => void
}

const initial = (values: string[] | undefined) => (values?.length === 1 ? values[0] : ALL)

/**
 * "Buscar empresas": um segmento e uma região da campanha, ou todos (uma busca por combinação).
 * O pai monta com key={campaign.id} para reiniciar a seleção a cada campanha.
 */
export const SearchRequestDialog = ({ campaign, onClose }: SearchRequestDialogProps) => {
  const open = !!campaign
  const [niche, setNiche] = useState(() => initial(campaign?.niches))
  const [region, setRegion] = useState(() => initial(campaign?.regions))
  const { data: openCount = 0, isLoading: loadingCount } = useOpenOutboundSearchesCount(open)
  const create = useCreateOutboundSearches()

  const combos = useMemo<SearchCombo[]>(() => {
    if (!campaign) return []
    const niches = niche === ALL ? campaign.niches : [niche]
    const regions = region === ALL ? campaign.regions : [region]
    return niches.flatMap((n) => regions.map((r) => ({ niche: n, region: r })))
  }, [campaign, niche, region])

  const slots = Math.max(0, MAX_OPEN_SEARCHES - openCount)
  const toQueue = combos.slice(0, slots)
  const leftOut = combos.length - toQueue.length

  const submit = () => {
    if (!campaign || toQueue.length === 0) return
    create.mutate({ campaignId: campaign.id, combos: toQueue }, { onSuccess: onClose })
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Buscar empresas</DialogTitle>
          <DialogDescription>{campaign?.name}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Segmento</Label>
            <Select value={niche} onValueChange={setNiche}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(campaign?.niches.length ?? 0) > 1 && <SelectItem value={ALL}>Todos os segmentos</SelectItem>}
                {campaign?.niches.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Região</Label>
            <Select value={region} onValueChange={setRegion}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(campaign?.regions.length ?? 0) > 1 && <SelectItem value={ALL}>Todas as regiões</SelectItem>}
                {campaign?.regions.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
            {loadingCount ? (
              <p className="text-muted-foreground">Conferindo a fila...</p>
            ) : slots === 0 ? (
              <p>Já existem {MAX_OPEN_SEARCHES} buscas na fila ou em andamento. Espere uma terminar para pedir outra.</p>
            ) : (
              <>
                <p>{toQueue.length === 1 ? `Vai buscar: ${toQueue[0].niche} em ${toQueue[0].region}` : `Vai criar ${toQueue.length} buscas.`}</p>
                {leftOut > 0 && <p className="text-muted-foreground">Cabem {slots} agora; {leftOut} {leftOut === 1 ? 'combinação ficou' : 'combinações ficaram'} de fora.</p>}
                <p className="text-muted-foreground">As buscas rodam uma por vez, com intervalo de segurança. Pode levar alguns minutos.</p>
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit} disabled={loadingCount || toQueue.length === 0 || create.isPending}>
            {create.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Search className="mr-1.5 h-4 w-4" />}
            Buscar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
