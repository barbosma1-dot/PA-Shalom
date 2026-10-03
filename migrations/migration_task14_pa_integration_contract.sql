-- =====================================================================
-- PA SHALOM — TAREFA 14: Contrato de integração Wop Sh -> PA (SOMENTE LEITURA)
-- Arquivo: migrations/migration_task14_pa_integration_contract.sql (igual a pa-side/pa_integration_contract.sql)
-- Rodar no Supabase do PA (SQL Editor). Idempotente; não apaga dados.
--
-- O Wop chama pa_integration_indicators(p_key) pelo servidor dele (Cloudflare),
-- com uma chave própria. O banco guarda só o HASH SHA-256 da chave.
-- Devolve apenas agregados por missão (nenhum nome de pessoa, nenhum texto de ação).
--
-- ATENÇÃO: as funções começam com "pa_". Se a migration_task01_rls.sql for
-- rodada de novo, o bloco "5. Permissões" dela revoga o EXECUTE de anon em
-- todas as pa_*. Se isso acontecer, rode este arquivo outra vez.
--
-- Criar uma chave (no seu computador; nunca coloque a chave em arquivo ou GitHub):
--   openssl rand -hex 32                      -> a chave (vai para o Cloudflare do Wop)
--   printf %s "<chave>" | sha256sum           -> o hash
--   insert into public.pa_integration_keys (name, key_hash) values ('WOP Sh', '<hash>');
-- Desativar: update public.pa_integration_keys set active = false where name = '...';
-- =====================================================================

-- 1. Tabela de chaves (fechada: RLS ligada, sem policy, sem acesso para anon/authenticated)
create table if not exists public.pa_integration_keys (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  key_hash   text not null unique,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.pa_integration_keys enable row level security;
revoke all on table public.pa_integration_keys from public, anon, authenticated;

-- 2. Validação da chave (interna: ninguém de fora executa)
create or replace function public.pa_integration_check(p_key text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from public.pa_integration_keys k
    where k.active and k.key_hash = encode(digest(p_key, 'sha256'), 'hex')
  );
$$;

-- 3. Indicadores agregados por missão
--    status de tarefa do PA: a realizar, fazendo, impedido, realizado, cancelado
create or replace function public.pa_integration_indicators(p_key text, p_year integer default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  v_year integer;
begin
  if not public.pa_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- padrão: ano corrente (se cadastrado); senão o último ano com ações; senão o último ano
  v_year := coalesce(
    p_year,
    (select y.year from public.years y where y.year = extract(year from now())::integer),
    (select max(y.year) from public.years y where exists (select 1 from public.actions a where a.year_id = y.id)),
    (select max(y.year) from public.years y)
  );

  return jsonb_build_object(
    'year', v_year,
    'missions', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.mission_name), '[]'::jsonb)
      from (
        select
          m.name as mission_name,
          (select count(*) from public.goals g
             join public.years y on y.id = g.year_id
            where g.mission_id = m.id and y.year = v_year) as goals,
          (select count(*) from public.actions a
             join public.years y on y.id = a.year_id
            where a.mission_id = m.id and y.year = v_year) as actions_total,
          coalesce((select jsonb_object_agg(s, c) from (
              select coalesce(a.status, 'sem status') s, count(*) c
              from public.actions a join public.years y on y.id = a.year_id
              where a.mission_id = m.id and y.year = v_year group by 1) t), '{}'::jsonb) as actions_by_status,
          (select count(*) from public.tasks t
             join public.actions a on a.id = t.action_id
             join public.years y on y.id = a.year_id
            where a.mission_id = m.id and y.year = v_year) as tasks_total,
          (select count(*) from public.tasks t
             join public.actions a on a.id = t.action_id
             join public.years y on y.id = a.year_id
            where a.mission_id = m.id and y.year = v_year and t.status = 'realizado') as tasks_done,
          (select count(*) from public.tasks t
             join public.actions a on a.id = t.action_id
             join public.years y on y.id = a.year_id
            where a.mission_id = m.id and y.year = v_year and t.status = 'impedido') as tasks_blocked,
          (select count(*) from public.tasks t
             join public.actions a on a.id = t.action_id
             join public.years y on y.id = a.year_id
            where a.mission_id = m.id and y.year = v_year
              and t.status not in ('realizado', 'cancelado')
              and coalesce(t.due_date, t.end_date) < now()) as tasks_overdue
        from public.missions m
      ) r
    )
  );
end;
$$;

-- 4. Permissões
revoke all on function public.pa_integration_check(text) from public, anon, authenticated;
grant execute on function public.pa_integration_check(text) to service_role;

revoke all on function public.pa_integration_indicators(text, integer) from public;
grant execute on function public.pa_integration_indicators(text, integer) to anon, authenticated, service_role;
