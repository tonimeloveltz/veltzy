# Spec: Junção dos leads duplicados pelo 9º dígito

PRD: `docs/features/juncao-leads-duplicados/PRD.md`. Card: VEL-92.

## Resumo executivo

Uma migration no Hub cria `veltzy.merge_leads(p_keep, p_dup, p_instrucao, p_phone)`. Cada chamada junta um par de leads que é o mesmo celular com e sem o 9: move tudo do duplicado para o lead que fica, guarda cópia dos dois em `veltzy.lead_merges` e só então apaga o duplicado. A cópia é limpa sozinha em 90 dias. A função é testada no staging e chamada par a par em produção, com OK da Leticia a cada par.

## Correções ao PRD (conferido no Hub, `origin/develop` em 11/12/2026)

A pesquisa da Spec e a conferência do schema (rodada no staging e em produção em 11/12) acharam cinco pontos em que o PRD estava errado ou incompleto. A Spec segue o que está abaixo:

1. **O log vai para `veltzy.activity_logs`**, não para `public.activity_logs`. É a tabela que os gatilhos `log_lead_activity` e `log_deal_activity` gravam e que o Veltzy lê (`src/services/activity-logs.service.ts`). A `public.activity_logs` também existe, mas o Veltzy não a usa.
2. **`lead_consents` não tem índice único.** `idx_lead_consents_valid` é um índice comum (`20261116100146_veltzy_eventos_fase1.sql:276`, cópia do DDL original de templates). Não existe conflito para resolver: **todos os consentimentos são movidos**, ativos e revogados. Isso é mais forte para a LGPD do que escolher um, porque nenhuma prova é descartada.
3. **`leads.whatsapp_provider` existe nos dois bancos, mas em nenhuma migration do Hub** (conferência de 11/12: `text`, staging e produção). Ela entra na lista de campos que o lead que fica herda quando estiver vazio. O drift (coluna sem migration) fica registrado aqui e não é corrigido nesta entrega.
4. **"Aberto" significa `open` ou `pending_assignment`.** O Veltzy trata os dois como ativos e cita um índice único `idx_deals_unique_active_per_pipeline` em `(lead_id, pipeline_id)` (`src/services/deals.service.ts:262`, origem em `docs/legado/migrations-veltzy/065_...sql`). A conferência de 11/12 mostrou que **esse índice não existe** nem no staging nem em produção. Nada muda na função: o negócio ativo excedente do duplicado é arquivado antes de mover (decisão 2 do PRD), e se o índice vier a ser criado a ordem já está certa.
5. **`veltzy.outbound_companies` existe no staging e não em produção** (o outbound ainda não foi promovido). O loop da função pula, com `to_regclass`, tabela que não existe no ambiente e marca `"ausente"` nas contagens. Sem isso a função daria erro em produção.

`blast_recipients` também muda em relação ao PRD. Quando há conflito, a linha do duplicado **não é apagada**: só perde o `lead_id`, que é o mesmo efeito do `ON DELETE SET NULL` que o `DELETE` teria. A linha é o registro do envio da campanha e guarda o telefone.

## Conferido no schema (as 18 tabelas, mais `deals`)

| Tabela | Como a função trata |
|---|---|
| `veltzy.deals` | Arquiva o ativo do duplicado quando o lead que fica já tem ativo no mesmo pipeline. Depois move todos |
| `veltzy.cadence_runs` | Se os dois estão na mesma cadência, a execução do duplicado vai para `removidos` e é apagada. Depois move |
| `veltzy.blast_recipients` | Se os dois estão na mesma campanha, a linha do duplicado fica com `lead_id = NULL`. Depois move |
| `messages`, `tasks`, `message_queue`, `sdr_conversations`, `lead_contact_events`, `event_registrations`, `lead_consents`, `automation_logs`, `task_reminders`, `webhook_inbound_log`, `payments`, `prospect_signals`, `outbound_companies`, `sdr_followups` (todas `veltzy.`) e `public.lead_transfer_requests` | `UPDATE ... SET lead_id = keep`. Tabela ausente no ambiente é pulada (`outbound_companies` em produção) |

`sdr_conversations` não precisa de tratamento: o `sdr-engine` busca a conversa ativa com `.order('last_activity_at').limit(1)` (`supabase/functions/sdr-engine/conversation-state.ts:43`), então duas conversas ativas no mesmo lead não quebram nada.

**Gatilhos que disparam** (conferidos nas migrations):
- `trg_log_deal_activity`: grava `status_changed` para cada negócio arquivado. Trocar `lead_id` não gera log.
- `on_lead_activity`: grava `assigned` se o lead que fica não tinha responsável e herdar um.
- `on_updated` e `sync_name_parts` em `leads`: nada a tratar, porque o nome não muda.
- `on_message_received` é só de `INSERT`. Mover mensagem não dispara nada.

O histórico antigo do duplicado em `activity_logs` (`resource_id = dup`) **não é reescrito**, como diz o PRD. Fica registrado no `lead_merged` (`metadata.dup_id`).

## Pré-condições

- [ ] Branch do Veltzy `feat/juncao-leads-duplicados` com o `PRD.md` já em commit (hoje está untracked).
- [ ] Hub com `origin/develop` atualizada (`git fetch`). A develop local estava em `a231d22`, atrás de `7266026`.
- [x] **Conferência do schema rodada no staging e em produção** em 11/12/2026 (resultado em "O que esperar").
- [ ] Lead "Teste VEL92 Antigo" (`5567990000001`) existe na Veltz Demonstração do staging (criado no teste do nono dígito).
- [ ] `node` com `libpg-query` 18.x para validar os SQL (já instalado no scratchpad; é a única versão com `parsePlPgSQL`).

## Decisões desta Spec

| Ponto | Decisão |
|---|---|
| Retenção da cópia (pendente no PRD) | **90 dias**, limpa por cron diário (`veltzy-lead-merges-retencao`, 06:40 UTC). Vencido o prazo, saem `keep_snapshot`, `dup_snapshot` e `removidos`; ficam ids, telefones, instrução e contagens. Mesmo padrão de `outbound_anonymize_stale_contacts` (`20261130142123_outbound_fase1_tabelas.sql:262`). Cron, não lembrete manual, porque os descartes manuais de backup (`leads_col_backup_20260814`, prazo 12/11) dependem de alguém lembrar |
| Quem pediu | `p_instrucao text` **obrigatório**: quem da empresa autorizou e quando. É a instrução do controlador (LGPD art. 39) e fica em `lead_merges.instrucao`. `executado_por` grava o `session_user`, que pelo SQL Editor é sempre `postgres`, então a autoria real está em `p_instrucao` |
| Cópia do lead que fica | `keep_snapshot` também é guardado: reverter o preenchimento de campos exige saber como o lead estava |
| Observações | Se as duas existem e são diferentes, concatena (`fica` + linha em branco + `duplicado`). As outras colunas de texto só preenchem vazio |
| `ai_score` | Maior dos dois |
| Atomicidade | A chamada `select veltzy.merge_leads(...)` é uma instrução só; pelo SQL Editor ela já é atômica. **Não** envolver em `BEGIN`/`COMMIT` |
| Concorrência | `FOR UPDATE` nos dois leads, na ordem do id. Mensagem que chegue durante a junção espera; se ela estiver ligada ao duplicado, falha na FK depois do `DELETE` (janela de milissegundos; depois do deploy de 11/12 o inbound já escolhe o lead mais antigo) |
| Acesso | Função: `REVOKE` de `PUBLIC, anon, authenticated`, `EXECUTE` só para `service_role`. Tabela: RLS ligada, `SELECT` só para `veltzy.is_super_admin()`, nenhuma escrita fora da função |
| Interface | Uma linha em `activity-logs-dashboard.tsx` para o log aparecer como "Juntou contatos" em vez de `lead_merged`. A aba do negócio (`deal-timeline.tsx`) **não** mostra o log, por desenho: o bloco "Contato" só exibe o que é mais antigo que o primeiro log do negócio. Não mexer nela |

## Arquivos a criar

### `hub/supabase/migrations/<timestamp>_veltzy_merge_leads.sql` (novo)

**Propósito:** tabela de auditoria, função de junção, função e cron de retenção.

**Nome:** `date -u +%Y%m%d%H%M%S` no momento de criar, mais `_veltzy_merge_leads.sql`. Tem que ser maior que a última migration da `origin/develop` do Hub (hoje `20261211141911`).

**O que implementar:** o arquivo abaixo, **inteiro e sem mudanças**. Ele foi validado com `parse` e `parsePlPgSQL` do libpg-query 18 e passa nas regex do lint do Hub: não tem `BEGIN`/`COMMIT` de topo, e a linha `ci:allow-destructive` cobre o `DELETE FROM` do corpo das funções. Se o passo 1 mostrar tabela nova, ela entra em `c_tabelas` (ou ganha tratamento próprio, se tiver índice único com `lead_id`) antes de criar o arquivo.

```sql
-- VEL-92: juncao dos leads duplicados pelo 9º digito.
--
-- Cria veltzy.lead_merges (auditoria e copia do lead apagado) e veltzy.merge_leads,
-- que junta UM par por chamada: move tudo do duplicado para o lead que fica, guarda
-- copia, apaga o duplicado e grava o log. A funcao e uma instrucao so, entao a
-- chamada pelo SQL Editor ja e atomica: qualquer erro desfaz o par inteiro.
--
-- Spec: veltzy/docs/features/juncao-leads-duplicados/Spec.md
--
-- ci:allow-destructive merge_leads apaga o lead duplicado depois de mover tudo e guardar copia em lead_merges; a retencao limpa a copia em 90 dias

-- ---------------------------------------------------------------------------
-- 1. Auditoria
-- ---------------------------------------------------------------------------
-- keep_id e dup_id sem FK de proposito: o duplicado deixa de existir, e o registro
-- tem que sobreviver a ele (LGPD art. 37, registro das operacoes).
CREATE TABLE IF NOT EXISTS veltzy.lead_merges (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  keep_id             uuid NOT NULL,
  dup_id              uuid NOT NULL,
  phone_keep          text NOT NULL,
  phone_dup           text NOT NULL,
  phone_final         text NOT NULL,
  instrucao           text NOT NULL,
  executado_por       text NOT NULL DEFAULT session_user,
  executado_uid       uuid,
  contagens           jsonb NOT NULL DEFAULT '{}'::jsonb,
  keep_snapshot       jsonb,
  dup_snapshot        jsonb,
  removidos           jsonb NOT NULL DEFAULT '[]'::jsonb,
  snapshot_expira_em  date NOT NULL DEFAULT (current_date + 90),
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_merges_company ON veltzy.lead_merges (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_merges_expira ON veltzy.lead_merges (snapshot_expira_em)
  WHERE dup_snapshot IS NOT NULL;

ALTER TABLE veltzy.lead_merges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON veltzy.lead_merges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON veltzy.lead_merges TO authenticated;

DROP POLICY IF EXISTS lead_merges_select_super_admin ON veltzy.lead_merges;
CREATE POLICY lead_merges_select_super_admin ON veltzy.lead_merges
  FOR SELECT TO authenticated
  USING (veltzy.is_super_admin());

-- ---------------------------------------------------------------------------
-- 2. Juncao de um par
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION veltzy.merge_leads(
  p_keep      uuid,
  p_dup       uuid,
  p_instrucao text,
  p_phone     text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  -- Tabelas sem conflito de unicidade: o UPDATE simples basta. deals, cadence_runs e
  -- blast_recipients tem tratamento proprio antes do loop; as duas ultimas entram nele
  -- so para mover o que sobrou sem conflito.
  c_tabelas CONSTANT text[] := ARRAY[
    'veltzy.messages', 'veltzy.tasks', 'veltzy.message_queue', 'veltzy.sdr_conversations',
    'veltzy.cadence_runs', 'veltzy.lead_contact_events', 'veltzy.event_registrations',
    'veltzy.lead_consents', 'veltzy.blast_recipients', 'veltzy.automation_logs',
    'veltzy.task_reminders', 'veltzy.webhook_inbound_log', 'veltzy.payments',
    'veltzy.prospect_signals', 'veltzy.outbound_companies', 'veltzy.sdr_followups',
    'public.lead_transfer_requests'
  ];
  c_celular CONSTANT text := '^55[0-9]{2}(9[6-9][0-9]{7}|[6-9][0-9]{7})$';
  v_keep       veltzy.leads%ROWTYPE;
  v_dup        veltzy.leads%ROWTYPE;
  v_phone      text;
  v_merge_id   uuid;
  v_contagens  jsonb := '{}'::jsonb;
  v_removidos  jsonb := '[]'::jsonb;
  v_arquivados jsonb;
  v_lote       jsonb;
  v_tabela     text;
  v_n          integer;
  r            record;
BEGIN
  -- 1. Validacoes. Nada foi gravado ate aqui.
  IF p_keep IS NULL OR p_dup IS NULL OR p_keep = p_dup THEN
    RAISE EXCEPTION 'merge_leads: informe dois leads diferentes';
  END IF;
  IF coalesce(btrim(p_instrucao), '') = '' THEN
    RAISE EXCEPTION 'merge_leads: p_instrucao e obrigatoria (quem da empresa pediu ou autorizou a juncao)';
  END IF;

  -- Trava os dois na ordem do id: duas chamadas simultaneas nao entram em deadlock,
  -- e um inbound que chegue no meio espera o fim da transacao.
  PERFORM 1 FROM veltzy.leads WHERE id IN (p_keep, p_dup) ORDER BY id FOR UPDATE;

  SELECT * INTO v_keep FROM veltzy.leads WHERE id = p_keep;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'merge_leads: lead que fica % nao existe', p_keep;
  END IF;
  SELECT * INTO v_dup FROM veltzy.leads WHERE id = p_dup;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'merge_leads: lead duplicado % nao existe', p_dup;
  END IF;
  IF v_keep.company_id <> v_dup.company_id THEN
    RAISE EXCEPTION 'merge_leads: os leads sao de empresas diferentes';
  END IF;
  IF NOT (v_keep.phone ~ c_celular AND v_dup.phone ~ c_celular
          AND length(v_keep.phone) <> length(v_dup.phone)
          AND substr(v_keep.phone, 1, 4) || right(v_keep.phone, 8)
            = substr(v_dup.phone, 1, 4) || right(v_dup.phone, 8)) THEN
    RAISE EXCEPTION 'merge_leads: % e % nao sao o mesmo celular com e sem o 9', v_keep.phone, v_dup.phone;
  END IF;

  v_phone := coalesce(p_phone, v_keep.phone);
  IF v_phone NOT IN (v_keep.phone, v_dup.phone) THEN
    RAISE EXCEPTION 'merge_leads: p_phone % tem que ser % ou %', p_phone, v_keep.phone, v_dup.phone;
  END IF;

  -- 2. Copia dos dois leads antes de qualquer mudanca.
  INSERT INTO veltzy.lead_merges (
    company_id, keep_id, dup_id, phone_keep, phone_dup, phone_final,
    instrucao, executado_por, executado_uid, keep_snapshot, dup_snapshot
  ) VALUES (
    v_keep.company_id, p_keep, p_dup, v_keep.phone, v_dup.phone, v_phone,
    btrim(p_instrucao), session_user, auth.uid(), to_jsonb(v_keep), to_jsonb(v_dup)
  ) RETURNING id INTO v_merge_id;

  -- 3. Negocios. Ativo do duplicado em pipeline onde o que fica ja tem ativo vai para
  -- archived ANTES de mover: o indice unico de ativo por (lead, pipeline), quando
  -- existe, recusaria o UPDATE. Nenhum negocio e apagado.
  WITH arq AS (
    UPDATE veltzy.deals d SET status = 'archived'
    WHERE d.lead_id = p_dup
      AND d.status IN ('open', 'pending_assignment')
      AND EXISTS (
        SELECT 1 FROM veltzy.deals k
        WHERE k.lead_id = p_keep
          AND k.pipeline_id IS NOT DISTINCT FROM d.pipeline_id
          AND k.status IN ('open', 'pending_assignment'))
    RETURNING d.id
  )
  SELECT coalesce(jsonb_agg(arq.id), '[]'::jsonb) INTO v_arquivados FROM arq;
  v_contagens := v_contagens || jsonb_build_object('deals_arquivados', v_arquivados);

  UPDATE veltzy.deals SET lead_id = p_keep WHERE lead_id = p_dup;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_contagens := v_contagens || jsonb_build_object('veltzy.deals', v_n);

  -- 4. cadence_runs: UNIQUE (cadence_id, lead_id). Fica a execucao do lead que fica;
  -- a do duplicado vai para a copia e sai.
  WITH del AS (
    DELETE FROM veltzy.cadence_runs c
    WHERE c.lead_id = p_dup
      AND EXISTS (SELECT 1 FROM veltzy.cadence_runs k
                  WHERE k.lead_id = p_keep AND k.cadence_id = c.cadence_id)
    RETURNING c.*
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('tabela', 'veltzy.cadence_runs', 'linha', to_jsonb(del))), '[]'::jsonb)
    INTO v_lote FROM del;
  v_removidos := v_removidos || v_lote;

  -- 5. blast_recipients: UNIQUE (campaign_id, lead_id). A linha do duplicado fica
  -- (e o registro do envio, com o telefone), so perde o lead_id: e o mesmo que o
  -- ON DELETE SET NULL faria.
  UPDATE veltzy.blast_recipients b SET lead_id = NULL
  WHERE b.lead_id = p_dup
    AND EXISTS (SELECT 1 FROM veltzy.blast_recipients k
                WHERE k.lead_id = p_keep AND k.campaign_id = b.campaign_id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_contagens := v_contagens || jsonb_build_object('blast_recipients_desvinculados', v_n);

  -- 6. Todo o resto: troca o lead_id.
  FOREACH v_tabela IN ARRAY c_tabelas LOOP
    -- Tabela que nao existe neste ambiente (outbound_companies faltava em producao
    -- em 11/12/2026) e pulada. A guarda do passo 8 continua cobrindo as que existem.
    IF to_regclass(v_tabela) IS NULL THEN
      v_contagens := v_contagens || jsonb_build_object(v_tabela, 'ausente');
      CONTINUE;
    END IF;
    EXECUTE format('UPDATE %s SET lead_id = $1 WHERE lead_id = $2', v_tabela) USING p_keep, p_dup;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_contagens := v_contagens || jsonb_build_object(v_tabela, v_n);
  END LOOP;

  -- 7. Campos do lead que fica. Nome nao muda. Vazio recebe o valor do duplicado.
  UPDATE veltzy.leads k SET
    email                  = coalesce(k.email, v_dup.email),
    company_name           = coalesce(k.company_name, v_dup.company_name),
    instagram_id           = coalesce(k.instagram_id, v_dup.instagram_id),
    linkedin_id            = coalesce(k.linkedin_id, v_dup.linkedin_id),
    instagram_handle       = coalesce(k.instagram_handle, v_dup.instagram_handle),
    linkedin_url           = coalesce(k.linkedin_url, v_dup.linkedin_url),
    avatar_url             = coalesce(k.avatar_url, v_dup.avatar_url),
    source_id              = coalesce(k.source_id, v_dup.source_id),
    assigned_to            = coalesce(k.assigned_to, v_dup.assigned_to),
    whatsapp_instance_name = coalesce(k.whatsapp_instance_name, v_dup.whatsapp_instance_name),
    cloud_api_number_id    = coalesce(k.cloud_api_number_id, v_dup.cloud_api_number_id),
    whatsapp_provider      = coalesce(k.whatsapp_provider, v_dup.whatsapp_provider),
    ad_context             = coalesce(k.ad_context, v_dup.ad_context),
    transfer_summary       = coalesce(k.transfer_summary, v_dup.transfer_summary),
    observations           = CASE
                               WHEN k.observations IS NULL THEN v_dup.observations
                               WHEN v_dup.observations IS NULL OR v_dup.observations = k.observations THEN k.observations
                               ELSE k.observations || E'\n\n' || v_dup.observations
                             END,
    tags                   = coalesce((SELECT array_agg(DISTINCT t ORDER BY t)
                                       FROM unnest(k.tags || v_dup.tags) AS t), '{}'::text[]),
    marketing_opt_out      = k.marketing_opt_out OR v_dup.marketing_opt_out,
    opt_out_at             = CASE
                               WHEN k.marketing_opt_out OR v_dup.marketing_opt_out
                                 THEN least(k.opt_out_at, v_dup.opt_out_at)
                               ELSE k.opt_out_at
                             END,
    last_customer_message_at = greatest(k.last_customer_message_at, v_dup.last_customer_message_at),
    first_response_at      = least(k.first_response_at, v_dup.first_response_at),
    ai_score               = greatest(k.ai_score, v_dup.ai_score)
  WHERE k.id = p_keep;

  -- 8. Guarda: qualquer FK para leads, ou coluna lead_id sem FK, que ainda aponte para
  -- o duplicado aborta tudo. Sem isto, o DELETE abaixo apagaria em cascata o que uma
  -- tabela nova (criada depois desta funcao) tivesse do duplicado.
  FOR r IN
    SELECT n.nspname AS esquema, c.relname AS tabela, a.attname AS coluna
    FROM pg_catalog.pg_constraint fk
    JOIN pg_catalog.pg_class c ON c.oid = fk.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = fk.conrelid AND a.attnum = ANY (fk.conkey)
    WHERE fk.contype = 'f' AND fk.confrelid = 'veltzy.leads'::regclass
    UNION
    SELECT n.nspname, c.relname, a.attname
    FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE a.attname = 'lead_id' AND NOT a.attisdropped
      AND c.relkind IN ('r', 'p') AND n.nspname IN ('veltzy', 'public')
  LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I = $1', r.esquema, r.tabela, r.coluna)
      INTO v_n USING p_dup;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'merge_leads: %.%.% ainda tem % linha(s) do duplicado; incluir a tabela na funcao',
        r.esquema, r.tabela, r.coluna, v_n;
    END IF;
  END LOOP;

  -- 9. Apaga o duplicado. So depois disso o telefone final pode ser gravado, porque
  -- UNIQUE (company_id, phone) nao deixa duas linhas com o mesmo numero.
  DELETE FROM veltzy.leads WHERE id = p_dup;

  IF v_phone <> v_keep.phone THEN
    UPDATE veltzy.leads SET phone = v_phone WHERE id = p_keep;
  END IF;

  -- 10. Registro.
  UPDATE veltzy.lead_merges
     SET contagens = v_contagens, removidos = v_removidos
   WHERE id = v_merge_id;

  INSERT INTO veltzy.activity_logs (company_id, user_id, action, resource_type, resource_id, metadata)
  VALUES (v_keep.company_id, auth.uid(), 'lead_merged', 'lead', p_keep,
          jsonb_build_object('merge_id', v_merge_id, 'dup_id', p_dup,
                             'phone_dup', v_dup.phone, 'phone_final', v_phone));

  RETURN jsonb_build_object(
    'merge_id', v_merge_id,
    'keep_id', p_keep,
    'phone_final', v_phone,
    'contagens', v_contagens,
    'removidos', jsonb_array_length(v_removidos)
  );
END;
$$;

REVOKE ALL ON FUNCTION veltzy.merge_leads(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION veltzy.merge_leads(uuid, uuid, text, text) TO service_role;

COMMENT ON FUNCTION veltzy.merge_leads(uuid, uuid, text, text) IS
  'VEL-92: junta um par de leads que e o mesmo celular com e sem o 9º digito. Copia em veltzy.lead_merges.';

-- ---------------------------------------------------------------------------
-- 3. Retencao da copia (90 dias)
-- ---------------------------------------------------------------------------
-- A copia existe para reverter um erro. Vencido o prazo, sai o dado pessoal
-- (snapshots e linhas removidas) e ficam ids, telefones-chave e contagens como
-- prova da operacao. Mesmo padrao de outbound_anonymize_stale_contacts.
CREATE OR REPLACE FUNCTION veltzy.lead_merges_expirar_copias()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  n integer;
BEGIN
  UPDATE veltzy.lead_merges
     SET keep_snapshot = NULL, dup_snapshot = NULL, removidos = '[]'::jsonb
   WHERE snapshot_expira_em <= current_date
     AND (dup_snapshot IS NOT NULL OR keep_snapshot IS NOT NULL OR removidos <> '[]'::jsonb);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION veltzy.lead_merges_expirar_copias() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'veltzy-lead-merges-retencao';
  PERFORM cron.schedule('veltzy-lead-merges-retencao', '40 6 * * *',
                        'select veltzy.lead_merges_expirar_copias()');
END $$;
```

### `docs/features/juncao-leads-duplicados/sql/00-conferencia-schema.sql` (novo, Veltzy)

**Propósito:** conferir o schema real antes de aplicar. Só leitura. A Leticia roda no staging e em produção.

**O que esperar (resultado real de 11/12/2026):** no staging, 16 linhas `fk`; em produção, 15, porque falta `outbound_companies`. Também 2 linhas `lead_id_sem_fk` (`sdr_followups` e `lead_transfer_requests`) e 2 linhas `unico` (`cadence_runs` e `blast_recipients`). Por fim, 34 colunas de `leads`, inclusive `whatsapp_provider`, e `pg_cron` 1.6.4. Fora a `outbound_companies`, staging e produção deram o mesmo resultado. Rodar de novo só se a migration atrasar e o schema mudar. Se aparecer qualquer outra `fk`, `lead_id_sem_fk` ou `unico`: parar e ajustar a função antes de criar a migration. Se faltar coluna de `leads` citada no passo 7 da função, também.

```sql
-- VEL-92 juncao: conferencia do schema real. Somente leitura.
-- Rodar no staging e em producao ANTES de aplicar a migration, e comparar com a
-- tabela "Conferido no schema" da Spec. Linha que nao estiver la = parar e avisar.

-- 1. Toda FK que aponta para veltzy.leads, com o que acontece ao apagar o lead
select 'fk' as tipo,
       fk.conrelid::regclass::text as tabela,
       a.attname::text as coluna,
       case fk.confdeltype
         when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'a' then 'NO ACTION'
         when 'r' then 'RESTRICT' when 'd' then 'SET DEFAULT'
       end as detalhe
from pg_constraint fk
join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = any (fk.conkey)
where fk.contype = 'f' and fk.confrelid = 'veltzy.leads'::regclass

union all

-- 2. Coluna lead_id sem FK (o DELETE nao avisa nada sobre elas)
select 'lead_id_sem_fk', c.oid::regclass::text, a.attname::text, null
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
where a.attname = 'lead_id' and not a.attisdropped
  and c.relkind in ('r', 'p') and n.nspname in ('veltzy', 'public')
  and not exists (
    select 1 from pg_constraint fk
    where fk.contype = 'f' and fk.conrelid = c.oid
      and a.attnum = any (fk.conkey) and fk.confrelid = 'veltzy.leads'::regclass)

union all

-- 3. Indice unico que inclui lead_id (conflito ao mover)
select 'unico', i.indrelid::regclass::text, a.attname::text, pg_get_indexdef(i.indexrelid)
from pg_index i
join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
where i.indisunique and a.attname = 'lead_id'

union all

-- 4. Colunas de veltzy.leads (a funcao cita 25 delas)
select 'coluna_leads', 'veltzy.leads', column_name::text, data_type::text
from information_schema.columns
where table_schema = 'veltzy' and table_name = 'leads'

union all

-- 5. pg_cron disponivel (a retencao usa)
select 'extensao', extname::text, extversion::text, null
from pg_extension where extname = 'pg_cron'

order by 1, 2, 3;
```

### `docs/features/juncao-leads-duplicados/sql/01-teste-staging.sql` (novo, Veltzy)

**Propósito:** testar a função no staging com um par montado a partir do lead de teste do nono dígito. Cada bloco roda sozinho. No bloco 2, **cada `select` roda sozinho**: o SQL Editor para no primeiro erro, e ali o erro é o resultado esperado.

```sql
-- VEL-92 juncao: teste da veltzy.merge_leads no STAGING. Nunca rodar em producao.
-- Empresa Veltz Demonstracao. Lead que fica: "Teste VEL92 Antigo" (5567990000001),
-- criado no teste do nono digito. O duplicado (556790000001) nasce aqui com id fixo.
-- Rodar um bloco por vez, na ordem, e conferir o resultado de cada um.

-- =============================================================================
-- BLOCO 1: monta o duplicado e o que aponta para ele
-- =============================================================================
do $$
declare
  c_empresa constant uuid := '44f69ec0-cf37-44cc-be4c-130930f45f45';
  c_dup     constant uuid := '00000000-0000-4000-8000-000000000092';
  v_keep    uuid;
begin
  select id into v_keep from veltzy.leads
  where company_id = c_empresa and phone = '5567990000001';
  if v_keep is null then
    raise exception 'lead Teste VEL92 Antigo (5567990000001) nao existe no staging';
  end if;

  insert into veltzy.leads (id, company_id, name, phone, email, tags, observations,
                            marketing_opt_out, opt_out_at, last_customer_message_at)
  values (c_dup, c_empresa, 'Teste VEL92 Duplicado', '556790000001', 'dup.vel92@exemplo.com',
          array['vel92-dup'], 'observacao do duplicado', true, now() - interval '1 day', now());

  insert into veltzy.messages (company_id, lead_id, content, sender_type)
  values (c_empresa, c_dup, 'Teste VEL92: mensagem do duplicado', 'human');

  insert into veltzy.tasks (company_id, lead_id, type, title)
  values (c_empresa, c_dup, 'todo', 'Teste VEL92: tarefa do duplicado');

  insert into veltzy.lead_consents (company_id, lead_id, finalidade, termo_versao, origem)
  values (c_empresa, c_dup, 'marketing_whatsapp', 'teste-vel92', 'manual');

  -- Negocio ativo no mesmo pipeline do negocio ativo do lead que fica: tem que ser arquivado.
  insert into veltzy.deals (company_id, lead_id, name, pipeline_id, stage_id, status)
  select company_id, c_dup, 'Teste VEL92 negocio do duplicado', pipeline_id, stage_id, 'open'
  from veltzy.deals
  where lead_id = v_keep and status in ('open', 'pending_assignment')
  limit 1;
  if not found then
    raise notice 'lead que fica nao tem negocio ativo: o arquivamento nao sera testado';
  end if;
end $$;

-- =============================================================================
-- BLOCO 2: recusas (cada linha deve dar ERRO com a mensagem indicada, e nada muda)
-- =============================================================================
-- Esperado: "informe dois leads diferentes"
select veltzy.merge_leads('00000000-0000-4000-8000-000000000092', '00000000-0000-4000-8000-000000000092', 'teste');
-- Esperado: "p_instrucao e obrigatoria"
select veltzy.merge_leads((select id from veltzy.leads where phone = '5567990000001' and company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45'),
                          '00000000-0000-4000-8000-000000000092', '  ');
-- Esperado: "p_phone ... tem que ser"
select veltzy.merge_leads((select id from veltzy.leads where phone = '5567990000001' and company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45'),
                          '00000000-0000-4000-8000-000000000092', 'teste', '5511999999999');
-- Esperado: "nao sao o mesmo celular" (lead fixo do teste anterior, 551130000001)
select veltzy.merge_leads((select id from veltzy.leads where phone = '5567990000001' and company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45'),
                          (select id from veltzy.leads where phone = '551130000001' and company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45'),
                          'teste');

-- =============================================================================
-- BLOCO 3: a juncao, gravando o telefone SEM o 9
-- =============================================================================
select veltzy.merge_leads(
  (select id from veltzy.leads where phone = '5567990000001' and company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45'),
  '00000000-0000-4000-8000-000000000092',
  'Teste VEL92 no staging (Leticia)',
  '556790000001'
);

-- =============================================================================
-- BLOCO 4: conferencia. Todas as linhas com ok = true.
-- =============================================================================
with k as (
  select * from veltzy.leads
  where company_id = '44f69ec0-cf37-44cc-be4c-130930f45f45' and name like 'Teste VEL92 Antigo%'
),
m as (
  select * from veltzy.lead_merges where dup_id = '00000000-0000-4000-8000-000000000092'
  order by created_at desc limit 1
)
select 'duplicado apagado' as checagem,
       not exists (select 1 from veltzy.leads where id = '00000000-0000-4000-8000-000000000092') as ok
union all select 'telefone final sem o 9', (select phone from k) = '556790000001'
union all select 'email herdado', (select email from k) = 'dup.vel92@exemplo.com'
union all select 'tag unida', exists (select 1 from k where 'vel92-dup' = any (k.tags))
union all select 'opt-out herdado', (select marketing_opt_out from k)
union all select 'observacao herdada', (select observations from k) like '%observacao do duplicado%'
union all select 'mensagem movida', exists (select 1 from veltzy.messages
  where lead_id = (select id from k) and content = 'Teste VEL92: mensagem do duplicado')
union all select 'tarefa movida', exists (select 1 from veltzy.tasks
  where lead_id = (select id from k) and title = 'Teste VEL92: tarefa do duplicado')
union all select 'consentimento movido', exists (select 1 from veltzy.lead_consents
  where lead_id = (select id from k) and termo_versao = 'teste-vel92')
union all select 'negocio do duplicado movido', exists (select 1 from veltzy.deals
  where lead_id = (select id from k) and name = 'Teste VEL92 negocio do duplicado')
union all select 'negocio do duplicado arquivado (se havia ativo)', coalesce((select status = 'archived' from veltzy.deals
  where lead_id = (select id from k) and name = 'Teste VEL92 negocio do duplicado'), true)
union all select 'um so negocio ativo por pipeline', not exists (
  select 1 from veltzy.deals where lead_id = (select id from k) and status in ('open', 'pending_assignment')
  group by pipeline_id having count(*) > 1)
union all select 'copia do duplicado guardada', (select dup_snapshot->>'phone' from m) = '556790000001'
union all select 'instrucao registrada', (select instrucao from m) = 'Teste VEL92 no staging (Leticia)'
union all select 'log lead_merged gravado', exists (select 1 from veltzy.activity_logs
  where resource_id = (select id from k) and action = 'lead_merged')
union all select 'sem lead_id orfao em sdr_followups', not exists (select 1 from veltzy.sdr_followups
  where lead_id = '00000000-0000-4000-8000-000000000092')
union all select 'sem lead_id orfao em lead_transfer_requests', not exists (select 1 from public.lead_transfer_requests
  where lead_id = '00000000-0000-4000-8000-000000000092');

-- =============================================================================
-- BLOCO 5: retencao (deve devolver 0: a copia vence so em 90 dias)
-- =============================================================================
select veltzy.lead_merges_expirar_copias() as copias_expiradas;
select jobname, schedule, command from cron.job where jobname = 'veltzy-lead-merges-retencao';
```

### `docs/features/juncao-leads-duplicados/sql/02-pares-producao.sql` (novo, Veltzy)

**Propósito:** listar os pares em produção e gerar a chamada de cada um. Só leitura. A instrução sai como `PREENCHER` e a Leticia completa antes de rodar. As colunas `dup_mensagens` e `dup_negocios` servem para conferir o resultado depois de cada par.

```sql
-- VEL-92 juncao: lista os pares e gera a chamada de cada um. Somente leitura.
-- Rodar em producao. A coluna "chamada" sai pronta, com a instrucao a preencher.
-- Cada chamada roda sozinha, uma por vez, com OK da Leticia par a par.
-- Fora da rodada ate confirmacao da empresa: o par "Bosque da paz" x "Luana Machado".

with celulares as (
  select id, company_id, name, phone, created_at,
         substr(phone, 1, 4) || right(phone, 8) as chave
  from veltzy.leads
  where phone ~ '^55[0-9]{2}(9[6-9][0-9]{7}|[6-9][0-9]{7})$'
)
select c.name as empresa,
       a.name as fica_nome, a.phone as fica_phone, a.created_at as fica_criado,
       b.name as dup_nome, b.phone as dup_phone, b.created_at as dup_criado,
       (select count(*) from veltzy.messages where lead_id = b.id) as dup_mensagens,
       (select count(*) from veltzy.deals where lead_id = b.id) as dup_negocios,
       format('select veltzy.merge_leads(%L, %L, %L);', a.id, b.id,
              'VEL-92 ' || c.name || ': autorizado por PREENCHER em PREENCHER') as chamada
from celulares a
join celulares b
  on b.company_id = a.company_id
 and b.chave = a.chave
 and b.id <> a.id
 and (b.created_at, b.id) > (a.created_at, a.id)
join public.companies c on c.id = a.company_id
order by c.name, a.created_at;
```

## Arquivos a modificar

### `src/components/admin/activity-logs-dashboard.tsx` (Veltzy)

**O que mudar:** acrescentar uma chave em `actionLabels`. Hoje o log novo apareceria cru, como `lead_merged`.

**Linhas aproximadas:** 6 a 13.

```ts
const actionLabels: Record<string, string> = {
  created: 'Criou',
  stage_changed: 'Mudou fase',
  assigned: 'Atribuiu',
  queue_distributed: 'Distribuiu da fila',
  status_changed: 'Mudou status',
  value_changed: 'Mudou valor',
  lead_merged: 'Juntou contatos',
}
```

### `docs/features/juncao-leads-duplicados/PRD.md` (Veltzy)

**O que mudar:** apontar para as correções da Spec, para o PRD não contradizer a função:
- Em "Regras da junção", item 5: trocar a frase de `lead_consents` por "`lead_consents` não tem índice único (ver Spec): todos são movidos".
- Em "Regras da junção", item 7: `public.activity_logs` vira `veltzy.activity_logs`.
- Na tabela de tabelas, linha `lead_consents`: apagar o texto da coluna de unicidade.

## Arquivos a NÃO tocar

- `veltzy/supabase/migrations/` e `docs/legado/migrations-veltzy/`: migration mora no Hub.
- `src/components/pipeline/deal-timeline.tsx`: o corte do bloco "Contato" é de propósito (comentário nas linhas 113 a 135). Mostrar `lead_merged` ali exigiria mudar a regra.
- `src/lib/phone.ts`, `supabase/functions/_shared/phone.ts`, `lead-inbound-handler.ts`: a correção do nono dígito já está em produção e não muda.
- Linhas antigas de `veltzy.activity_logs`: não reescrever (PRD, fora de escopo).
- `prospect_contacted`: card próprio.
- Migrations já existentes no Hub. O drift de `leads.whatsapp_provider` (coluna no banco sem migration) não se corrige aqui.

## Ordem de implementação

1. **Conferência do schema: feita em 11/12/2026** nos dois ambientes (resultado em "O que esperar"). Rodar de novo só se a migration atrasar dias. *Por quê vem primeiro:* a lista de tabelas da função vem daqui, e o `DELETE` apaga em cascata o que ela esquecer.
2. **Branch do Hub.** `git fetch origin && git switch -c feat/veltzy-merge-leads --no-track origin/develop`. Criar a migration com o conteúdo desta Spec.
3. **Validação local da migration.** libpg-query (`parse` e `parsePlPgSQL`), as regex do lint (`BEGIN`/`COMMIT` de topo, `ci:allow-destructive`, nome no padrão de 14 dígitos), e busca por travessão (em dash) no arquivo. Depois que a Leticia fizer o commit: `python3 .github/scripts/supabase_lint_migrations.py origin/develop HEAD`.
4. **Veltzy.** Criar os três SQL em `docs/features/juncao-leads-duplicados/sql/`, a linha do dashboard e as correções do PRD. Rodar `npx tsc -b`, `npm run build` e `npm run lint` (comparar com a baseline de 116 problemas da develop).
5. **Staging.** A Leticia faz o commit e abre o PR do Hub para a `develop`. O CI aplica a migration no staging. Conferir com `supabase migration list` (no Hub, linkado ao staging) que a versão nova aparece no remoto.
6. **Teste no staging (Leticia).** `sql/01-teste-staging.sql`, bloco a bloco. Os quatro `select` do bloco 2 têm que falhar com a mensagem indicada, e o bloco 4 tem que dar todas as linhas com `ok = true`. Depois, conferir no Veltzy do staging que o contato "Teste VEL92 Antigo" mostra a mensagem e a tarefa do duplicado, e que o painel de logs mostra "Juntou contatos".
7. **Produção: migration.** Promover o Hub para a `main`, com OK explícito da Leticia. O CI aplica em produção.
8. **Produção: pares, um de cada vez, cada um com OK explícito.** Rodar `sql/02-pares-producao.sql`, preencher a instrução e rodar a chamada. Ordem:
   1. o par da Leticia (Veltz Demonstração), e conferir na tela antes de seguir;
   2. Solution Gifts (9 pares, pedido do Caio no VEL-92);
   3. Veltz Group (9; no "Renã Maciel" os dois `created_at` são iguais, e o desempate por id já decide);
   4. MS Branding (5) **só com OK da empresa**. Em Cailane e Francy, o lead que fica é o sem 9;
   5. Grupo Supreme Saúde: **não rodar** o par "Bosque da paz" x "Luana Machado" sem confirmação da empresa.

   Para conferir cada par, guardar o `jsonb` que a função devolve: `contagens` diz quantas linhas mudaram em cada tabela.

## Como reverter um par

Não há função de desfazer, de propósito: o caso é raro e a cópia basta. Dentro de 90 dias, `lead_merges` tem `dup_snapshot` (o lead apagado, inteiro), `keep_snapshot` (o lead que fica, como estava antes), `contagens` (inclusive os ids dos negócios arquivados) e `removidos` (as `cadence_runs` apagadas). Para reverter: recriar o duplicado a partir de `dup_snapshot` e devolver os campos do lead que fica a partir de `keep_snapshot`. Mensagens e negócios movidos não têm marca de origem, então devolvê-los exige separar por data (o que é anterior a `created_at` do merge e veio do duplicado). Por isso o passo 8 vai par a par, com conferência na tela.

## LGPD (conferência no PVO)

- [ ] `veltzy.lead_merges` com RLS ligada e só a policy `lead_merges_select_super_admin`. Nenhum `INSERT`/`UPDATE`/`DELETE` para `authenticated` ou `anon`.
- [ ] `merge_leads` e `lead_merges_expirar_copias` sem `EXECUTE` para `anon` e `authenticated`.
- [ ] Opt-out: se qualquer um dos dois tinha `marketing_opt_out`, o lead final tem (bloco 4, "opt-out herdado"). Art. 18, §2º.
- [ ] Consentimentos: todos movidos, nenhum apagado (bloco 4, "consentimento movido"). Art. 8º, §2º.
- [ ] Instrução do controlador gravada em cada par (`instrucao`). MS Branding e Grupo Supreme Saúde só com OK registrado. Art. 39.
- [ ] Cron de retenção agendado (bloco 5) e cópia limpa em 90 dias. Art. 6º, III (necessidade) e art. 37 (o registro fica sem os dados pessoais).

## Critérios de pronto

- [x] `00-conferencia-schema.sql` rodado no staging e em produção (11/12/2026).
- [ ] Migration no Hub com nome `^[0-9]{14}_veltzy_merge_leads\.sql$`, maior que `20261211141911`. Ela passa no libpg-query (`parse` e `parsePlPgSQL`) e no `supabase_lint_migrations.py origin/develop HEAD`.
- [ ] Nenhum travessão (em dash) nos arquivos novos.
- [ ] `npx tsc -b` com exit 0, `npm run build` com exit 0 e `npm run lint` sem problema novo em relação à baseline.
- [ ] Migration aplicada no staging: a versão aparece no `supabase migration list`.
- [ ] Bloco 2 do teste: as quatro chamadas falham com a mensagem esperada, e `select count(*) from veltzy.lead_merges` não muda.
- [ ] Bloco 4 do teste: todas as linhas com `ok = true`.
- [ ] Bloco 5: `copias_expiradas = 0` e o job `veltzy-lead-merges-retencao` aparece em `cron.job`.
- [ ] Na tela do staging: o contato "Teste VEL92 Antigo" (agora `(67) 9000-0001`) mostra a mensagem e a tarefa do duplicado, e o painel de logs mostra "Juntou contatos".
- [ ] Produção: o par da Leticia juntado e conferido na tela antes de qualquer outro.
- [ ] Depois de cada par em produção: `02-pares-producao.sql` não lista mais o par, e as contagens do retorno batem com `dup_mensagens` e `dup_negocios` medidos antes.
