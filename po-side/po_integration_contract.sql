-- =====================================================================
-- PO SHALOM — Contrato de integração PA -> PO (SOMENTE LEITURA)
-- Arquivo: po-side/po_integration_contract.sql
-- Rodar no SQL Editor do Supabase do PO. Idempotente; não apaga dados.
--
-- O PA chama po_integration_budget(p_key, p_year) pelo servidor dele
-- (Cloudflare), com uma chave própria. O banco guarda só o HASH SHA-256.
-- Devolve só totais por missão (receita/despesa planejada e realizada, nº de
-- eventos). Nenhum nome de pessoa, descrição de item ou transação.
--
-- Tabelas usadas (schema.sql do PO): regionals(id,name), missions(id,name,regional_id),
-- sectors(id,mission_id), events(sector_id,year,items jsonb). Cada item de
-- events.items tem type ('revenue'|'expense'), plannedAmount e actualAmount.
--
-- A CONFIRMAR NO BANCO REAL DO PO: o bloco "0." abaixo para tudo com uma
-- mensagem clara se alguma tabela/coluna esperada não existir.
--
-- Criar a chave (no seu computador; nunca coloque a chave em arquivo ou GitHub):
--   openssl rand -hex 32                      -> a chave (vai para o Cloudflare do PA)
--   printf %s "<chave>" | sha256sum           -> o hash
--   insert into public.po_integration_keys (name, key_hash) values ('PA Shalom', '<hash>');
-- Desativar: update public.po_integration_keys set active = false where name = '...';
-- Cloudflare do PA: PO_SUPABASE_URL, PO_SUPABASE_ANON_KEY (anon do PO), PO_INTEGRATION_KEY.
-- =====================================================================

-- 0. Conferência do schema
do $$
declare
  falta text;
begin
  select string_agg(x.t || '.' || x.c, ', ') into falta
  from (values
    ('regionals','id'),('regionals','name'),
    ('missions','id'),('missions','name'),('missions','regional_id'),
    ('sectors','id'),('sectors','mission_id'),
    ('events','sector_id'),('events','year'),('events','items')
  ) as x(t, c)
  where not exists (
    select 1 from information_schema.columns ic
    where ic.table_schema = 'public' and ic.table_name = x.t and ic.column_name = x.c);
  if falta is not null then
    raise exception 'Schema do PO diferente do esperado. Faltam: %', falta;
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- 1. Tabela de chaves (fechada: RLS ligada, sem policy, sem acesso para anon/authenticated)
create table if not exists public.po_integration_keys (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  key_hash   text not null unique,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.po_integration_keys enable row level security;
revoke all on table public.po_integration_keys from public, anon, authenticated;

-- 2. Validação da chave (interna)
create or replace function public.po_integration_check(p_key text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from public.po_integration_keys k
    where k.active and k.key_hash = encode(digest(p_key, 'sha256'), 'hex')
  );
$$;

-- 3. Orçamento por missão no ano
create or replace function public.po_integration_budget(p_key text, p_year integer default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  v_year integer := coalesce(p_year, extract(year from now())::integer);
begin
  if not public.po_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.mission_name), '[]'::jsonb)
    from (
      select
        m.name as mission_name,
        rg.name as regional_name,
        coalesce(sum(i.planned) filter (where i.kind = 'revenue'), 0) as revenue_planned,
        coalesce(sum(i.actual)  filter (where i.kind = 'revenue'), 0) as revenue_actual,
        coalesce(sum(i.planned) filter (where i.kind = 'expense'), 0) as expense_planned,
        coalesce(sum(i.actual)  filter (where i.kind = 'expense'), 0) as expense_actual,
        count(distinct e.id) as events
      from public.missions m
      left join public.regionals rg on rg.id = m.regional_id
      left join public.sectors s on s.mission_id = m.id
      left join public.events e on e.sector_id = s.id and e.year = v_year
      left join lateral (
        select
          it->>'type' as kind,
          case when it->>'plannedAmount' ~ '^-?[0-9]+(\.[0-9]+)?$' then (it->>'plannedAmount')::numeric else 0 end as planned,
          case when it->>'actualAmount'  ~ '^-?[0-9]+(\.[0-9]+)?$' then (it->>'actualAmount')::numeric  else 0 end as actual
        from jsonb_array_elements(
          case when jsonb_typeof(e.items) = 'array' then e.items else '[]'::jsonb end
        ) it
      ) i on true
      group by m.id, m.name, rg.name
    ) r
  );
end;
$$;

-- 4. Permissões
revoke all on function public.po_integration_check(text) from public, anon, authenticated;
grant execute on function public.po_integration_check(text) to service_role;

revoke all on function public.po_integration_budget(text, integer) from public;
grant execute on function public.po_integration_budget(text, integer) to anon, authenticated, service_role;
