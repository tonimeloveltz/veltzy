import { useState } from 'react'
import { ExternalLink, MapPin, Ban, Phone } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { useDiscardOutboundCompany } from '@/hooks/use-outbound-companies'
import { companyOriginText, companyStageLabel } from '@/lib/outbound-labels'
import { useRoles } from '@/hooks/use-roles'
import { ContactCard } from '@/components/outbound/contact-card'
import { NetworkBadge } from '@/components/outbound/network-badge'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

interface CompanyDossierSheetProps {
  company: OutboundCompanyWithContacts | null
  onClose: () => void
}

const mapsUrl = (placeId: string) => `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`

export const CompanyDossierSheet = ({ company, onClose }: CompanyDossierSheetProps) => {
  const discard = useDiscardOutboundCompany()
  const [reason, setReason] = useState('')
  const { isAdmin } = useRoles()

  if (!company) return <Sheet open={false} />

  const contacts = (company.contacts ?? []).filter((p) => !p.deleted_at)
  const signals = company.fit_signals ?? []
  const canDiscard = isAdmin && company.stage !== 'discarded'

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full space-y-5 overflow-y-auto sm:max-w-lg">
        <div className="space-y-1 pr-8">
          <SheetTitle>{company.name}</SheetTitle>
          <SheetDescription>
            {[company.category, company.address?.city, companyStageLabel[company.stage]].filter(Boolean).join(' · ')}
          </SheetDescription>
          <NetworkBadge domain={company.domain} className="mt-1" />
        </div>

        <div className="flex flex-wrap gap-2">
          {company.website && (
            <Button variant="outline" size="sm" asChild>
              <a href={company.website} target="_blank" rel="noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" /> Site</a>
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <a href={mapsUrl(company.place_id)} target="_blank" rel="noreferrer"><MapPin className="mr-1.5 h-4 w-4" /> Google Maps</a>
          </Button>
          {company.phone && (
            <Button variant="outline" size="sm" asChild>
              <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`}><Phone className="mr-1.5 h-4 w-4" /> {company.phone}</a>
            </Button>
          )}
        </div>

        <section className="space-y-0.5">
          <p className="text-xs text-muted-foreground">Origem</p>
          <p className="text-sm">{companyOriginText(company)}</p>
        </section>

        <section className="space-y-1">
          <p className="text-xs text-muted-foreground">Nota</p>
          <p className="text-3xl font-semibold tabular-nums">{company.score ?? '–'}</p>
          {company.score_reason && <p className="text-sm">{company.score_reason}</p>}
          {company.stage === 'discarded' && company.discarded_reason && (
            <p className="text-sm text-muted-foreground">Motivo do descarte: {company.discarded_reason}</p>
          )}
          {signals.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 pt-1">
              {signals.map((s) => <li key={s} className="rounded-full bg-muted px-2 py-0.5 text-xs">{s}</li>)}
            </ul>
          )}
        </section>

        <Separator />

        <section className="space-y-3">
          <p className="text-sm font-semibold">Quem decide</p>
          {contacts.length === 0
            ? <p className="text-sm text-muted-foreground">Nenhum decisor encontrado ainda.</p>
            : contacts.map((p) => <ContactCard key={p.id} contact={p} canErase={isAdmin} />)}
        </section>

        {canDiscard && (
          <>
            <Separator />
            <section className="space-y-2">
              <p className="text-sm font-semibold">Descartar empresa</p>
              <div className="flex gap-2">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (ex.: já é cliente)" />
                <Button
                  variant="outline"
                  disabled={!reason.trim() || discard.isPending}
                  onClick={() => discard.mutate({ id: company.id, reason: reason.trim() }, { onSuccess: () => setReason('') })}
                >
                  <Ban className="mr-1.5 h-4 w-4" /> Descartar
                </Button>
              </div>
            </section>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
