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
