import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Target } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useAuthStore } from '@/stores/auth.store'
import { useRoles } from '@/hooks/use-roles'
import { useOutboundRealtime } from '@/hooks/use-outbound-realtime'
import { FunnelFilters } from '@/components/outbound/funnel-filters'
import { FunnelPanel } from '@/components/outbound/funnel-panel'
import { CompaniesList } from '@/components/outbound/companies-list'
import { SearchesBlock } from '@/components/outbound/searches-block'
import { CampaignsList } from '@/components/outbound/campaigns-list'
import { ApiTokensCard } from '@/components/outbound/api-tokens-card'
import { ALL_CAMPAIGNS, FUNNEL_COLUMNS, type FunnelColumn } from '@/lib/outbound-labels'

const DAY_MS = 86_400_000

const OutboundPage = () => {
  // Gate de UI; o autoritativo é a RLS + edges do Hub (companies.features.outbound_enabled).
  const enabled = useAuthStore((s) => s.company?.features?.outbound_enabled) === true
  const { isAdmin } = useRoles()
  const [campaignId, setCampaignId] = useState<string>(ALL_CAMPAIGNS)
  const [periodDays, setPeriodDays] = useState(30)
  const [column, setColumn] = useState<FunnelColumn>(FUNNEL_COLUMNS[0])
  useOutboundRealtime()

  // Período ancorado no dia (não no milissegundo) para a queryKey não mudar a cada render.
  const { from, to } = useMemo(() => {
    const end = new Date()
    end.setHours(23, 59, 59, 999)
    return { from: new Date(end.getTime() - periodDays * DAY_MS).toISOString(), to: end.toISOString() }
  }, [periodDays])

  if (!enabled) return <Navigate to="/" replace />

  const selectedCampaign = campaignId === ALL_CAMPAIGNS ? null : campaignId

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Target className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Prospecção ativa</h1>
          <p className="text-sm text-muted-foreground">A IA busca empresas, dá uma nota e encontra quem decide</p>
        </div>
      </div>

      <Tabs defaultValue="funil">
        <TabsList>
          <TabsTrigger value="funil">Funil</TabsTrigger>
          <TabsTrigger value="campanhas">Campanhas</TabsTrigger>
          {isAdmin && <TabsTrigger value="chave">Chave de integração</TabsTrigger>}
        </TabsList>

        <TabsContent value="funil" className="space-y-6 pt-4">
          <FunnelFilters campaignId={campaignId} onCampaignChange={setCampaignId} periodDays={periodDays} onPeriodChange={setPeriodDays} />
          <FunnelPanel campaignId={selectedCampaign} from={from} to={to} selected={column.key} onSelect={setColumn} />
          <SearchesBlock key={`searches-${campaignId}`} campaignId={selectedCampaign ?? undefined} limit={5} title="Buscas recentes" />
          {/* key reinicia o filtro por busca ao trocar de campanha. */}
          <CompaniesList key={`companies-${campaignId}`} campaignId={selectedCampaign} stages={column.stages} from={from} to={to} title={column.label} />
        </TabsContent>
        <TabsContent value="campanhas" className="pt-4">
          <CampaignsList />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="chave" className="pt-4">
            <ApiTokensCard />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

export default OutboundPage
