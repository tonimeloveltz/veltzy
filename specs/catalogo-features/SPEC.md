# SPEC: Catálogo de recursos do Hub no Veltzy (Bloco D)

Trilha: G
Início: 2026-12-15 09:20
Merge: (preencher no merge)

Catálogo do Hub: chaves `product = 'veltzy'` (criadas no hub, `specs/catalogo-features/SPEC.md`, Bloco A)

Origem: hub `specs/catalogo-features/SPEC.md`, seção "Bloco D". Contrato e tabela de chaves: seção "Contrato entre repos" do mesmo arquivo.

<!-- arquivos -->
```
specs/catalogo-features/SPEC.md
src/types/database.ts
src/hooks/use-company-feature.ts
src/hooks/use-company-feature.test.ts
src/hooks/use-feature-flag.ts
src/components/auth/protected-route.tsx
src/components/auth/protected-route.test.tsx
src/components/layout/app-sidebar.tsx
src/App.tsx
src/pages/cadencias.tsx
supabase/functions/_shared/lead-inbound-handler.ts
supabase/functions/start-cadences/index.ts
supabase/functions/process-cadences/index.ts
supabase/functions/process-recurring-cadences/index.ts
supabase/functions/cadence-webhook/index.ts
```
<!-- /arquivos -->

## O que fazer (copiado do hub)

Depende de A no staging. Regenerar `src/types/supabase.ts`.

Arquivos:
```
src/types/supabase.ts
src/types/database.ts
src/hooks/use-company-feature.ts (novo)
src/hooks/use-feature-flag.ts
src/components/auth/protected-route.tsx
src/components/auth/protected-route.test.tsx
src/components/layout/app-sidebar.tsx
src/App.tsx
src/pages/cadencias.tsx
supabase/functions/_shared/lead-inbound-handler.ts
supabase/functions/start-cadences/index.ts
supabase/functions/process-cadences/index.ts
supabase/functions/process-recurring-cadences/index.ts
supabase/functions/cadence-webhook/index.ts
```

O que fazer:
1. `database.ts`: `CompanyFeatures` ganha `dashboard_enabled?`, `management_enabled?`, `deals_enabled?`, `tasks_enabled?`, `automations_enabled?`, `sdr_agent_v2?`.
2. `use-company-feature.ts`: `useCompanyFeature(key)` lendo `company.features` do auth store com a regra do contrato (lista local das chaves com padrão ligado: `dashboard_enabled`, `management_enabled`, `deals_enabled`, `tasks_enabled`; o resto `=== true`).
3. `use-feature-flag.ts`: deixa de ler `tenant_feature_flags`; vira fachada de `useCompanyFeature` (mantém `useFeatureFlag`/`useFeatureFlagStatus` para não mexer nos consumidores). Teste do `protected-route` ajustado.
4. `app-sidebar.tsx`: Dashboard, Gestão, Negócios, Tarefas com as chaves novas; Automações passa de `mkt_ativo_enabled` para `automations_enabled`.
5. `App.tsx`: `requireFeature` em `/deals`, `/tarefas`, `/gestao`, `/automacoes`; `/` com `dashboard_enabled` off redireciona para `/pipeline`.
6. `cadencias.tsx`: gate da página passa para `automations_enabled`.
7. Edges de cadência (`start-cadences`, `process-cadences`, `process-recurring-cadences`, `cadence-webhook`): gate passa de `mkt_ativo_enabled` para `automations_enabled`. `lead-inbound-handler.ts`: `sdr_agent_v2` lido de `companies.features` (=== true).

## Decisões tomadas

- `src/types/supabase.ts` não existe no Veltzy: os tipos são escritos à mão em `src/types/database.ts`. Sem regeneração; `CompanyFeatures` ganhou as 6 chaves.
- `FeatureGate` redirecionava para `/dashboard`, rota que não existe (caía no 404). Ganhou a prop `featureRedirect` (padrão `/`); `/` com `dashboard_enabled` desligado vai para `/pipeline`.
- `useCompanyFeatureStatus` usa `isLoading` do auth store: a chave vem do `company` já carregado, sem query extra. Fim do React Query em `use-feature-flag.ts`.
- `isCompanyFeatureOn` exportada e testada isolada (padrão ligado vs. só `true`), valor não booleano (`'true'`) conta como desligado.
- `start-cadences`: `reason` do skip passou de `mkt_ativo_not_enabled` para `automations_not_enabled` (ninguém consome o campo).
- `blast-dispatch` e `campaign-variants` seguem em `mkt_ativo_enabled` (Campanhas), sem mudança.
- Edges que importam `lead-inbound-handler.ts` e precisam de redeploy: `cloud-api-inbound`, `evolution-inbound`, `prospect-group-inbound`, `source-webhook`, `waha-inbound`, `zapi-webhook`. Mais as 4 de cadência.
- Trabalho feito em worktree (`~/projetos/veltzy-catalogo`): o tree principal tinha `deno.lock` modificado que bloqueava o checkout e não podia ser descartado.
