import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, Copy } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { useInviteMember } from '@/hooks/use-team'
import { InviteConflictError, type InviteConflict } from '@/services/team.service'
import { InviteConflictNotice } from './invite-conflict-notice'
import { useCompanyLimits } from '@/hooks/use-company-limits'
import type { AppRole } from '@/types/database'
import { useState } from 'react'

const schema = z.object({
  email: z.string().email('Email invalido'),
  role: z.enum(['seller', 'manager', 'admin']),
})

type FormValues = z.infer<typeof schema>

interface InviteMemberModalProps {
  open: boolean
  onClose: () => void
}

const InviteMemberModal = ({ open, onClose }: InviteMemberModalProps) => {
  const inviteMember = useInviteMember()
  const { data: userLimits } = useCompanyLimits('users')
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [conflict, setConflict] = useState<{ data: InviteConflict; values: FormValues } | null>(null)
  const limitReached = userLimits && !userLimits.allowed

  const { register, handleSubmit, setValue, watch, reset, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'seller' },
  })

  const sendInvite = async (values: FormValues, resend = false) => {
    try {
      const invite = await inviteMember.mutateAsync({ email: values.email, role: values.role as AppRole, resend })
      setConflict(null)
      setInviteLink(`${window.location.origin}/aceitar-convite?token=${invite.token}`)
    } catch (err) {
      // Outros erros ja viram toast no hook; o modal segue aberto no formulario.
      if (err instanceof InviteConflictError) setConflict({ data: err.conflict, values })
    }
  }

  const onSubmit = (values: FormValues) => sendInvite(values)

  const handleClose = () => {
    setInviteLink(null)
    setConflict(null)
    reset()
    onClose()
  }

  const copyLink = () => {
    if (inviteLink) {
      navigator.clipboard.writeText(inviteLink)
      toast.success('Link copiado!')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Convidar Membro</DialogTitle>
          <DialogDescription>Envie um convite para um novo membro da equipe</DialogDescription>
        </DialogHeader>

        {inviteLink ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Convite enviado por email! Voce tambem pode compartilhar o link abaixo:
            </p>
            <div className="flex gap-2">
              <Input value={inviteLink} readOnly className="text-xs" />
              <Button size="icon" variant="outline" onClick={copyLink}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Link valido por 7 dias</p>
            <Button className="w-full" onClick={handleClose}>Fechar</Button>
          </div>
        ) : conflict ? (
          <InviteConflictNotice
            conflict={conflict.data}
            email={conflict.values.email.trim().toLowerCase()}
            isResending={inviteMember.isPending}
            onResend={() => sendInvite(conflict.values, true)}
            onBack={() => setConflict(null)}
          />
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {limitReached && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                Limite de {userLimits.limit} usuarios atingido ({userLimits.current}/{userLimits.limit}). Entre em contato para fazer upgrade.
              </div>
            )}

            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" placeholder="email@exemplo.com" {...register('email')} disabled={!!limitReached} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>Cargo</Label>
              <Select value={watch('role')} onValueChange={(v) => setValue('role', v as FormValues['role'])} disabled={!!limitReached}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="seller">Vendedor</SelectItem>
                  <SelectItem value="manager">Gestor</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={handleClose}>Cancelar</Button>
              <Button type="submit" disabled={inviteMember.isPending || !!limitReached}>
                {inviteMember.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Convidar
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export { InviteMemberModal }
