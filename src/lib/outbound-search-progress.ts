import type { OutboundCompany, OutboundSearch, OutboundSearchStatus } from '@/types/outbound'

/** Intervalo anti-bloqueio do motor entre jobs no Prospecta (SPEC: 20 min). */
export const MINUTES_PER_JOB = 20

export type CompanySituation = 'good' | 'analyzing' | 'waiting' | 'discarded' | 'known'

export const SITUATIONS: CompanySituation[] = ['good', 'analyzing', 'waiting', 'discarded', 'known']

export const situationLabel: Record<CompanySituation, string> = {
  good: 'Boa',
  analyzing: 'Analisando',
  waiting: 'Aguardando análise',
  discarded: 'Descartada',
  known: 'Já conhecida',
}

/** Cores distintas por situação (tokens --status-* do tema). Mesmas no pino, na legenda e no selo. */
export const situationDot: Record<CompanySituation, string> = {
  good: 'bg-[hsl(var(--status-deal))]',
  analyzing: 'bg-[hsl(var(--status-new))]',
  waiting: 'bg-[hsl(var(--status-qualifying))]',
  discarded: 'bg-[hsl(var(--status-lost))]',
  known: 'bg-[hsl(var(--status-open))]',
}

export const situationBadge: Record<CompanySituation, string> = {
  good: 'bg-[hsl(var(--status-deal)/0.15)] text-[hsl(var(--status-deal))]',
  analyzing: 'bg-[hsl(var(--status-new)/0.15)] text-[hsl(var(--status-new))]',
  waiting: 'bg-[hsl(var(--status-qualifying)/0.18)] text-foreground',
  discarded: 'bg-[hsl(var(--status-lost)/0.12)] text-[hsl(var(--status-lost))]',
  known: 'bg-[hsl(var(--status-open)/0.15)] text-[hsl(var(--status-open))]',
}

const FINISHED: OutboundSearchStatus[] = ['done', 'stopped', 'failed', 'blocked', 'canceled']
export const isSearchOpen = (status: OutboundSearchStatus) => status === 'queued' || status === 'running' || status === 'stopping'

/**
 * Situação da empresa dentro de uma busca. `isNew=false` = já estava no tenant (Já conhecida).
 * Stage found: "Analisando" enquanto a busca roda; "Aguardando análise" depois (teto diário da análise).
 */
export const companySituation = (
  c: Pick<OutboundCompany, 'stage'> & { is_new?: boolean },
  searchStatus?: OutboundSearchStatus,
): CompanySituation => {
  if (c.is_new === false) return 'known'
  if (c.stage === 'discarded') return 'discarded'
  if (c.stage !== 'found') return 'good'
  return searchStatus && FINISHED.includes(searchStatus) ? 'waiting' : 'analyzing'
}

export type SituationCounts = Record<CompanySituation, number>

export const countSituations = (
  companies: (Pick<OutboundCompany, 'stage'> & { is_new?: boolean })[],
  searchStatus?: OutboundSearchStatus,
): SituationCounts => {
  const counts: SituationCounts = { good: 0, analyzing: 0, waiting: 0, discarded: 0, known: 0 }
  for (const c of companies) counts[companySituation(c, searchStatus)] += 1
  return counts
}

export interface SearchProgress {
  text: string
  /** 0..1 quando dá para medir; null = indeterminado. */
  ratio: number | null
  done: boolean
}

export interface QueueInfo {
  /** Buscas da empresa que rodam antes desta (running/stopping + queued mais antigas). */
  ahead: number
  /** Alguma busca à frente está rodando agora. */
  previousRunning: boolean
  /** Minutos desde o fim da última busca concluída (null se nenhuma). */
  minutesSinceLastEnd: number | null
}

export const queueInfoOf = (search: OutboundSearch, all: OutboundSearch[], now = Date.now()): QueueInfo => {
  const aheadList = all.filter(
    (s) => s.id !== search.id && (s.status === 'running' || s.status === 'stopping' || (s.status === 'queued' && s.created_at < search.created_at)),
  )
  const lastEnd = all
    .map((s) => (s.finished_at ? Date.parse(s.finished_at) : NaN))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => b - a)[0]
  return {
    ahead: aheadList.length,
    previousRunning: aheadList.some((s) => s.status === 'running' || s.status === 'stopping'),
    minutesSinceLastEnd: lastEnd ? (now - lastEnd) / 60_000 : null,
  }
}

/** Previsão da fila: buscas à frente × 20 min, respeitando o intervalo desde o fim da última. */
export const queueText = (q: QueueInfo): string => {
  if (q.previousRunning) {
    const min = Math.max(q.ahead, 1) * MINUTES_PER_JOB
    return `Na fila, aguardando a busca anterior (começa em ~${min} min)`
  }
  const cooldown = q.minutesSinceLastEnd === null ? 0 : Math.max(0, MINUTES_PER_JOB - q.minutesSinceLastEnd)
  const min = Math.ceil(q.ahead * MINUTES_PER_JOB + cooldown)
  return min <= 1 ? 'Na fila, começa em instantes' : `Na fila, começa em ~${min} min`
}

/** Texto de progresso em linguagem simples para a barra ao vivo. */
export const searchProgress = (
  search: OutboundSearch,
  companies: (Pick<OutboundCompany, 'stage'> & { is_new?: boolean })[],
  queue: QueueInfo,
): SearchProgress => {
  const total = companies.length
  const counts = countSituations(companies, search.status)
  const pending = counts.analyzing
  const leads = search.lead_count ? ` · ${search.lead_count} já ${search.lead_count === 1 ? 'é contato' : 'são contatos'}` : ''

  switch (search.status) {
    case 'queued':
      return { text: queueText(queue), ratio: null, done: false }
    case 'stopping':
      return { text: `Parando a busca (${total} até agora)`, ratio: null, done: false }
    case 'failed':
      return { text: 'A busca falhou. Tente de novo em alguns minutos.', ratio: null, done: true }
    case 'blocked':
      return { text: 'Pausada por segurança: o Google limitou as buscas. Tentamos de novo em 2 horas.', ratio: null, done: true }
    case 'canceled':
      return { text: 'Cancelada', ratio: null, done: true }
    case 'running':
      if (total === 0) return { text: 'Buscando no Google Maps', ratio: null, done: false }
      if (pending > 0) return { text: `Buscando e analisando: ${total - pending} de ${total}${leads}`, ratio: (total - pending) / total, done: false }
      return { text: `Buscando no Google Maps (${total} até agora${leads})`, ratio: null, done: false }
    default: {
      const label = search.status === 'stopped' ? 'Parada' : 'Concluída'
      if (total === 0) return { text: `${label}: nenhuma empresa${leads}`, ratio: 1, done: true }
      return { text: `${label}: ${total} ${total === 1 ? 'empresa' : 'empresas'}${leads}`, ratio: 1, done: true }
    }
  }
}

export const DEFAULT_ICP =
  'Empresas desse tipo com site próprio, boas avaliações no Google e porte para contratar o nosso serviço.'
