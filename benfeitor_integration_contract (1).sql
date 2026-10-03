-- =====================================================================
-- BENFEITOR DA PAZ — Contrato de integração PA -> Benfeitor (SOMENTE LEITURA)
-- Arquivo: benfeitor-side/benfeitor_integration_contract.sql
-- Rodar no SQL Editor do Supabase do Benfeitor da Paz. Idempotente; não apaga dados.
--
-- O PA chama benfeitor_integration_providencia(p_key, p_year, p_until_month)
-- pelo servidor dele (Cloudflare), com uma chave própria. O banco guarda só o
-- HASH SHA-256. Devolve só totais por missão. Nenhum nome de membro ou benfeitor.
--
-- Tabelas usadas (nomes do código do app, em src/types.ts e src/db/supabase_db.ts):
--   regionais(id,nome)  missoes(id,nome,regional_id,ativo)
--   metas_providencia(missao_id,ano,mes,secao,valor_previsto)   secao: CAL_10|CAL_5|OBRA_10|BENFEITOR
--   lancamentos_cb(missao_id,data_recebimento,valor_10,valor_5)
--   benfeitores(id,missao_id,status,data_entrada,data_saida)
--   benfeitorias(benfeitor_id,valor,data,confirmado_10)
--
-- COMO OS NÚMEROS SÃO CALCULADOS (até o mês p_until_month, dentro do ano):
--   cal_obra_meta        = soma de valor_previsto das seções CAL_10, CAL_5 e OBRA_10
--   cal_obra_realizado   = soma de valor_10 + valor_5 de TODOS os lançamentos CB do período
--                          (pode divergir do Resumo da Providência, que só conta membros elegíveis)
--   benfeitor_meta       = soma de valor_previsto da seção BENFEITOR
--   benfeitor_realizado  = soma de benfeitorias.valor com confirmado_10 = true
--   benfeitores_ativos   = benfeitores com status 'ativo' e vínculo válido no último dia do mês
--   lancamentos          = quantidade de lançamentos CB do período
--
-- A CONFIRMAR NO BANCO REAL: o supabase-schema.sql do repositório está
-- desatualizado. O bloco "0." para tudo com uma mensagem clara se alguma
-- tabela/coluna acima não existir.
--
-- Criar a chave (no seu computador; nunca coloque a chave em arquivo ou GitHub):
--   openssl rand -hex 32                      -> a chave (vai para o Cloudflare do PA)
--   printf %s "<chave>" | sha256sum           -> o hash
--   insert into public.benfeitor_integration_keys (name, key_hash) values ('PA Shalom', '<hash>');
-- Desativar: update public.benfeitor_integration_keys set active = false where name = '...';
-- Cloudflare do PA: BENFEITOR_SUPABASE_URL, BENFEITOR_SUPABASE_ANON_KEY (anon do Benfeitor),
-- BENFEITOR_INTEGRATION_KEY.
-- =====================================================================

-- 0. Conferência do schema
do $$
declare
  falta text;
begin
  select string_agg(x.t || '.' || x.c, ', ') into falta
  from (values
    ('regionais','id'),('regionais','nome'),
    ('missoes','id'),('missoes','nome'),('missoes','regional_id'),('missoes','ativo'),
    ('metas_providencia','missao_id'),('metas_providencia','ano'),('metas_providencia','mes'),
    ('metas_providencia','secao'),('metas_providencia','valor_previsto'),
    ('lancamentos_cb','missao_id'),('lancamentos_cb','data_recebimento'),
    ('lancamentos_cb','valor_10'),('lancamentos_cb','valor_5'),
    ('benfeitores','id'),('benfeitores','missao_id'),('benfeitores','status'),
    ('benfeitores','data_entrada'),('benfeitores','data_saida'),
    ('benfeitorias','benfeitor_id'),('benfeitorias','valor'),('benfeitorias','data'),
    ('benfeitorias','confirmado_10')
  ) as x(t, c)
  where not exists (
    select 1 from information_schema.columns ic
    where ic.table_schema = 'public' and ic.table_name = x.t and ic.column_name = x.c);
  if falta is not null then
    raise exception 'Schema do Benfeitor diferente do esperado. Faltam: %', falta;
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- 1. Tabela de chaves (fechada: RLS ligada, sem policy, sem acesso para anon/authenticated)
create table if not exists public.benfeitor_integration_keys (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  key_hash   text not null unique,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.benfeitor_integration_keys enable row level security;
revoke all on table public.benfeitor_integration_keys from public, anon, authenticated;

-- 2. Auxiliar: texto/data -> date, sem quebrar com valor estranho
create or replace function public.benfeitor_integration_to_date(p_val text)
returns date
language sql immutable
set search_path = public
as $$
  select case when p_val ~ '^\d{4}-\d{2}-\d{2}' then substr(p_val, 1, 10)::date else null end;
$$;

-- 3. Validação da chave (interna)
create or replace function public.benfeitor_integration_check(p_key text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from public.benfeitor_integration_keys k
    where k.active and k.key_hash = encode(digest(p_key, 'sha256'), 'hex')
  );
$$;

-- 4. Providência por missão
create or replace function public.benfeitor_integration_providencia(
  p_key text, p_year integer default null, p_until_month integer default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  v_year  integer := coalesce(p_year, extract(year from now())::integer);
  v_month integer := least(greatest(coalesce(p_until_month, 12), 1), 12);
  v_end   date;
begin
  if not public.benfeitor_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  v_end := (make_date(v_year, v_month, 1) + interval '1 month - 1 day')::date;

  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.mission_name), '[]'::jsonb)
    from (
      select
        m.nome as mission_name,
        rg.nome as regional_name,
        coalesce((select sum(mp.valor_previsto) from public.metas_providencia mp
                   where mp.missao_id = m.id and mp.ano = v_year and mp.mes <= v_month
                     and mp.secao in ('CAL_10', 'CAL_5', 'OBRA_10')), 0) as cal_obra_meta,
        coalesce((select sum(coalesce(l.valor_10, 0) + coalesce(l.valor_5, 0))
                    from public.lancamentos_cb l
                   where l.missao_id = m.id
                     and public.benfeitor_integration_to_date(l.data_recebimento::text)
                         between make_date(v_year, 1, 1) and v_end), 0) as cal_obra_realizado,
        coalesce((select sum(mp.valor_previsto) from public.metas_providencia mp
                   where mp.missao_id = m.id and mp.ano = v_year and mp.mes <= v_month
                     and mp.secao = 'BENFEITOR'), 0) as benfeitor_meta,
        coalesce((select sum(bf.valor) from public.benfeitorias bf
                    join public.benfeitores b on b.id = bf.benfeitor_id
                   where b.missao_id = m.id and bf.confirmado_10 is true
                     and public.benfeitor_integration_to_date(bf.data::text)
                         between make_date(v_year, 1, 1) and v_end), 0) as benfeitor_realizado,
        (select count(*) from public.benfeitores b
          where b.missao_id = m.id and b.status = 'ativo'
            and (public.benfeitor_integration_to_date(b.data_entrada::text) is null
                 or public.benfeitor_integration_to_date(b.data_entrada::text) <= v_end)
            and (public.benfeitor_integration_to_date(b.data_saida::text) is null
                 or public.benfeitor_integration_to_date(b.data_saida::text) > v_end)) as benfeitores_ativos,
        (select count(*) from public.lancamentos_cb l
          where l.missao_id = m.id
            and public.benfeitor_integration_to_date(l.data_recebimento::text)
                between make_date(v_year, 1, 1) and v_end) as lancamentos
      from public.missoes m
      left join public.regionais rg on rg.id = m.regional_id
      where coalesce(m.ativo, true)
    ) r
  );
end;
$$;

-- 5. Permissões
revoke all on function public.benfeitor_integration_check(text) from public, anon, authenticated;
grant execute on function public.benfeitor_integration_check(text) to service_role;

revoke all on function public.benfeitor_integration_providencia(text, integer, integer) from public;
grant execute on function public.benfeitor_integration_providencia(text, integer, integer) to anon, authenticated, service_role;
