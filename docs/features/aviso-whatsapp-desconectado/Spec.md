# Spec: Aviso de WhatsApp desconectado

PRD: `docs/features/aviso-whatsapp-desconectado/PRD.md`.

## Resumo executivo

Um gatilho no Hub registra cada queda de instância Evolution ou WAHA (Veltzy) numa tabela `veltzy.whatsapp_disconnections`: abre a linha quando a instância sai de `connected` e fecha quando volta. O front lê as quedas abertas da empresa e mostra uma faixa para admin. Um cron por minuto chama a edge `whatsapp-connection-alerts`, que manda pela Brevo o e-mail de queda (depois de 5 min) e o de volta para o suporte.

Prior art: `hub/specs/lemya-aviso-whatsapp/SPEC.md` (gatilho em `waha_instances`, `begin/exception` para não derrubar o webhook, cron via Vault).

## Peças

| # | Onde | O quê |
|---|---|---|
| 1 | Hub, migration nova | tabela, gatilhos, RLS, seed, cron de envio, cron de limpeza |
| 2 | Veltzy, `supabase/functions/whatsapp-connection-alerts/` | edge de envio dos e-mails |
| 3 | Veltzy, `supabase/config.toml` | `verify_jwt = false` da edge nova |
| 4 | Veltzy, front | service, hook, faixa no `MainLayout` |

## 1. Migration no Hub

Arquivo: `hub/supabase/migrations/<timestamp>_veltzy_aviso_whatsapp_desconectado.sql`. Sem `BEGIN/COMMIT` de topo. O `DELETE` do cron de limpeza exige a linha `-- ci:allow-destructive retencao de 90 dias das quedas encerradas`.

### 1.1 Tabela

```sql
create table veltzy.whatsapp_disconnections (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies(id) on delete cascade,
  provider               text not null check (provider in ('evolution', 'waha')),
  instance_id            uuid not null,          -- id em evolution_instances / waha_instances (sem FK: duas tabelas)
  instance_ref           text not null,          -- instance_name (evolution) | session_name (waha)
  display_name           text,
  phone_number           text,
  status_at_open         text not null,          -- disconnected | error | qr_pending
  opened_at              timestamptz not null default now(),
  resolved_at            timestamptz,
  resolved_reason        text check (resolved_reason in ('reconnected', 'removed')),
  down_email_sent_at     timestamptz,
  up_email_sent_at       timestamptz,
  emails_suppressed      boolean not null default false
);

-- no maximo uma queda aberta por instancia
create unique index whatsapp_disconnections_one_open
  on veltzy.whatsapp_disconnections (provider, instance_id) where resolved_at is null;
create index whatsapp_disconnections_company_open
  on veltzy.whatsapp_disconnections (company_id) where resolved_at is null;
```

### 1.2 Gatilhos

Função `veltzy.tg_whatsapp_disconnection()` (`security definer`, `set search_path = public`), corpo inteiro em `begin ... exception when others then raise warning ...; end`, retorna `null` (AFTER):

- `TG_TABLE_NAME` decide `provider` e `instance_ref` (`instance_name` ou `session_name`).
- **UPDATE**, `old.status is distinct from new.status`:
  - `old.status = 'connected'` e `new.status in ('disconnected','error','qr_pending')` → `insert ... on conflict do nothing` (índice parcial garante uma aberta).
  - `new.status = 'connected'` → `update ... set resolved_at = now(), resolved_reason = 'reconnected' where provider/instance_id e resolved_at is null`.
  - Outras transições (ex.: `disconnected → qr_pending`) não fazem nada: a queda segue aberta.
- **DELETE** → fecha a aberta com `resolved_reason = 'removed'` e `emails_suppressed = true` quando o e-mail de queda ainda não saiu (instância apagada não gera e-mail de volta).

Gatilhos:

```sql
create trigger evolution_disconnection_upd after update of status on public.evolution_instances
  for each row execute function veltzy.tg_whatsapp_disconnection();
create trigger evolution_disconnection_del after delete on public.evolution_instances
  for each row execute function veltzy.tg_whatsapp_disconnection();
create trigger waha_disconnection_upd after update of status on public.waha_instances
  for each row when (new.product = 'veltzy') execute function veltzy.tg_whatsapp_disconnection();
create trigger waha_disconnection_del after delete on public.waha_instances
  for each row when (old.product = 'veltzy') execute function veltzy.tg_whatsapp_disconnection();
```

Não mexer nos gatilhos `waha_lemya_*` existentes.

### 1.3 RLS

```sql
alter table veltzy.whatsapp_disconnections enable row level security;
create policy whatsapp_disconnections_select on veltzy.whatsapp_disconnections
  for select to authenticated
  using (company_id = public.get_current_company_id() or public.is_super_admin());
grant select on veltzy.whatsapp_disconnections to authenticated;
```

Sem policy de escrita: só o gatilho (definer) e a edge (service_role) escrevem. A faixa é só para admin por decisão de UI; a linha não tem dado sensível (nome e número da instância da própria empresa).

### 1.4 Seed

Instâncias que já estão `disconnected` ou `error` no momento da migration e têm `last_connected_at is not null` ganham uma queda aberta com `opened_at = coalesce(disconnected_at, now())` e `emails_suppressed = true`. A faixa aparece para elas; nenhum e-mail sai (nem de queda nem de volta), para não disparar uma rajada no deploy.

### 1.5 Crons

- `veltzy.invoke_whatsapp_connection_alerts()`: cópia do padrão `veltzy.invoke_event_scheduler()` (Vault `edge_base_url` + `cron_service_role_key`, vazio = `raise warning` e não chama), POST em `/whatsapp-connection-alerts`.
- `cron.schedule('veltzy-whatsapp-connection-alerts', '* * * * *', 'select veltzy.invoke_whatsapp_connection_alerts();')`
- `cron.schedule('veltzy-whatsapp-disconnections-purge', '30 6 * * *', ...)`: apaga linhas com `resolved_at < now() - interval '90 days'`.

## 2. Edge `whatsapp-connection-alerts` (Veltzy)

- `isCronAuthorized` / `cronUnauthorized` de `_shared/cron-auth.ts`, CORS de `_shared/cors.ts`.
- Segredos: `BREVO_API_KEY` (já existe), `SUPPORT_ALERT_EMAIL` (novo; valor = `SUPPORT_EMAIL`), `APP_URL`. Sem `SUPPORT_ALERT_EMAIL` ou `BREVO_API_KEY`: loga e devolve 200 sem marcar nada.
- **Queda:** linhas com `resolved_at is null`, `down_email_sent_at is null`, `emails_suppressed = false`, `opened_at <= now() - 5 min`.
- **Volta:** linhas com `resolved_reason = 'reconnected'`, `down_email_sent_at is not null`, `up_email_sent_at is null`, `emails_suppressed = false`.
- Linha fechada antes do e-mail de queda (queda curta) nunca entra em nenhuma das duas consultas.
- **Sem e-mail duplicado:** antes de chamar a Brevo, reivindica a linha com `update ... set down_email_sent_at = now() where id = $1 and down_email_sent_at is null returning id`. Sem linha devolvida, pula. Se a Brevo responder não-2xx, volta o campo para `null` (tenta no próximo minuto). Mesmo esquema para `up_email_sent_at`.
- Nome da empresa vem de `public.companies.name` (uma consulta por lote, `in(company_id)`).
- Remetente igual ao do convite (`noreply@veltzy.com`, nome "Veltzy"). Todo valor interpolado passa por `escapeHtml` (copiar o de `send-invite-email`).
- Horários formatados em `America/Sao_Paulo`.
- Assuntos:
  - `[Veltzy] WhatsApp desconectado: <empresa>, <display_name ou instance_ref>`
  - `[Veltzy] WhatsApp reconectado: <empresa>, <display_name ou instance_ref>`
- Corpo: empresa, `company_id`, provider, instância (`display_name`, `instance_ref`, `phone_number`), status, hora da queda; no de volta, hora da volta e duração (`resolved_at - opened_at`, em min ou h+min).
- Resposta: `{ ok: true, down_sent, up_sent, failed }`.

## 3. `supabase/config.toml`

```toml
[functions.whatsapp-connection-alerts]
verify_jwt = false
```

## 4. Front

### 4.1 Tipo, `src/types/whatsapp-disconnection.ts`

```ts
export interface WhatsAppDisconnection {
  id: string
  provider: 'evolution' | 'waha'
  instance_ref: string
  display_name: string | null
  phone_number: string | null
  opened_at: string
}
```

### 4.2 Service, `src/services/whatsapp-disconnections.service.ts`

`getOpenWhatsAppDisconnections(companyId: string)`: `veltzy().from('whatsapp_disconnections').select('id, provider, instance_ref, display_name, phone_number, opened_at').eq('company_id', companyId).is('resolved_at', null).order('opened_at')`. Filtra `company_id` no código (regra de ouro), além da RLS.

### 4.3 Hook, `src/hooks/use-whatsapp-disconnections.ts`

React Query, chave `['whatsapp-disconnections', companyId]`, `enabled: isAdmin && !!companyId` (`useRoles().isAdmin` já inclui super_admin), `refetchInterval: 60_000`, `refetchOnWindowFocus: true`. Empresa do usuário pela mesma fonte que os outros hooks usam (store de auth / impersonação).

### 4.4 Componente, `src/components/layout/whatsapp-disconnected-banner.tsx`

- Usa o hook; sem quedas (ou não admin) → `null`.
- Um `<button type="button">` de largura total, `bg-destructive text-destructive-foreground`, ícone `WifiOff` (lucide), `onClick → navigate('/admin?tab=integracoes')`. Só tokens semânticos.
- Texto:
  - 1 queda: `WhatsApp desconectado: <display_name ou instance_ref> (<telefone formatado, se houver>). Clique para reconectar.`
  - N quedas: `<N> números de WhatsApp desconectados. Clique para reconectar.`
- **Botão de fechar** (ícone `X`, `aria-label="Fechar aviso"`), separado do botão principal (não aninhar botões). Fechar grava em `localStorage`, chave `veltzy:wa-disconnect-dismissed:<user_id>`, a lista de `id` das quedas abertas naquele momento. A faixa só aparece se existir queda aberta cujo `id` não está na lista; assim uma queda nova (outro `id`) traz a faixa de volta. Cada fechamento substitui a lista inteira pelos `id` abertos naquele momento, então ela nunca cresce além das quedas abertas.
- `role="alert"` não (repetiria a cada refetch); `aria-live="polite"` no contêiner.
- Abaixo de ~200 linhas; formatação de telefone pelo helper que o projeto já usa (procurar em `src/lib` antes de criar).

### 4.5 `src/components/layout/main-layout.tsx`

Renderizar `<WhatsAppDisconnectedBanner />` entre `<MobileTopbar />` e `<main>`. Nada mais muda no layout.

## Critérios de aceite

| # | Critério | Como verificar |
|---|---|---|
| CA1 | `connected → disconnected` em Evolution abre uma queda | staging: `update public.evolution_instances set status='disconnected'` numa instância de teste; conferir linha |
| CA2 | Mesmo para WAHA `product='veltzy'`; WAHA `product='lemya'` não abre | idem nas duas |
| CA3 | `disconnected → qr_pending → connected` mantém uma linha só e fecha com `reconnected` | sequência de updates |
| CA4 | Admin vê a faixa em até 60 s; clique leva a Admin > Integrações | browser, usuário admin |
| CA5 | Gestor e vendedor não veem a faixa, e não fazem a consulta | browser + aba Network |
| CA4b | Fechar esconde a faixa e ela não volta no refetch nem no reload; uma queda nova a traz de volta | browser |
| CA6 | Admin de outra empresa não vê a queda | browser, segundo usuário admin |
| CA7 | Queda de 5 min ou mais → 1 e-mail de queda; volta → 1 e-mail de volta | caixa do suporte + `down_email_sent_at`/`up_email_sent_at` |
| CA8 | Queda de menos de 5 min → nenhum e-mail | voltar a `connected` em 2 min |
| CA9 | Duas execuções simultâneas da edge não duplicam e-mail | chamar a edge 2x em paralelo com queda pendente |
| CA10 | Seed: instância já caída aparece na faixa e não gera e-mail | conferir após aplicar no staging |
| CA11 | Erro no gatilho não quebra o update do webhook | revisão do `begin/exception` |
| CA12 | `tsc -b`, `npm run build`, `npm run lint` sem erro novo | terminal |

## Arquivos

- `hub/supabase/migrations/<timestamp>_veltzy_aviso_whatsapp_desconectado.sql`
- `supabase/functions/whatsapp-connection-alerts/index.ts`
- `supabase/config.toml`
- `src/types/whatsapp-disconnection.ts`
- `src/services/whatsapp-disconnections.service.ts`
- `src/hooks/use-whatsapp-disconnections.ts`
- `src/components/layout/whatsapp-disconnected-banner.tsx`
- `src/components/layout/main-layout.tsx`

## Não tocar

- `check-whatsapp-health` e os gatilhos `waha_lemya_*`.
- Webhooks do Hub (`evolution-webhook-receiver`, `waha-webhook-receiver`): o gatilho cobre todas as fontes de mudança de status sem mexer neles.

## Ordem de entrega

1. Migration no staging (Hub), conferir CA1 a CA3 e CA10 por SQL.
2. Segredo `SUPPORT_ALERT_EMAIL` no staging; deploy da edge pelo CI (push na develop).
3. Front; CA4 a CA9 no browser e na caixa de e-mail.
4. Produção só com OK da Leticia por passo.
