import type { OutboundCompany, OutboundCompanyStage, OutboundSearch } from '@/types/outbound'

/** Intervalo anti-bloqueio do motor entre jobs no Prospecta (SPEC: 20 min). */
export const MINUTES_PER_JOB = 20

export type CompanySituation = 'analyzing' | 'good' | 'discarded'

const ANALYZING: OutboundCompanyStage[] = ['found']

/** Situação na tabela da busca: Analisando (sem nota ainda) / Boa / Descartada. */
export const companySituation = (c: Pick<OutboundCompany, 'stage'>): CompanySituation =>
  c.stage === 'discarded' ? 'discarded' : ANALYZING.includes(c.stage) ? 'analyzing' : 'good'

export const situationLabel: Record<CompanySituation, string> = {
  analyzing: 'Analisando',
  good: 'Boa',
  discarded: 'Descartada',
}

export interface SearchProgress {
  text: string
  /** 0..1 quando dá para medir; null = indeterminado. */
  ratio: number | null
  done: boolean
}

/**
 * Texto de progresso em linguagem simples. Empresa sem site não passa pela análise
 * (o motor só lê site), então conta como analisada para a barra não travar.
 */
export const searchProgress = (
  search: OutboundSearch,
  companies: Pick<OutboundCompany, 'stage' | 'website'>[],
  queueAhead: number,
): SearchProgress => {
  switch (search.status) {
    case 'queued': {
      if (queueAhead <= 0) return { text: 'Na fila, começa em instantes', ratio: null, done: false }
      const minutes = queueAhead * MINUTES_PER_JOB
      return { text: `Na fila (outra busca rodando, começa em ~${minutes} min)`, ratio: null, done: false }
    }
    case 'failed':
      return { text: 'A busca falhou. Tente de novo em alguns minutos.', ratio: null, done: true }
    case 'blocked':
      return { text: 'Pausada por segurança: o Google limitou as buscas. Tentamos de novo em 2 horas.', ratio: null, done: true }
    case 'canceled':
      return { text: 'Cancelada', ratio: null, done: true }
    default:
      break
  }

  const total = companies.length
  const pending = companies.filter((c) => c.stage === 'found' && !!c.website).length
  const analyzed = total - pending

  if (total === 0) {
    return search.status === 'done'
      ? { text: `Concluída: nenhuma empresa nova${search.duplicate_count ? ` (${search.duplicate_count} já conhecidas)` : ''}`, ratio: 1, done: true }
      : { text: 'Buscando no Google Maps', ratio: null, done: false }
  }
  if (pending > 0) {
    return { text: `Analisando empresas: ${analyzed} de ${total}`, ratio: analyzed / total, done: false }
  }
  if (search.status === 'running') {
    return { text: `Buscando no Google Maps (${total} até agora)`, ratio: null, done: false }
  }
  const dup = search.duplicate_count ? `, ${search.duplicate_count} já conhecidas` : ''
  return { text: `Concluída: ${total} ${total === 1 ? 'empresa nova' : 'empresas novas'}${dup}`, ratio: 1, done: true }
}

/** Quantas buscas da empresa rodam antes desta (running + queued mais antigas). */
export const queueAheadOf = (search: OutboundSearch, all: OutboundSearch[]): number =>
  all.filter(
    (s) => s.id !== search.id && (s.status === 'running' || (s.status === 'queued' && s.created_at < search.created_at)),
  ).length

export const DEFAULT_ICP =
  'Empresas desse tipo com site próprio, boas avaliações no Google e porte para contratar o nosso serviço.'
