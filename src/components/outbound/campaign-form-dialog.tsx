import { useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePipelines } from '@/hooks/use-pipelines'
import { useSaveOutboundCampaign } from '@/hooks/use-outbound-campaigns'
import { parseList, campaignStatusLabel } from '@/lib/outbound-labels'
import { SellersPicker } from '@/components/outbound/sellers-picker'
import type { OutboundCampaign, OutboundCampaignStatus } from '@/types/outbound'

const NO_PIPELINE = 'none'

const schema = z.object({
  name: z.string().trim().min(1, 'Dê um nome para a campanha'),
  niches: z.string().refine((v) => parseList(v).length > 0, 'Informe ao menos um segmento'),
  regions: z.string().refine((v) => parseList(v).length > 0, 'Informe ao menos uma região'),
  icp: z.string().optional(),
  min_score: z.coerce.number().int().min(0).max(100),
  daily_search_limit: z.coerce.number().int().min(1).max(50),
  daily_company_limit: z.coerce.number().int().min(1).max(1000),
  mode: z.enum(['supervised', 'auto']),
  status: z.enum(['draft', 'active', 'paused']),
  target_pipeline_id: z.string(),
  owner_user_ids: z.array(z.string()),
})

type FormInput = z.input<typeof schema>
type FormValues = z.output<typeof schema>

const toDefaults = (c?: OutboundCampaign | null): FormInput => ({
  name: c?.name ?? '',
  niches: c?.niches.join('\n') ?? '',
  regions: c?.regions.join('\n') ?? '',
  icp: c?.icp ?? '',
  min_score: c?.min_score ?? 60,
  daily_search_limit: c?.daily_search_limit ?? 3,
  daily_company_limit: c?.daily_company_limit ?? 100,
  mode: c?.mode ?? 'supervised',
  status: c?.status === 'archived' || !c ? 'draft' : c.status,
  target_pipeline_id: c?.target_pipeline_id ?? NO_PIPELINE,
  owner_user_ids: c?.owner_user_ids ?? [],
})

interface CampaignFormDialogProps {
  open: boolean
  onClose: () => void
  campaign?: OutboundCampaign | null
}

export const CampaignFormDialog = ({ open, onClose, campaign }: CampaignFormDialogProps) => {
  const { data: pipelines } = usePipelines()
  const save = useSaveOutboundCampaign()
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toDefaults(campaign),
  })

  useEffect(() => {
    if (open) reset(toDefaults(campaign))
  }, [open, campaign, reset])

  const onSubmit = (v: FormValues) => {
    save.mutate(
      {
        id: campaign?.id,
        input: {
          name: v.name,
          niches: parseList(v.niches),
          regions: parseList(v.regions),
          icp: v.icp?.trim() || null,
          min_score: v.min_score,
          daily_search_limit: v.daily_search_limit,
          daily_company_limit: v.daily_company_limit,
          mode: v.mode,
          status: v.status,
          target_pipeline_id: v.target_pipeline_id === NO_PIPELINE ? null : v.target_pipeline_id,
          owner_user_ids: v.owner_user_ids,
        },
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{campaign ? 'Editar campanha' : 'Nova campanha de prospecção'}</DialogTitle>
          <DialogDescription>Diga que tipo de empresa buscar e onde. A IA dá uma nota para cada uma e procura quem decide.</DialogDescription>
        </DialogHeader>

        <form id="outbound-campaign-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Nome" error={errors.name?.message}>
            <Input {...register('name')} placeholder="Ex.: Clínicas odontológicas SP" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Segmentos (um por linha)" error={errors.niches?.message}>
              <Textarea rows={3} {...register('niches')} placeholder={'clínica odontológica\nconsultório dentário'} />
            </Field>
            <Field label="Regiões (uma por linha)" error={errors.regions?.message}>
              <Textarea rows={3} {...register('regions')} placeholder={'São Paulo, SP\nCampinas, SP'} />
            </Field>
          </div>
          <Field label="Perfil do cliente ideal" hint="Quem vale a pena abordar e por quê. A nota de cada empresa é dada contra este texto.">
            <Textarea rows={3} {...register('icp')} placeholder="Ex.: clínicas com 3 ou mais dentistas, site próprio e boas avaliações" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Nota mínima (0 a 100)" error={errors.min_score?.message}>
              <Input type="number" min={0} max={100} {...register('min_score')} />
            </Field>
            <Field label="Buscas por dia" error={errors.daily_search_limit?.message}>
              <Input type="number" min={1} max={50} {...register('daily_search_limit')} />
            </Field>
            <Field label="Empresas por dia" error={errors.daily_company_limit?.message}>
              <Input type="number" min={1} max={1000} {...register('daily_company_limit')} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Funil de destino">
              <Controller control={control} name="target_pipeline_id" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_PIPELINE}>Padrão da empresa</SelectItem>
                    {pipelines?.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </Field>
            <Field label="Aprovação">
              <Controller control={control} name="mode" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="supervised">Eu aprovo antes</SelectItem>
                    <SelectItem value="auto">Automática</SelectItem>
                  </SelectContent>
                </Select>
              )} />
            </Field>
            <Field label="Situação">
              <Controller control={control} name="status" render={({ field }) => (
                <Select value={field.value} onValueChange={(v) => field.onChange(v as OutboundCampaignStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(['draft', 'active', 'paused'] as const).map((s) => (
                      <SelectItem key={s} value={s}>{campaignStatusLabel[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )} />
            </Field>
          </div>
          <Field label="Vendedores que recebem os contatos">
            <Controller control={control} name="owner_user_ids" render={({ field }) => (
              <SellersPicker value={field.value} onChange={field.onChange} />
            )} />
          </Field>
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="outbound-campaign-form" disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface FieldProps {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}

const Field = ({ label, hint, error, children }: FieldProps) => (
  <div className="space-y-1.5">
    <Label>{label}</Label>
    {children}
    {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
    {error && <p className="text-xs text-destructive">{error}</p>}
  </div>
)
