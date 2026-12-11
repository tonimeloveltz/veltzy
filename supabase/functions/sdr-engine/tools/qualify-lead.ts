/**
 * Tool: qualify_lead
 * Atualiza score (0-100) e temperatura do lead com base na conversa.
 * A justificativa e os sinais vao para as observacoes do lead, para o vendedor ver.
 * Sandbox: retorna resultado simulado sem atualizar leads no banco.
 */

import { ToolDefinition, ToolResult, ToolContext } from '../tool-registry.ts'
import { appendLeadObservation, formatAiNote } from './lead-notes.ts'

const VALID_TEMPERATURES = ['cold', 'warm', 'hot', 'fire'] as const
const VALID_SIGNALS = [
  'orcamento_mencionado', 'urgencia_alta', 'autoridade_decisao',
  'necessidade_clara', 'timing_definido', 'concorrente_mencionado',
  'objecao_preco', 'objecao_timing', 'sem_interesse',
] as const

const TEMPERATURE_LABELS: Record<string, string> = {
  cold: 'frio', warm: 'morno', hot: 'quente', fire: 'muito quente',
}

const SIGNAL_LABELS: Record<string, string> = {
  orcamento_mencionado: 'orcamento mencionado',
  urgencia_alta: 'urgencia alta',
  autoridade_decisao: 'tem poder de decisao',
  necessidade_clara: 'necessidade clara',
  timing_definido: 'prazo definido',
  concorrente_mencionado: 'concorrente mencionado',
  objecao_preco: 'objecao de preco',
  objecao_timing: 'objecao de prazo',
  sem_interesse: 'sem interesse',
}

function buildQualificationNote(score: number, temperature: string, reasoning: string, signals: string[]): string {
  const parts = [
    `Qualificacao: score ${score} (${TEMPERATURE_LABELS[temperature] ?? temperature}).`,
    `Motivo: ${reasoning.trim()}`,
  ]
  if (signals.length > 0) {
    parts.push(`Sinais: ${signals.map((s) => SIGNAL_LABELS[s] ?? s).join(', ')}.`)
  }
  return formatAiNote(parts.join(' '))
}

export const qualifyLeadTool: ToolDefinition = {
  name: 'qualify_lead',

  description:
    'Use esta tool quando tiver informacao suficiente para qualificar o lead. ' +
    'score=0 sem interesse algum, score=100 lead pronto para fechar. ' +
    'temperature: cold=0-30, warm=31-60, hot=61-85, fire=86-100. ' +
    'reasoning explica brevemente o porque do score.',

  parameters: {
    score: { type: 'number', minimum: 0, maximum: 100, description: 'Score de qualificacao 0-100' },
    temperature: { type: 'string', enum: [...VALID_TEMPERATURES], description: 'Temperatura do lead' },
    reasoning: { type: 'string', minLength: 10, maxLength: 500, description: 'Justificativa do score' },
    detected_signals: {
      type: 'array',
      items: { type: 'string', enum: [...VALID_SIGNALS] },
      description: 'Sinais detectados na conversa',
    },
  },
  required: ['score', 'temperature', 'reasoning'],

  validate(args: Record<string, unknown>): { ok: boolean; error?: string } {
    const score = args.score as number
    if (typeof score !== 'number' || score < 0 || score > 100) {
      return { ok: false, error: 'score deve ser numero entre 0 e 100' }
    }
    if (!VALID_TEMPERATURES.includes(args.temperature as typeof VALID_TEMPERATURES[number])) {
      return { ok: false, error: `temperature deve ser: ${VALID_TEMPERATURES.join(', ')}` }
    }
    const reasoning = args.reasoning as string
    if (typeof reasoning !== 'string' || reasoning.length < 10 || reasoning.length > 500) {
      return { ok: false, error: 'reasoning deve ter 10-500 caracteres' }
    }
    if (args.detected_signals !== undefined) {
      if (!Array.isArray(args.detected_signals)) {
        return { ok: false, error: 'detected_signals deve ser array' }
      }
      for (const s of args.detected_signals) {
        if (!VALID_SIGNALS.includes(s as typeof VALID_SIGNALS[number])) {
          return { ok: false, error: `Sinal invalido: ${s}` }
        }
      }
    }
    return { ok: true }
  },

  async handler(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const score = Math.min(100, Math.max(0, Math.round(args.score as number)))
    const temperature = args.temperature as string
    const signals = Array.isArray(args.detected_signals) ? args.detected_signals as string[] : []
    const note = buildQualificationNote(score, temperature, args.reasoning as string, signals)

    // Sandbox: retorna resultado sem side effect
    if (ctx.isSandbox) {
      return { ok: true, data: { score, temperature, observationAdded: note, sandbox: true } }
    }

    const { error } = await ctx.supabase
      .from('leads')
      .update({ ai_score: score, temperature })
      .eq('id', ctx.lead.id)
      .eq('company_id', ctx.companyId)
    if (error) return { ok: false, error: `Falha ao qualificar lead: ${error.message}` }

    const appended = await appendLeadObservation(ctx, note)
    if (!appended.ok) return appended

    return { ok: true, data: { score, temperature } }
  },
}
