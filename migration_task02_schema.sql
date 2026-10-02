-- =====================================================================
-- PA SHALOM — TAREFA 02: Schema (resolver divergências)
-- Migration: migration_task02_schema.sql  (idempotente, não apaga dados)
-- Rodar no SQL Editor do Supabase DEPOIS de migration_task01_rls.sql.
--
-- Fonte da verdade: o schema REAL do banco (o app funciona contra ele),
-- não o SUPABASE_SETUP.sql / migration_supabase.sql antigos do repositório.
--
-- O que esta migration resolve:
--  1. created_at ausente em goals/actions/tasks/etc. (o app ordena por ele)
--  2. notifications: colunas title/type/related_action_id (declaradas no app/repo)
--  3. FKs sem ON DELETE: excluir usuário/missão falhava; códigos de acesso
--     passam a ser removidos junto com o escopo (nunca viram código "sem escopo")
--  4. tasks.mission_id vazio: preenchido e mantido por trigger a partir da ação
--  5. tasks.checklist gravado como texto JSON: normalizado para jsonb array
--  6. access_codes: max_uses/current_uses NOT NULL + CHECK (evita uso ilimitado)
--  7. users: e-mail único case-insensitive (a RLS compara lower(email))
--  8. índices nas colunas usadas pela RLS e pelo app
--
-- PONTOS A CONFIRMAR NO BANCO REAL:
--  [CONFIRMAR] actions.year_id e actions.sector_id ficam SEM cascade (excluir
--              ano/setor com ações é bloqueado, em vez de apagar dados).
--  [CONFIRMAR] task_templates NÃO ganha sector_id/base_cost/checklist agora
--              (o app não usa); fica para a Tarefa 05.
-- =====================================================================

-- 1. created_at onde faltava (no-op se já existe)
alter table public.regionals      add column if not exists created_at timestamptz default now();
alter table public.missions       add column if not exists created_at timestamptz default now();
alter table public.sectors        add column if not exists created_at timestamptz default now();
alter table public.years          add column if not exists created_at timestamptz default now();
alter table public.goals          add column if not exists created_at timestamptz default now();
alter table public.actions        add column if not exists created_at timestamptz default now();
alter table public.tasks          add column if not exists created_at timestamptz default now();
alter table public.task_templates add column if not exists created_at timestamptz default now();

-- 2. notifications: colunas previstas no app e no repositório
alter table public.notifications add column if not exists title text;
alter table public.notifications add column if not exists type text default 'info';
alter table public.notifications add column if not exists related_action_id uuid
  references public.actions(id) on delete cascade;

-- 3. FKs com ON DELETE coerente (só troca se o comportamento atual for diferente)
--    action: 'n' = SET NULL, 'c' = CASCADE
create or replace function public.pa_fix_fk(p_table text, p_col text, p_ref text, p_action char)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_name text;
  v_cur  char;
begin
  select c.conname, c.confdeltype into v_name, v_cur
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.conrelid = ('public.' || p_table)::regclass
    and array_length(c.conkey, 1) = 1 and a.attname = p_col;

  if v_name is not null and v_cur = p_action then
    return;
  end if;
  if v_name is not null then
    execute format('alter table public.%I drop constraint %I', p_table, v_name);
  end if;
  execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I(id) on delete %s',
    p_table, p_table || '_' || p_col || '_fkey', p_col, p_ref,
    case p_action when 'n' then 'set null' else 'cascade' end);
end $$;

select public.pa_fix_fk('goals',   'responsible_id', 'users',     'n');
select public.pa_fix_fk('actions', 'responsible_id', 'users',     'n');
select public.pa_fix_fk('tasks',   'responsible_id', 'users',     'n');
select public.pa_fix_fk('tasks',   'mission_id',     'missions',  'n');
select public.pa_fix_fk('users',   'mission_id',     'missions',  'n');
select public.pa_fix_fk('users',   'regional_id',    'regionals', 'n');
select public.pa_fix_fk('users',   'sector_id',      'sectors',   'n');
select public.pa_fix_fk('access_codes', 'mission_id',  'missions',  'c');
select public.pa_fix_fk('access_codes', 'regional_id', 'regionals', 'c');
select public.pa_fix_fk('access_codes', 'sector_id',   'sectors',   'c');

drop function public.pa_fix_fk(text, text, text, char);

-- 4 e 5. Trigger de tarefas: mission_id vem da ação; checklist sempre jsonb array
create or replace function public.pa_task_normalize() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_parsed jsonb;
begin
  if new.action_id is not null then
    select a.mission_id into new.mission_id from public.actions a where a.id = new.action_id;
  end if;

  if new.checklist is null then
    new.checklist := '[]'::jsonb;
  elsif jsonb_typeof(new.checklist) = 'string' then
    begin
      v_parsed := (new.checklist #>> '{}')::jsonb;
    exception when others then
      v_parsed := '[]'::jsonb;
    end;
    new.checklist := case when jsonb_typeof(v_parsed) = 'array' then v_parsed else '[]'::jsonb end;
  elsif jsonb_typeof(new.checklist) <> 'array' then
    new.checklist := '[]'::jsonb;
  end if;
  return new;
end;
$$;

drop trigger if exists pa_task_normalize_trg on public.tasks;
create trigger pa_task_normalize_trg before insert or update on public.tasks
  for each row execute function public.pa_task_normalize();

-- Backfill: dispara o trigger em todas as tarefas (mission_id + checklist)
update public.tasks set checklist = checklist
 where mission_id is distinct from (select a.mission_id from public.actions a where a.id = tasks.action_id)
    or jsonb_typeof(checklist) is distinct from 'array';

-- 6. access_codes: limites sempre definidos
update public.access_codes set max_uses = 1 where max_uses is null;
update public.access_codes set current_uses = 0 where current_uses is null;
alter table public.access_codes alter column max_uses set not null;
alter table public.access_codes alter column current_uses set not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'access_codes_uses_check'
                 and conrelid = 'public.access_codes'::regclass) then
    alter table public.access_codes
      add constraint access_codes_uses_check check (max_uses >= 1 and current_uses >= 0);
  end if;
end $$;

-- 7. e-mail único sem diferenciar maiúsculas (só cria se não houver duplicata)
do $$
begin
  if not exists (select 1 from public.users group by lower(email) having count(*) > 1) then
    create unique index if not exists users_email_lower_key on public.users (lower(email));
  else
    raise notice 'users_email_lower_key NÃO criado: existem e-mails duplicados (case-insensitive).';
  end if;
end $$;

-- 8. Índices nas colunas usadas pela RLS (pa_*) e pelo app
create index if not exists idx_users_mission        on public.users (mission_id);
create index if not exists idx_users_regional       on public.users (regional_id);
create index if not exists idx_users_sector         on public.users (sector_id);
create index if not exists idx_actions_mission      on public.actions (mission_id);
create index if not exists idx_actions_responsible  on public.actions (responsible_id);
create index if not exists idx_actions_year         on public.actions (year_id);
create index if not exists idx_tasks_responsible    on public.tasks (responsible_id);
create index if not exists idx_tasks_mission        on public.tasks (mission_id);
create index if not exists idx_goals_responsible    on public.goals (responsible_id);
create index if not exists idx_notifications_action on public.notifications (related_action_id);
