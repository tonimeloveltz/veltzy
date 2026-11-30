import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { useEraseOutboundContact } from '@/hooks/use-outbound-companies'
import { formatDay } from '@/lib/outbound-labels'
import type { OutboundContact, OutboundEmailStatus } from '@/types/outbound'

const emailStatusLabel: Record<OutboundEmailStatus, string> = {
  unverified: 'não verificado',
  valid: 'verificado',
  risky: 'provável, não confirmado',
  invalid: 'inválido',
}

const SourceTag = ({ contact, field }: { contact: OutboundContact; field: string }) => {
  const src = contact.sources?.[field]
  if (!src?.source) return null
  const when = src.at ? ` em ${formatDay(src.at)}` : ''
  return <span className="text-xs text-muted-foreground"> · fonte: {src.source}{when}</span>
}

interface ContactCardProps {
  contact: OutboundContact
  /** Exclusão pela RPC outbound_contact_erase: só admin/super_admin. */
  canErase: boolean
}

export const ContactCard = ({ contact, canErase }: ContactCardProps) => {
  const erase = useEraseOutboundContact()
  return (
    <div className="space-y-1 rounded-lg border p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">
            {contact.full_name ?? 'Sem nome'}
            {contact.is_primary && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">principal</span>}
          </p>
          {contact.role && <p className="text-muted-foreground">{contact.role}<SourceTag contact={contact} field="role" /></p>}
        </div>
        {canErase && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Excluir contato a pedido do titular">
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir contato a pedido do titular?</AlertDialogTitle>
                <AlertDialogDescription>
                  Os dados desta pessoa serão apagados e o e-mail entra na lista de bloqueio. Ela não recebe mais nenhuma abordagem. Não dá para desfazer.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => erase.mutate(contact.id)}>Excluir</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {contact.email && (
        <p>{contact.email} <span className="text-xs text-muted-foreground">({emailStatusLabel[contact.email_status]})</span><SourceTag contact={contact} field="email" /></p>
      )}
      {contact.phone && <p>{contact.phone}<SourceTag contact={contact} field="phone" /></p>}
      {contact.full_name && <p className="text-xs text-muted-foreground">Nome<SourceTag contact={contact} field="full_name" /></p>}
    </div>
  )
}
