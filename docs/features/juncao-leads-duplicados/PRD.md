# PRD: Junção dos leads duplicados pelo 9º dígito

Origem: VEL-92 (https://linear.app/veltzgroup/issue/VEL-92). A correção que impede duplicados novos já está em produção (PRs #298 e #299, promovidos na #300; confirmado em 11/12/2026 com mensagem real caindo no lead com 9). Este PRD trata dos pares que já existiam.

## Objetivo

Juntar cada par de leads que é o mesmo celular com e sem o 9º dígito num lead só, sem perder mensagem, negócio, consentimento ou histórico, e com registro de cada junção para auditoria e eventual reversão manual.

## O que existe em produção (11/12/2026)

25 pares em 6 empresas, levantados por `vel92-pares-duplicados.sql` (mesma empresa, mesma chave `55 + DDD + 8 últimos dígitos`, uma forma com 13 e outra com 12 dígitos):

| Empresa | Pares | Observação |
|---|---|---|
| Solution Gifts | 9 | Card do Caio. Todos de 24/11 a 09/12, duplicado criado minutos depois da resposta |
| Veltz Group | 9 | Inclui "Renã Maciel" com os dois leads no mesmo `created_at` (importação) |
| MS Branding | 5 | Em Cailane e Francy o lead que fica é o **sem** 9 (chegou primeiro pelo WhatsApp) |
| Grupo Supreme Saúde | 1 | "Bosque da paz" x "Luana Machado": mesmo número, nomes sem relação. **Revisão manual** |
| Veltz Demonstração | 1 | Número da Leticia. Primeiro par a juntar em produção (dado próprio) |

"Lead que fica" = o mais antigo por `(created_at, id)`, a mesma regra que o inbound usa desde a #299. Depois do deploy, as mensagens novas já caem nele; o duplicado ficou com o histórico até 11/12.

## Decisões tomadas com a Leticia (11/12/2026)

1. **Função no Hub**, não script avulso: `veltzy.merge_leads(p_keep uuid, p_dup uuid, ...)` criada por migration, testada no staging e chamada par a par em produção.
2. **Negócios do duplicado são movidos** para o lead que fica. Se o lead que fica já tiver negócio **aberto** no mesmo pipeline, o negócio aberto do duplicado vai para `status = 'archived'`. Nada de negócio é apagado.

## O que aponta para um lead (levantado na baseline e nas migrations do Hub)

Mover `lead_id` de `p_dup` para `p_keep` em todas. As 3 marcadas têm unicidade que pode bater.

| Tabela | FK ao apagar o lead | Unicidade com `lead_id` |
|---|---|---|
| `veltzy.messages` | CASCADE | |
| `veltzy.deals` | CASCADE | (decisão 2) |
| `veltzy.tasks` | CASCADE | |
| `veltzy.message_queue` | CASCADE | |
| `veltzy.sdr_conversations` | CASCADE | |
| `veltzy.cadence_runs` | CASCADE | **UNIQUE (cadence_id, lead_id)** |
| `veltzy.lead_contact_events` | CASCADE | |
| `veltzy.event_registrations` | CASCADE | (únicos são por evento + whatsapp/token, não por lead) |
| `veltzy.lead_consents` | CASCADE | |
| `veltzy.blast_recipients` | SET NULL | **UNIQUE (campaign_id, lead_id)** |
| `veltzy.automation_logs` | SET NULL | |
| `veltzy.task_reminders` | SET NULL | |
| `veltzy.webhook_inbound_log` | SET NULL | |
| `veltzy.payments` | sem ação (bloqueia o DELETE) | |
| `veltzy.prospect_signals` | sem ação | |
| `veltzy.outbound_companies` | SET NULL | |
| `veltzy.sdr_followups` | **sem FK** (só coluna) | |
| `public.lead_transfer_requests` | **sem FK** (só coluna) | |

Fontes: `hub/supabase/migrations/00000000000000_baseline.sql` (linhas 6242-6547 e 3036), `20260916132336_lead_contact_events.sql`, `20260924202107_mkt_ativo_074_blast_tables.sql`, `20260924202232_mkt_ativo_078_cadences.sql`, `20261116100146_veltzy_eventos_fase1.sql` (event_registrations e lead_consents), `20261007001941_prospect_agente_grupos_dark.sql`, `20261130142123_outbound_fase1_tabelas.sql`.

**Por que a lista tem que ser completa:** o `DELETE` do duplicado no fim apaga em cascata tudo que ainda apontar para ele (mensagens, negócios, consentimentos). As duas tabelas sem FK ficariam órfãs sem erro. A Spec confere a lista de novo contra o schema real (`information_schema`) no staging antes de escrever a função, e a função falha se encontrar coluna `lead_id` não tratada (ver Padrões).

`veltzy.activity_logs` guarda `resource_id` sem FK. **Não é alterado** (é trilha de auditoria); a junção grava um registro novo lá (`action = 'lead_merged'`).

## Arquivos afetados

**Hub (onde a migration mora):**
- `hub/supabase/migrations/<timestamp>_veltzy_merge_leads.sql` (novo): tabela de auditoria `veltzy.lead_merges` e função `veltzy.merge_leads`.
- Teste da função no staging (SQL de verificação em arquivo, rodado pela Leticia).

**Veltzy:**
- `docs/features/juncao-leads-duplicados/` (PRD, Spec e o SQL de revisão dos pares).
- Nenhum código de frontend ou edge function nesta entrega.

## Padrões de implementação a seguir

Convenções do Hub conferidas nas migrations recentes e no lint (`hub/.github/scripts/supabase_lint_migrations.py`):

- Funções `SECURITY DEFINER` com `SET search_path TO ''` e nomes qualificados (`veltzy.leads`, `public.activity_logs`), como em `20261204214011_lemya_setores_gatilho_e_definers.sql`.
- **Sem `BEGIN`/`COMMIT` de topo** (a CLI já abre a transação; o lint barra).
- `DELETE FROM` dentro da função **exige** a linha `-- ci:allow-destructive <motivo>` no arquivo (o lint procura no texto todo, inclusive corpo de função).
- `REVOKE ALL ... FROM PUBLIC, anon, authenticated` e `GRANT EXECUTE ... TO service_role`. A Leticia chama pelo SQL Editor (role `postgres`).

Guarda contra tabela esquecida, dentro da função, antes do `DELETE`:

```sql
-- Qualquer coluna lead_id que ainda aponte para o duplicado aborta a juncao.
for r in
  select table_schema, table_name
  from information_schema.columns
  where column_name = 'lead_id' and table_schema in ('veltzy', 'public')
loop
  execute format('select count(*) from %I.%I where lead_id = $1', r.table_schema, r.table_name)
    into v_restantes using p_dup;
  if v_restantes > 0 then
    raise exception 'merge_leads: %.% ainda tem % linha(s) do duplicado', r.table_schema, r.table_name, v_restantes;
  end if;
end loop;
```

## Regras da junção (para a Spec detalhar)

1. **Validações antes de tudo:** os dois leads existem, são da mesma empresa, são diferentes, e os telefones são variantes um do outro (`55 + DDD + 8 últimos` iguais). Qualquer falha aborta sem gravar nada.
2. **Cópia do duplicado antes de apagar:** `veltzy.lead_merges` guarda `keep_id`, `dup_id`, `company_id`, o `to_jsonb` do lead duplicado, as linhas que forem apagadas por conflito de unicidade, a contagem movida por tabela, quem chamou e quando. É o backup e a prova da operação.
3. **Campos do lead que fica:** preencher o que estiver vazio com o valor do duplicado (email, company_name, instagram_handle, linkedin_url, avatar_url, assigned_to, whatsapp_instance_name, cloud_api_number_id, whatsapp_provider); `tags` vira a união; `last_customer_message_at` e `first_response_at` ficam com o mais recente e o mais antigo, respectivamente; **`marketing_opt_out` = verdadeiro se qualquer um dos dois for verdadeiro**. Nome do lead que fica não muda.
4. **Telefone final:** parâmetro `p_phone` opcional. Sem ele, fica o telefone do lead que fica. Recomendação para a lista de revisão: usar a forma **sem** o 9 quando ela veio de mensagem recebida, porque é o registro real da conta no WhatsApp e a Cloud API envia para o número como está (ver PRD do nono dígito). Como o UNIQUE `(company_id, phone)` impede duas linhas com o mesmo número, a troca acontece depois do `DELETE` do duplicado.
5. **Conflitos de unicidade:** `cadence_runs` e `blast_recipients`: fica a linha do lead que fica, a do duplicado vai para a cópia e é apagada (em `blast_recipients` a Spec troca isso por `lead_id = NULL`). `lead_consents` não tem índice único (ver Spec): todos são movidos, ativos e revogados.
6. **Uma transação por par.** Falhou qualquer passo, nada muda.
7. **Log:** uma linha em `veltzy.activity_logs` com `action = 'lead_merged'`, `resource_type = 'lead'`, `resource_id = p_keep` e `metadata` com `dup_id` e contagens.

## LGPD

- **Papel e base legal:** cada empresa é a controladora dos seus leads e o Veltzy é o operador (art. 39: trata conforme instrução do controlador). A junção não coleta dado novo e serve ao princípio da **qualidade dos dados** (art. 6º, V: exatidão e atualização). Base: a mesma da coleta original de cada lead; a junção não muda a finalidade.
- **Instrução do controlador por empresa:** Solution Gifts pediu (relato do Caio no VEL-92). Veltz Group e Veltz Demonstração são da casa. **MS Branding e Grupo Supreme Saúde precisam de OK da empresa antes**, porque juntar muda o cadastro de clientes delas.
- **Oposição e consentimento preservados:** opt-out de qualquer um dos dois vale para o lead final (art. 18, §2º). Consentimento ativo mais antigo é mantido como prova (art. 8º, §2º: ônus da prova é do controlador). Revogações nunca são descartadas.
- **Registro da operação:** `veltzy.lead_merges` + `activity_logs` atendem ao registro das operações de tratamento (art. 37).
- **RLS da tabela nova:** `veltzy.lead_merges` guarda dado pessoal do lead apagado. RLS ligada com policy só para `is_super_admin()`; nenhum acesso para membros das empresas. Acesso de escrita só pela função.
- **Retenção da cópia:** a cópia em `lead_merges.dup_snapshot` existe para reverter um erro. **A decidir na Spec:** prazo de guarda (sugestão: 90 dias, depois limpar `dup_snapshot` e manter só ids e contagens).

## Fora de escopo

- **Botão "mesclar contatos" na interface.** A função fica pronta para isso, mas a tela é outra frente.
- **Juntar duplicados por outros motivos** (email igual, nome parecido). A função valida que os telefones são variantes do 9º dígito e recusa o resto.
- **O par "Bosque da paz" x "Luana Machado"** fica fora da rodada até alguém da Grupo Supreme Saúde confirmar que é a mesma pessoa.
- **`prospect_contacted.person_key`** (sha256 do telefone): também tem o problema do 9, mas é chave de deduplicação de prospecção, não aponta para lead. Card próprio.
- Reescrever `activity_logs` antigos que apontam para o duplicado.
