import { useState } from 'react'
import { Copy, KeyRound, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useOutboundApiTokens, useCreateOutboundApiToken, useRevokeOutboundApiToken } from '@/hooks/use-outbound-tokens'

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca')

/** Chave que o robô de busca usa para enviar empresas. Mostrada uma única vez. */
export const ApiTokensCard = () => {
  const { data: tokens, isLoading } = useOutboundApiTokens()
  const create = useCreateOutboundApiToken()
  const revoke = useRevokeOutboundApiToken()
  const [label, setLabel] = useState('')
  const [fresh, setFresh] = useState<string | null>(null)

  const onCreate = () =>
    create.mutate(label.trim() || 'Robô de busca', {
      onSuccess: (token) => {
        setFresh(token)
        setLabel('')
      },
    })

  const copy = async () => {
    if (!fresh) return
    try {
      await navigator.clipboard.writeText(fresh)
      toast.success('Chave copiada')
    } catch {
      toast.error('Não foi possível copiar. Selecione e copie manualmente.')
    }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-muted-foreground">
        O robô de busca usa esta chave para enviar as empresas encontradas. Ela aparece uma única vez: guarde em local seguro.
      </p>
      <div className="flex gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nome da chave (ex.: Robô de busca)" />
        <Button onClick={onCreate} disabled={create.isPending}>
          {create.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <KeyRound className="mr-1.5 h-4 w-4" />}
          Gerar chave
        </Button>
      </div>

      {fresh && (
        <div className="space-y-2 rounded-lg bg-primary/10 p-4">
          <p className="text-sm font-medium">Copie agora. Depois de fechar, ela não aparece mais.</p>
          <div className="flex gap-2">
            <Input readOnly value={fresh} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="outline" onClick={copy}><Copy className="mr-1.5 h-4 w-4" /> Copiar</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setFresh(null)}>Já guardei</Button>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : !!tokens?.length && (
        <div className="divide-y rounded-lg border">
          {tokens.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-4 p-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{t.label ?? 'Sem nome'}</p>
                <p className="text-xs text-muted-foreground">
                  Criada em {fmtDate(t.created_at)} · último uso {fmtDate(t.last_used_at)}
                  {t.revoked_at && ` · revogada em ${fmtDate(t.revoked_at)}`}
                </p>
              </div>
              {!t.revoked_at && (
                <Button variant="outline" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate(t.id)}>
                  Revogar
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
