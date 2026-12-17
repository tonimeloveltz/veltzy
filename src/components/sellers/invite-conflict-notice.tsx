import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { InviteConflict } from '@/services/team.service'

interface InviteConflictNoticeProps {
  conflict: InviteConflict
  email: string
  isResending: boolean
  onResend: () => void
  onBack: () => void
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })

const InviteConflictNotice = ({ conflict, email, isResending, onResend, onBack }: InviteConflictNoticeProps) => {
  const isMember = conflict.kind === 'member'

  return (
    <div className="space-y-4">
      <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
        {isMember ? (
          <p><strong>{email}</strong> ja faz parte da equipe. Para mudar o cargo, edite o membro na lista.</p>
        ) : (
          <p>
            Ja existe um convite pendente para <strong>{email}</strong>, enviado em{' '}
            {formatDate(conflict.invite.created_at)}. Reenviar invalida o link anterior.
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={isResending}>
          Voltar
        </Button>
        {!isMember && (
          <Button type="button" onClick={onResend} disabled={isResending}>
            {isResending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Reenviar convite
          </Button>
        )}
      </div>
    </div>
  )
}

export { InviteConflictNotice }
