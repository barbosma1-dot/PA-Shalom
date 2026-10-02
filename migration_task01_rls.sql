-- =====================================================================
-- PA SHALOM — TAREFA 01: Segurança / RLS e autorização
-- Migration: migration_task01_rls.sql  (idempotente, não apaga dados)
-- Rodar no SQL Editor do Supabase (como postgres).
--
-- PONTOS A CONFIRMAR NO BANCO REAL (marcados com [CONFIRMAR]):
--  1. [CONFIRMAR] Nomes de colunas reais: users(role, regional_id, mission_id,
--     sector_id, auth_id, email, is_mission_responsible), goals(mission_id,
--     responsible_id), actions(goal_id, mission_id, sector_id, responsible_id),
--     tasks(action_id, responsible_id), notifications(user_id),
--     access_codes(code, role, regional_id, mission_id, sector_id, max_uses,
--     current_uses). Schema do repositório diverge (SETUP × migration) — Tarefa 02.
--  2. [CONFIRMAR] Se PA e PO compartilham o mesmo projeto Supabase. Os nomes
--     aqui usam prefixo pa_ justamente para não colidir com is_admin() do PO.
--  3. [CONFIRMAR] Confirmação de e-mail no signUp: sem sessão após signUp, o
--     perfil é criado no 1º login e o código de acesso informado no cadastro
--     fica guardado no navegador (pa_pending_access_code) e é aplicado nesse login.
--  4. [CONFIRMAR] Edição de OUTROS usuários (role, escopo, sector_limits) passa a
--     ser só do admin. Coordenadores regional/missão perdem essa edição até a
--     Tarefa 03 (gestão de membros) — decisão conservadora.
--  5. Rodar DEPOIS do SUPABASE_SETUP.sql (que recria policies permissivas).
-- =====================================================================

begin;

-- 0. Colunas usadas pelo app/guardas (no-op se já existem)
alter table public.users add column if not exists sector_limits jsonb;
alter table public.users add column if not exists phone text;

-- 1. Funções auxiliares (SECURITY DEFINER só onde precisa; search_path fixo;
--    donas das tabelas => leem sem disparar RLS => sem recursão)
create or replace function public.pa_user_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id from public.users u
  where u.id = auth.uid() or u.auth_id = auth.uid()
  order by (u.id = auth.uid()) desc limit 1
$$;

create or replace function public.pa_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select u.role from public.users u
    where u.id = auth.uid() or u.auth_id = auth.uid()
    order by (u.id = auth.uid()) desc limit 1), 'user')
$$;

create or replace function public.pa_regional_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.regional_id from public.users u
  where u.id = auth.uid() or u.auth_id = auth.uid()
  order by (u.id = auth.uid()) desc limit 1
$$;

create or replace function public.pa_mission_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.mission_id from public.users u
  where u.id = auth.uid() or u.auth_id = auth.uid()
  order by (u.id = auth.uid()) desc limit 1
$$;

create or replace function public.pa_sector_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select u.sector_id from public.users u
  where u.id = auth.uid() or u.auth_id = auth.uid()
  order by (u.id = auth.uid()) desc limit 1
$$;

create or replace function public.pa_is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_role() = 'admin'
$$;

create or replace function public.pa_role_level(r text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case r when 'admin' then 4 when 'regional_coordinator' then 3
    when 'mission_coordinator' then 2 when 'sector_coordinator' then 1 else 0 end
$$;

create or replace function public.pa_mission_regional(m uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select regional_id from public.missions where id = m
$$;

-- Leitura de missão: admin; a própria missão; regional coordinator na sua regional
create or replace function public.pa_can_read_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or (m is not null and (
    m = public.pa_mission_id()
    or (public.pa_role() = 'regional_coordinator'
        and public.pa_regional_id() is not null
        and public.pa_mission_regional(m) = public.pa_regional_id())))
$$;

-- Gestão de missão: admin; regional coord. (sua regional); mission coord. (sua missão)
create or replace function public.pa_can_manage_mission(m uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or (m is not null and (
    (public.pa_role() = 'regional_coordinator'
       and public.pa_regional_id() is not null
       and public.pa_mission_regional(m) = public.pa_regional_id())
    or (public.pa_role() = 'mission_coordinator' and m = public.pa_mission_id())))
$$;

-- Gestão de ação por valores (usado em INSERT/UPDATE WITH CHECK)
create or replace function public.pa_can_write_action_scope(p_mission uuid, p_goal uuid, p_sector uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or (
    with m as (select coalesce(p_mission, (select g.mission_id from public.goals g where g.id = p_goal)) as id)
    select public.pa_can_manage_mission((select id from m))
        or (public.pa_role() = 'sector_coordinator'
            and public.pa_sector_id() is not null
            and p_sector = public.pa_sector_id()
            and (select id from m) = public.pa_mission_id())
  )
$$;

create or replace function public.pa_can_manage_action(aid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or exists (
    select 1 from public.actions a left join public.goals g on g.id = a.goal_id
    where a.id = aid and public.pa_can_write_action_scope(a.mission_id, a.goal_id, a.sector_id))
$$;

create or replace function public.pa_can_read_action(aid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_can_manage_action(aid) or exists (
    select 1 from public.actions a
    where a.id = aid and (
      a.responsible_id = public.pa_user_id()
      or exists (select 1 from public.tasks t
                 where t.action_id = a.id and t.responsible_id = public.pa_user_id())))
$$;

-- Quem pode criar/editar/apagar tarefas de uma ação: gestor da ação ou responsável pela ação
create or replace function public.pa_can_edit_task_scope(aid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_can_manage_action(aid) or exists (
    select 1 from public.actions a
    where a.id = aid and a.responsible_id = public.pa_user_id())
$$;

create or replace function public.pa_can_read_goal(gid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or exists (
    select 1 from public.goals g
    where g.id = gid and (
      g.responsible_id = public.pa_user_id()
      or public.pa_can_manage_mission(g.mission_id)
      or (public.pa_role() = 'sector_coordinator' and g.mission_id = public.pa_mission_id())
      or exists (select 1 from public.actions a
                 where a.goal_id = g.id and public.pa_can_read_action(a.id))))
$$;

-- Leitura de usuário (escopo): admin; regional (regional/missões da regional);
-- mission/sector coord. (usuários da sua missão). Registro próprio é tratado na policy.
create or replace function public.pa_can_read_user(uid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or exists (
    select 1 from public.users t
    where t.id = uid and (
      (public.pa_role() = 'regional_coordinator' and public.pa_regional_id() is not null
        and (t.regional_id = public.pa_regional_id()
             or public.pa_mission_regional(t.mission_id) = public.pa_regional_id()))
      or (public.pa_role() in ('mission_coordinator', 'sector_coordinator')
        and public.pa_mission_id() is not null and t.mission_id = public.pa_mission_id())))
$$;

-- Gestão de código de acesso: só papéis estritamente inferiores, dentro do escopo
create or replace function public.pa_can_manage_access_code(c_role text, c_regional uuid, c_mission uuid, c_sector uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or (
    public.pa_role_level(public.pa_role()) > public.pa_role_level(c_role)
    and (
      (public.pa_role() = 'regional_coordinator' and public.pa_regional_id() is not null
         and (c_regional = public.pa_regional_id()
              or public.pa_mission_regional(c_mission) = public.pa_regional_id()))
      or (public.pa_role() = 'mission_coordinator' and c_mission = public.pa_mission_id())
      or (public.pa_role() = 'sector_coordinator' and c_sector = public.pa_sector_id()
          and c_mission = public.pa_mission_id())))
$$;

-- 2. RPC segura de código de acesso (substitui select/update direto do frontend)
create or replace function public.pa_redeem_access_code(p_code text) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(auth.jwt() ->> 'email');
  c public.access_codes%rowtype;
  u public.users%rowtype;
begin
  if v_uid is null then
    return json_build_object('success', false, 'message', 'Sessão expirada. Faça login novamente.');
  end if;

  select * into c from public.access_codes
  where code = upper(trim(p_code)) for update;
  if not found then
    return json_build_object('success', false, 'message', 'Código de acesso inválido ou expirado.');
  end if;
  if c.current_uses >= c.max_uses then
    return json_build_object('success', false, 'message', 'Este código de acesso já atingiu o limite de usos.');
  end if;

  select * into u from public.users
  where id = v_uid or auth_id = v_uid or (auth_id is null and lower(email) = v_email)
  order by (id = v_uid) desc limit 1;

  if found then
    if u.role = 'admin' and c.role <> 'admin' then
      return json_build_object('success', false, 'message', 'O papel de administrador não pode ser alterado por código.');
    end if;
    update public.users
       set role = c.role, regional_id = c.regional_id, mission_id = c.mission_id,
           sector_id = c.sector_id, auth_id = coalesce(auth_id, v_uid)
     where id = u.id;
  else
    insert into public.users (id, auth_id, name, email, role, regional_id, mission_id, sector_id)
    values (v_uid, v_uid,
            coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(v_email, '@', 1), 'Novo Usuário'),
            v_email, c.role, c.regional_id, c.mission_id, c.sector_id);
  end if;

  update public.access_codes set current_uses = current_uses + 1 where id = c.id;
  return json_build_object('success', true, 'role', c.role, 'message', 'Código aplicado com sucesso.');
end;
$$;

-- 3. Guardas (triggers). Rodam como o invocador: só restringem 'authenticated'/'anon'.
--    service_role (API admin), postgres e funções SECURITY DEFINER passam livres.
create or replace function public.pa_guard_users() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.pa_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'user';
    new.regional_id := null;
    new.mission_id := null;
    new.sector_id := null;
    new.sector_limits := null;
    new.is_mission_responsible := false;
  else
    new.id := old.id;
    new.email := old.email;
    new.role := old.role;
    new.regional_id := old.regional_id;
    new.mission_id := old.mission_id;
    new.sector_id := old.sector_id;
    new.sector_limits := old.sector_limits;
    new.is_mission_responsible := old.is_mission_responsible;
    -- vínculo com auth: só pode ser preenchido, uma vez, com o próprio auth.uid()
    if old.auth_id is not null or new.auth_id is distinct from auth.uid() then
      new.auth_id := old.auth_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists pa_guard_users_trg on public.users;
create trigger pa_guard_users_trg before insert or update on public.users
  for each row execute function public.pa_guard_users();

create or replace function public.pa_guard_actions() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.pa_is_admin() then
    return new;
  end if;
  if not public.pa_can_manage_action(old.id) then
    new.goal_id := old.goal_id;
    new.mission_id := old.mission_id;
    new.sector_id := old.sector_id;
    new.year_id := old.year_id;
    new.responsible_id := old.responsible_id;
  end if;
  return new;
end;
$$;

drop trigger if exists pa_guard_actions_trg on public.actions;
create trigger pa_guard_actions_trg before update on public.actions
  for each row execute function public.pa_guard_actions();

create or replace function public.pa_guard_tasks() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.pa_is_admin() then
    return new;
  end if;
  if not public.pa_can_edit_task_scope(old.action_id) then
    new.action_id := old.action_id;
    new.responsible_id := old.responsible_id;
  end if;
  return new;
end;
$$;

drop trigger if exists pa_guard_tasks_trg on public.tasks;
create trigger pa_guard_tasks_trg before update on public.tasks
  for each row execute function public.pa_guard_tasks();

-- 4. Remove TODAS as policies atuais das tabelas do PA e recria por escopo
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in
             ('regionals','missions','sectors','users','years','goals','actions',
              'tasks','task_templates','notifications','access_codes')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.regionals      enable row level security;
alter table public.missions       enable row level security;
alter table public.sectors        enable row level security;
alter table public.users          enable row level security;
alter table public.years          enable row level security;
alter table public.goals          enable row level security;
alter table public.actions        enable row level security;
alter table public.tasks          enable row level security;
alter table public.task_templates enable row level security;
alter table public.notifications  enable row level security;
alter table public.access_codes   enable row level security;

-- regionals
create policy pa_regionals_select on public.regionals for select to authenticated
  using (public.pa_is_admin() or id = public.pa_regional_id()
         or id = public.pa_mission_regional(public.pa_mission_id()));
create policy pa_regionals_admin on public.regionals for all to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());

-- missions
create policy pa_missions_select on public.missions for select to authenticated
  using (public.pa_can_read_mission(id));
create policy pa_missions_admin on public.missions for all to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());
create policy pa_missions_regional_insert on public.missions for insert to authenticated
  with check (public.pa_role() = 'regional_coordinator' and regional_id = public.pa_regional_id());
create policy pa_missions_regional_update on public.missions for update to authenticated
  using (public.pa_can_manage_mission(id) and public.pa_role() = 'regional_coordinator')
  with check (public.pa_role() = 'regional_coordinator' and regional_id = public.pa_regional_id());

-- sectors e years (globais: leitura geral, escrita só admin)
create policy pa_sectors_select on public.sectors for select to authenticated using (true);
create policy pa_sectors_admin on public.sectors for all to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());
create policy pa_years_select on public.years for select to authenticated using (true);
create policy pa_years_admin on public.years for all to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());

-- users
create policy pa_users_select on public.users for select to authenticated
  using (id = auth.uid() or auth_id = auth.uid()
         or lower(email) = lower(auth.jwt() ->> 'email')
         or public.pa_can_read_user(id));
create policy pa_users_insert_self on public.users for insert to authenticated
  with check ((id = auth.uid() or auth_id = auth.uid())
              and lower(email) = lower(auth.jwt() ->> 'email'));
create policy pa_users_update_self on public.users for update to authenticated
  using (id = auth.uid() or auth_id = auth.uid()
         or (auth_id is null and lower(email) = lower(auth.jwt() ->> 'email')))
  with check (id = auth.uid() or auth_id = auth.uid());
create policy pa_users_admin on public.users for all to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());

-- goals
create policy pa_goals_select on public.goals for select to authenticated
  using (public.pa_can_read_goal(id));
create policy pa_goals_write on public.goals for all to authenticated
  using (public.pa_can_manage_mission(mission_id))
  with check (public.pa_can_manage_mission(mission_id));

-- actions
create policy pa_actions_select on public.actions for select to authenticated
  using (public.pa_can_read_action(id));
create policy pa_actions_insert on public.actions for insert to authenticated
  with check (public.pa_can_write_action_scope(mission_id, goal_id, sector_id));
create policy pa_actions_update on public.actions for update to authenticated
  using (public.pa_can_manage_action(id) or responsible_id = public.pa_user_id())
  with check (public.pa_can_write_action_scope(mission_id, goal_id, sector_id)
              or responsible_id = public.pa_user_id());
create policy pa_actions_delete on public.actions for delete to authenticated
  using (public.pa_can_manage_action(id));

-- tasks
create policy pa_tasks_select on public.tasks for select to authenticated
  using (public.pa_can_edit_task_scope(action_id) or responsible_id = public.pa_user_id());
create policy pa_tasks_insert on public.tasks for insert to authenticated
  with check (public.pa_can_edit_task_scope(action_id));
create policy pa_tasks_update on public.tasks for update to authenticated
  using (public.pa_can_edit_task_scope(action_id) or responsible_id = public.pa_user_id())
  with check (public.pa_can_edit_task_scope(action_id) or responsible_id = public.pa_user_id());
create policy pa_tasks_delete on public.tasks for delete to authenticated
  using (public.pa_can_edit_task_scope(action_id));

-- task_templates (sem sector_id garantido no schema; ver Tarefa 02): coordenadores escrevem
create policy pa_templates_select on public.task_templates for select to authenticated using (true);
create policy pa_templates_write on public.task_templates for all to authenticated
  using (public.pa_role_level(public.pa_role()) >= 1)
  with check (public.pa_role_level(public.pa_role()) >= 1);

-- notifications
create policy pa_notifications_select on public.notifications for select to authenticated
  using (user_id = public.pa_user_id());
create policy pa_notifications_update on public.notifications for update to authenticated
  using (user_id = public.pa_user_id()) with check (user_id = public.pa_user_id());
create policy pa_notifications_delete on public.notifications for delete to authenticated
  using (user_id = public.pa_user_id());
create policy pa_notifications_insert on public.notifications for insert to authenticated
  with check (user_id = public.pa_user_id() or public.pa_can_read_user(user_id));

-- access_codes: sem acesso para usuário comum; uso legítimo só via pa_redeem_access_code()
create policy pa_access_codes_select on public.access_codes for select to authenticated
  using (public.pa_can_manage_access_code(role, regional_id, mission_id, sector_id));
create policy pa_access_codes_insert on public.access_codes for insert to authenticated
  with check (public.pa_can_manage_access_code(role, regional_id, mission_id, sector_id));
create policy pa_access_codes_delete on public.access_codes for delete to authenticated
  using (public.pa_can_manage_access_code(role, regional_id, mission_id, sector_id));
create policy pa_access_codes_admin_update on public.access_codes for update to authenticated
  using (public.pa_is_admin()) with check (public.pa_is_admin());

-- 5. Permissões de execução das funções pa_*
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'pa\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

-- 6. Seed do administrador principal (fonte segura = banco). Idempotente.
--    O frontend não concede mais admin por e-mail; sem este seed o admin perderia acesso.
--    [CONFIRMAR] o e-mail abaixo existe em auth.users (conta já cadastrada).
update public.users set role = 'admin'
 where lower(email) = 'barbosma1@gmail.com' and role is distinct from 'admin';

-- Se o admin só existe em auth.users (sem linha em public.users), cria o perfil.
-- Roda como postgres: o trigger pa_guard_users não restringe este insert.
insert into public.users (id, auth_id, name, email, role, is_mission_responsible)
select au.id, au.id, 'Administrador Principal', lower(au.email), 'admin', true
  from auth.users au
 where lower(au.email) = 'barbosma1@gmail.com'
   and not exists (select 1 from public.users u
                    where u.id = au.id or u.auth_id = au.id or lower(u.email) = lower(au.email));

commit;
