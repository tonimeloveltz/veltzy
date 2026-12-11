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
