import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isCronAuthorized, cronUnauthorized } from '../_shared/cron-auth.ts'
import { getCorsHeaders } from '../_shared/cors.ts'

/**
 * Aviso de WhatsApp desconectado: e-mails ao suporte do Veltzy.
 * Chamada pelo pg_cron veltzy-whatsapp-connection-alerts (1/min) com a service key.
 * Le veltzy.whatsapp_disconnections (aberta/fechada pelo gatilho no Hub) e manda:
 *  - queda: aberta ha 5 min ou mais, e-mail de queda ainda nao enviado;
 *  - volta: fechada por reconexao, e-mail de queda enviado e o de volta nao.
 * Cada envio reivindica a linha antes (update condicional) para nao duplicar.
 * Spec: docs/features/aviso-whatsapp-desconectado/Spec.md
 */

const DOWN_DELAY_MS = 5 * 60 * 1000
const BATCH_LIMIT = 50
const TZ = 'America/Sao_Paulo'

interface DisconnectionRow {
  id: string
  company_id: string
  provider: 'evolution' | 'waha'
  instance_ref: string
  display_name: string | null
  phone_number: string | null
  status_at_open: string
  opened_at: string
  resolved_at: string | null
}

type Kind = 'down' | 'up'

const makeVeltzyClient = (url: string, key: string) => createClient(url, key, { db: { schema: 'veltzy' } })
const makePublicClient = (url: string, key: string) => createClient(url, key)
type VeltzyDb = ReturnType<typeof makeVeltzyClient>
type PublicDb = ReturnType<typeof makePublicClient>

const SELECT_COLS =
  'id, company_id, provider, instance_ref, display_name, phone_number, status_at_open, opened_at, resolved_at'

const escapeHtml = (v: unknown): string =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const formatDateTime = (iso: string): string =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

const formatDuration = (fromIso: string, toIso: string): string => {
  const minutes = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

const instanceLabel = (row: DisconnectionRow): string => row.display_name || row.instance_ref

const providerLabel = (p: DisconnectionRow['provider']): string => (p === 'evolution' ? 'Evolution' : 'WAHA')

function buildEmail(kind: Kind, row: DisconnectionRow, companyName: string, appUrl: string) {
  const label = instanceLabel(row)
  const subject = kind === 'down'
    ? `[Veltzy] WhatsApp desconectado: ${companyName}, ${label}`
    : `[Veltzy] WhatsApp reconectado: ${companyName}, ${label}`

  const lines: [string, string][] = [
    ['Empresa', companyName],
    ['ID da empresa', row.company_id],
    ['Provider', providerLabel(row.provider)],
    ['Instância', label],
    ['Identificador', row.instance_ref],
    ['Número', row.phone_number ?? 'não informado'],
    ['Status na queda', row.status_at_open],
    ['Caiu em', formatDateTime(row.opened_at)],
  ]
  if (kind === 'up' && row.resolved_at) {
    lines.push(['Voltou em', formatDateTime(row.resolved_at)])
    lines.push(['Tempo fora', formatDuration(row.opened_at, row.resolved_at)])
  }

  const title = kind === 'down' ? 'WhatsApp desconectado' : 'WhatsApp reconectado'
  const rows = lines
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(v)}</td></tr>`)
    .join('')

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 16px;">${escapeHtml(title)}</h2>
      <table style="border-collapse: collapse; font-size: 14px;">${rows}</table>
      <p style="color: #888; font-size: 12px; margin-top: 24px;">
        Aviso automático do Veltzy (${escapeHtml(appUrl)}).
      </p>
    </div>
  `
  return { subject, htmlContent }
}

async function sendBrevo(apiKey: string, to: string, subject: string, htmlContent: string): Promise<boolean> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Veltzy', email: 'noreply@veltz.group' },
      to: [{ email: to }],
      subject,
      htmlContent,
    }),
  })
  if (!res.ok) {
    console.error('[wa-alerts] Brevo error:', res.status, await res.text())
    return false
  }
  return true
}

async function fetchPending(db: VeltzyDb, kind: Kind): Promise<DisconnectionRow[]> {
  let query = db
    .from('whatsapp_disconnections')
    .select(SELECT_COLS)
    .eq('emails_suppressed', false)
    .order('opened_at')
    .limit(BATCH_LIMIT)

  if (kind === 'down') {
    query = query
      .is('resolved_at', null)
      .is('down_email_sent_at', null)
      .lte('opened_at', new Date(Date.now() - DOWN_DELAY_MS).toISOString())
  } else {
    query = query
      .eq('resolved_reason', 'reconnected')
      .not('down_email_sent_at', 'is', null)
      .is('up_email_sent_at', null)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as DisconnectionRow[]
}

/** Reivindica a linha: so quem conseguir gravar o carimbo envia. */
async function claim(db: VeltzyDb, kind: Kind, id: string): Promise<boolean> {
  const col = kind === 'down' ? 'down_email_sent_at' : 'up_email_sent_at'
  const { data, error } = await db
    .from('whatsapp_disconnections')
    .update({ [col]: new Date().toISOString() })
    .eq('id', id)
    .is(col, null)
    .select('id')
  if (error) throw error
  return (data ?? []).length > 0
}

async function release(db: VeltzyDb, kind: Kind, id: string): Promise<void> {
  const col = kind === 'down' ? 'down_email_sent_at' : 'up_email_sent_at'
  const { error } = await db.from('whatsapp_disconnections').update({ [col]: null }).eq('id', id)
  if (error) console.error(`[wa-alerts] release ${kind} ${id}:`, error.message)
}

async function loadCompanyNames(db: PublicDb, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (ids.length === 0) return names
  const { data, error } = await db.from('companies').select('id, name').in('id', ids)
  if (error) throw error
  for (const c of (data ?? []) as { id: string; name: string }[]) names.set(c.id, c.name)
  return names
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  const headers = { ...corsHeaders, 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (!isCronAuthorized(req)) return cronUnauthorized(corsHeaders)

  const brevoKey = Deno.env.get('BREVO_API_KEY')
  const supportEmail = Deno.env.get('SUPPORT_ALERT_EMAIL')
  if (!brevoKey || !supportEmail) {
    console.warn('[wa-alerts] BREVO_API_KEY ou SUPPORT_ALERT_EMAIL ausente; nada enviado')
    return new Response(JSON.stringify({ ok: true, skipped: 'missing_config' }), { headers })
  }
  const appUrl = Deno.env.get('APP_URL') ?? 'https://app.veltzy.com'

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const veltzyDb = makeVeltzyClient(url, key)
    const publicDb = makePublicClient(url, key)

    const pending: { kind: Kind; row: DisconnectionRow }[] = [
      ...(await fetchPending(veltzyDb, 'down')).map((row) => ({ kind: 'down' as const, row })),
      ...(await fetchPending(veltzyDb, 'up')).map((row) => ({ kind: 'up' as const, row })),
    ]

    const companyNames = await loadCompanyNames(publicDb, [...new Set(pending.map((p) => p.row.company_id))])

    const counts = { down_sent: 0, up_sent: 0, failed: 0 }
    for (const { kind, row } of pending) {
      try {
        if (!(await claim(veltzyDb, kind, row.id))) continue
        const companyName = companyNames.get(row.company_id) ?? row.company_id
        const { subject, htmlContent } = buildEmail(kind, row, companyName, appUrl)
        const ok = await sendBrevo(brevoKey, supportEmail, subject, htmlContent)
        if (ok) {
          counts[kind === 'down' ? 'down_sent' : 'up_sent']++
        } else {
          await release(veltzyDb, kind, row.id)
          counts.failed++
        }
      } catch (err) {
        console.error(`[wa-alerts] ${kind} ${row.id}:`, err)
        await release(veltzyDb, kind, row.id)
        counts.failed++
      }
    }

    return new Response(JSON.stringify({ ok: true, ...counts }), { headers })
  } catch (err) {
    console.error('[wa-alerts] error:', err)
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers })
  }
})
