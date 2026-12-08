# SPEC: Segurança das Edge Functions (auth das edges abertas + recusa de token de agente)

Trilha: M
Início: 2026-12-07 23:40
Merge: (preencher no merge)

## Contexto
1. `run-automations`, `start-cadences` e `sdr-ai` estavam com `verify_jwt = false`, sem nenhuma checagem no código, rodando com service_role. Qualquer um com a URL disparava automações, cadências e o SDR.
   Chamadores reais (grep no repo e no Hub):
   - `run-automations`: só `_shared/lead-inbound-handler.ts` (Bearer service_role).
   - `start-cadences`: `lead-inbound-handler` (Bearer service_role) e o front (`leads.service.ts`, `deals.service.ts`, JWT do usuário).
   - `sdr-ai`: modo SDR só pelo `lead-inbound-handler` (Bearer service_role); modo `meeting-reminders` pelo front (`create-task-modal.tsx`, JWT do usuário).
   - Nenhum pg_cron / net.http_post nem edge do Hub chama as três.
   Já existe `_shared/cron-auth.ts` (`isCronAuthorized`: Bearer service_role ou `x-cron-secret`).
2. Frente Lemya agentes-seguranca (lemya `specs/agentes-seguranca/SPEC.md`, "Impacto Veltzy"): token OAuth do conector (claim `client_id`, depois role `agente_mcp` via hook) não pode ser aceito pelas edges que fazem `getUser` e depois agem com service_role. O hook no Central só liga depois destas edges em produção.

## O que entra / o que não entra
Entra: auth nas 3 edges (item 1); helper `tokenAgente.ts` e recusa 401 `TOKEN_DE_AGENTE` logo após o `getUser` nas 21 edges (item 2), também no caminho de usuário do `edge-auth.ts`.
Não entra: mudança de `verify_jwt` no config.toml, schema, front.

## Arquivos
<!-- arquivos -->
specs/edges-seguranca/SPEC.md
supabase/functions/_shared/edge-auth.ts
supabase/functions/_shared/edge-auth.test.ts
supabase/functions/run-automations/index.ts
supabase/functions/start-cadences/index.ts
supabase/functions/sdr-ai/index.ts
supabase/functions/_shared/tokenAgente.ts
supabase/functions/_shared/tokenAgente.test.ts
supabase/functions/_shared/evolution-proxy.ts
supabase/functions/ai-copilot/index.ts
supabase/functions/blast-campaign-manage/index.ts
supabase/functions/blast-dispatch/index.ts
supabase/functions/campaign-variants/index.ts
supabase/functions/cloud-api-onboard-proxy/index.ts
supabase/functions/cloud-api-templates-proxy/index.ts
supabase/functions/event-admin-register/index.ts
supabase/functions/inbox-delete-messages/index.ts
supabase/functions/instagram-oauth/index.ts
supabase/functions/instagram-send/index.ts
supabase/functions/prospect-approach/index.ts
supabase/functions/prospect-dm-draft/index.ts
supabase/functions/prospect-dm-send/index.ts
supabase/functions/sdr-engine/index.ts
supabase/functions/sdr-knowledge-ingest/index.ts
supabase/functions/send-invite-email/index.ts
supabase/functions/whatsapp-instance-manage/index.ts
supabase/functions/whatsapp-manager/index.ts
supabase/functions/whatsapp-numbers-list/index.ts
supabase/functions/whatsapp-send/index.ts
supabase/functions/zapi-send/index.ts
<!-- /arquivos -->

## O que fazer em cada arquivo
Item 1 (commit próprio):
- `_shared/edge-auth.ts`: `identificarChamador(req, admin)` → `servico` (isCronAuthorized) | `usuario` (getUser + profiles.company_id + super_admin em user_roles) | null. `podeAgirNaEmpresa` pura. `naoAutorizado`.
- `run-automations`: só serviço; senão 401.
- `start-cadences`: chamador null → 401; fora da empresa do body → 403.
- `sdr-ai`: chamador null → 401; modo SDR exige serviço (403 para usuário); `meeting-reminders` aceita usuário, 403 se o `companyId` do body for de outra empresa.

Item 2 (commit seguinte):
- `_shared/tokenAgente.ts`: cópia do lemya (`payloadDoJwt`, `ehTokenDeAgente`).
- Nas 21 edges (e em `_shared/evolution-proxy.ts`, que faz o getUser de quem o importa, e em `edge-auth.ts`): logo após o `getUser` ok, se `ehTokenDeAgente(token)` → 401 `{ error: 'TOKEN_DE_AGENTE' }`.

## Contratos não óbvios
- Resposta de token de agente: `401 {"error":"TOKEN_DE_AGENTE"}`.
- Server-to-server continua igual: `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` ou `x-cron-secret: <CRON_SECRET>`.

## Critérios de aceite
- Chamada sem header às 3 edges: 401.
- `lead-inbound-handler` (inbound real) segue disparando automações, cadências e SDR.
- Front: mover deal / adicionar tag inicia cadência; gerar lembretes de reunião funciona.
- Usuário de outra empresa em `start-cadences`: 403.
- Token com `client_id` ou role `agente_mcp` nas 21 edges: 401 `TOKEN_DE_AGENTE`; token de sessão comum segue ok.
- `deno test` dos helpers verde; `deno check` sem erro novo (baseline sdr-ai: 14 erros pré-existentes).

## Decisões tomadas
- Usuário só age na própria empresa (`profiles.company_id`) ou super_admin: mesma regra multi-tenant do CLAUDE.md, sem papel mínimo porque qualquer vendedor move deal e cria tarefa.
- Modo SDR do `sdr-ai` fechado para usuário: o único chamador é server-to-server e o modo envia mensagem ao lead.
- `meeting-reminders` sem `companyId` no body (front não manda) segue aceito para usuário autenticado: só gera texto, não lê dado de outra empresa. Não mudei o front para não crescer escopo.
- Reaproveitado `isCronAuthorized` em vez de segredo novo: o `lead-inbound-handler` já manda Bearer service_role, nenhum chamador muda.
- `verify_jwt` continua `false` no config.toml: a auth no código cobre os dois tipos de chamador e mantém o mesmo padrão das edges de cron já travadas (A5).
- `tokenAgente.ts` igual ao do lemya, mais `respostaTokenDeAgente(headers)` (401 `TOKEN_DE_AGENTE`, com CORS do chamador): evita 21 formatos diferentes de resposta.
- Check inserido na linha seguinte ao `getUser`: token forjado com `client_id` e assinatura inválida também cai em 401, sem diferença prática.
- `_shared/evolution-proxy.ts` e `edge-auth.ts` devolvem `null` para token de agente (o chamador responde 401 genérico): são helpers que retornam usuário ou null, mudar o contrato só para o código de erro não compensa.
