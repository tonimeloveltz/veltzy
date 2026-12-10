/**
 * Anotacoes da IA nas observacoes do lead.
 * A IA nunca substitui o que ja esta escrito (o vendedor tambem edita esse campo):
 * cada anotacao entra no fim, marcada com [IA dd/mm HH:mm].
 */

import { ToolContext } from '../tool-registry.ts'

const formatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatAiNote(text: string): string {
  return `[IA ${formatter.format(new Date()).replace(',', '')}] ${text.trim()}`
}

/**
 * Acrescenta a anotacao ao fim de `observations`. Le o valor atual do banco
 * (e nao de ctx.lead) para nao apagar uma edicao do vendedor feita durante a conversa.
 */
export async function appendLeadObservation(
  ctx: ToolContext,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: current, error: readError } = await ctx.supabase
    .from('leads')
    .select('observations')
    .eq('id', ctx.lead.id)
    .eq('company_id', ctx.companyId)
    .single()

  if (readError) return { ok: false, error: `Falha ao ler observacoes: ${readError.message}` }

  const existing = (current?.observations as string | null)?.trim() ?? ''
  const observations = existing ? `${existing}\n\n${note}` : note

  const { error } = await ctx.supabase
    .from('leads')
    .update({ observations })
    .eq('id', ctx.lead.id)
    .eq('company_id', ctx.companyId)

  if (error) return { ok: false, error: `Falha ao salvar observacoes: ${error.message}` }

  ctx.lead.observations = observations
  return { ok: true }
}
