/**
 * sdr-engine — Entry point do agent harness SDR AI v2.
 * Recebe mensagem do lead (via lead-inbound-handler) e orquestra o agent loop.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { HubClient } from '../_shared/hub-client.ts'
import { ToolRegistry } from './tool-registry.ts'
import { BudgetEnforcer } from './budget-enforcer.ts'
import { MemoryManager, ChatMessage } from './memory-manager.ts'
import { GuardrailChecker } from './guardrail-checker.ts'
import { ConversationStateManager } from './conversation-state.ts'
import { runAgentLoop } from './agent-loop.ts'
import { qualifyLeadTool } from './tools/qualify-lead.ts'
import { updateLeadFieldTool } from './tools/update-lead-field.ts'
import { escalateToHumanTool } from './tools/escalate-to-human.ts'
import { queryBusinessKnowledgeTool } from './tools/query-business-knowledge.ts'
import { getCorsHeaders } from '../_shared/cors.ts'
import { ehTokenDeAgente, respostaTokenDeAgente } from '../_shared/tokenAgente.ts'

const ALL_TOOLS = [qualifyLeadTool, updateLeadFieldTool, escalateToHumanTool, queryBusinessKnowledgeTool]

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  const jsonResponse = (data: unknown, status = 200): Response =>
    new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const supabase = createClient(supabaseUrl, supabaseKey, { db: { schema: 'veltzy' } })
  const supabasePublic = createClient(supabaseUrl, supabaseKey)
  const supabaseAuth = createClient(supabaseUrl, supabaseKey)

  try {
    // C6: auth dual. O caminho real (lead-inbound-handler) chega com a service
    // key como Bearer; o sandbox do front chega com JWT de usuario. Sem um dos
    // dois, nada roda — antes um POST anonimo dirigia o agent loop de qualquer
    // tenant (escrita em leads, escalonamento, custo de IA da vitima).
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ ok: false, error: 'Unauthorized' }, 401)
    }
    const token = authHeader.replace('Bearer ', '')
    const isServiceRole = token === supabaseKey

    const body = await req.json()
    const { leadId, companyId: bodyCompanyId, messageContent, pipelineId, instanceName, sandbox, history } = body

    const isSandbox = sandbox === true

    // Sandbox nao usa lead real: roda com um lead ficticio em memoria, entao
    // exige o pipeline (de onde vem o agent_profile) no lugar do leadId.
    if (!messageContent) {
      return jsonResponse({ ok: false, error: 'messageContent obrigatorio' }, 400)
    }
    if (isSandbox ? !pipelineId : !leadId) {
      return jsonResponse({ ok: false, error: isSandbox ? 'pipelineId obrigatorio no sandbox' : 'leadId obrigatorio' }, 400)
    }

    // company vem do body so na chamada de servico (o inbound ja resolveu o
    // tenant). Com JWT de usuario, vem sempre do perfil — nunca do payload.
    let companyId: string
    if (isServiceRole) {
      if (!bodyCompanyId) {
        return jsonResponse({ ok: false, error: 'companyId obrigatorio' }, 400)
      }
      companyId = bodyCompanyId
    } else {
      // JWT de usuario: exclusivo do sandbox. Dirigir o loop real (persistido,
      // com efeito colateral) so pela service key.
      if (!isSandbox) {
        return jsonResponse({ ok: false, error: 'Forbidden' }, 403)
      }
      const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token)
      if (ehTokenDeAgente(token)) return respostaTokenDeAgente(corsHeaders)
      if (authError || !user) {
        return jsonResponse({ ok: false, error: 'Invalid token' }, 401)
      }
      const { data: profile } = await supabasePublic
        .from('profiles')
        .select('company_id')
        .eq('user_id', user.id)
        .single()
      if (!profile?.company_id) {
        return jsonResponse({ ok: false, error: 'No company' }, 403)
      }
      companyId = profile.company_id
    }

    // 1. Carregar lead (escopado a empresa: nao referencia lead de outro tenant).
    // No sandbox o lead e ficticio: nada le nem grava em lead real.
    let lead: Record<string, unknown>
    if (isSandbox) {
      lead = buildSandboxLead()
    } else {
      const { data: realLead } = await supabase
        .from('leads')
        .select('id, name, phone, email, observations, tags, ai_score, temperature, is_ai_active, assigned_to, whatsapp_instance_name')
        .eq('id', leadId)
        .eq('company_id', companyId)
        .single()

      if (!realLead) {
        return jsonResponse({ ok: false, error: 'Lead nao encontrado' }, 404)
      }
      lead = realLead
    }

    // Resolver pipeline. A coluna saiu de `leads` na Onda 4: sem `pipelineId`
    // explicito no payload, deriva do negocio ABERTO mais recente (regra R1).
    // Na pratica quase nunca cai aqui: quem chama e o inbound, que ja passa.
    let resolvedPipelineId = pipelineId
    if (!resolvedPipelineId) {
      const { data: activeDeal } = await supabase
        .from('deals')
        .select('pipeline_id')
        .eq('company_id', companyId)
        .eq('lead_id', leadId)
        .eq('status', 'open')
        .not('pipeline_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      resolvedPipelineId = activeDeal?.pipeline_id ?? null
    }

    // Recusar continua sendo a resposta certa: sem pipeline nao ha agent_profile,
    // e escolher um arbitrario faria a IA responder com a persona de outro funil.
    if (!resolvedPipelineId) {
      return jsonResponse({ ok: false, error: 'Lead sem negócio: nao ha pipeline para resolver o agent_profile' }, 400)
    }

    // 2. Carregar agent_profile
    const { data: agentProfile } = await supabase
      .from('agent_profiles')
      .select('*')
      .eq('pipeline_id', resolvedPipelineId)
      .eq('company_id', companyId)
      .single()

    if (!agentProfile) {
      return jsonResponse({ ok: false, error: 'Agent Profile nao encontrado para este pipeline' }, 404)
    }

    // 3. Verificar condicoes de roteamento (pula em sandbox)
    if (!isSandbox) {
      if (!agentProfile.is_active) {
        return jsonResponse({ ok: false, error: 'Agent Profile inativo' }, 400)
      }
      if (!lead.is_ai_active) {
        return jsonResponse({ ok: false, error: 'IA desativada para este lead' }, 400)
      }
      if (agentProfile.operating_mode !== 'full_auto') {
        return jsonResponse({ ok: false, error: 'Modo suggest_mode nao implementado nesta onda' }, 400)
      }
    }

    // 4. Inicializar componentes
    const hubClient = new HubClient()
    const conversationState = new ConversationStateManager(supabase)
    const memoryManager = new MemoryManager()
    const guardrailChecker = new GuardrailChecker()
    const budgetEnforcer = new BudgetEnforcer({
      maxTokensPerConversation: agentProfile.max_tokens_per_conversation ?? 50000,
      maxIterationsPerTurn: agentProfile.max_iterations_per_turn ?? 10,
    })

    // 5. Registrar tools habilitadas
    const toolRegistry = new ToolRegistry()
    const enabledTools = (agentProfile.enabled_tools as string[]) ?? []
    for (const tool of ALL_TOOLS) {
      if (enabledTools.includes(tool.name)) {
        toolRegistry.register(tool)
      }
    }

    // Sempre registrar escalate_to_human (necessario para budget exceeded)
    if (!toolRegistry.has('escalate_to_human')) {
      toolRegistry.register(escalateToHumanTool)
    }

    // 6. Obter ou criar conversa
    const conversation = isSandbox
      ? conversationState.createInMemory(lead.id as string, resolvedPipelineId, agentProfile.id, companyId)
      : await conversationState.getOrCreateActive(leadId, resolvedPipelineId, agentProfile.id, companyId)

    // 7. Resolver instancia WhatsApp
    // Sandbox nao envia WhatsApp: nao precisa resolver instancia.
    const resolvedInstance = isSandbox
      ? null
      : instanceName ?? await resolveInstance(supabase, supabasePublic, resolvedPipelineId, lead)

    // 8. Executar agent loop
    const result = await runAgentLoop({
      supabase,
      hubClient,
      agentProfile,
      conversation,
      lead,
      inboundMessage: messageContent,
      toolRegistry,
      budgetEnforcer,
      memoryManager,
      guardrailChecker,
      conversationState,
      companyId,
      isSandbox,
      sandboxHistory: isSandbox ? parseSandboxHistory(history) : undefined,
      instanceName: resolvedInstance,
    })

    return jsonResponse({
      ok: true,
      conversationId: conversation.id,
      result: result.result,
      ...(isSandbox ? {
        responseText: result.responseText,
        toolCalls: result.toolCalls,
        iterations: result.iterations,
        totalTokens: result.totalTokens,
      } : {}),
    })
  } catch (err) {
    console.error('[sdr-engine] Error:', err)
    return jsonResponse({
      ok: false,
      error: err instanceof Error ? err.message : 'Erro interno do sdr-engine',
    }, 500)
  }
})

// --- Helpers ---

const SANDBOX_HISTORY_LIMIT = 20

// Lead ficticio do sandbox. O id nao existe no banco: as tools ja curto-circuitam
// em sandbox antes de qualquer escrita, e o historico vem do proprio front.
function buildSandboxLead(): Record<string, unknown> {
  return {
    id: 'sandbox-lead',
    name: 'Lead de teste',
    phone: null,
    email: null,
    observations: null,
    tags: [],
    ai_score: null,
    temperature: null,
    is_ai_active: true,
    assigned_to: null,
    whatsapp_instance_name: null,
  }
}

// Historico da conversa do sandbox, mandado pelo front a cada turno (o sandbox
// nao persiste nada). Aceita so texto de user/assistant e limita o tamanho.
function parseSandboxHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((m): m is { role: 'user' | 'assistant'; content: string } =>
      !!m && typeof m === 'object' &&
      ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant') &&
      typeof (m as { content?: unknown }).content === 'string')
    .slice(-SANDBOX_HISTORY_LIMIT)
    .map((m) => ({ role: m.role, content: m.content }))
}

async function resolveInstance(
  supabase: ReturnType<typeof createClient>,
  supabasePublic: ReturnType<typeof createClient>,
  pipelineId: string,
  lead: Record<string, unknown>,
): Promise<string | null> {
  // Prioridade: pipeline.sdr_instance_name > lead.whatsapp_instance_name > assigned_to profile
  const { data: pipeline } = await supabase
    .from('pipelines')
    .select('sdr_instance_name')
    .eq('id', pipelineId)
    .single()

  if (pipeline?.sdr_instance_name) return pipeline.sdr_instance_name
  if (lead.whatsapp_instance_name) return lead.whatsapp_instance_name as string

  if (lead.assigned_to) {
    const { data: profile } = await supabasePublic
      .from('profiles')
      .select('default_whatsapp_instance')
      .eq('id', lead.assigned_to)
      .single()

    if (profile?.default_whatsapp_instance) return profile.default_whatsapp_instance
  }

  return null
}
