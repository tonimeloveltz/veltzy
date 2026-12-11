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
