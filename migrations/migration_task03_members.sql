create or replace function public.pa_can_manage_user(uid uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin() or exists (
    select 1 from public.users t
    where t.id = uid
      and public.pa_role_level(public.pa_role()) > public.pa_role_level(t.role)
      and (
        (public.pa_role() = 'regional_coordinator' and public.pa_regional_id() is not null
          and (t.regional_id = public.pa_regional_id()
               or public.pa_mission_regional(t.mission_id) = public.pa_regional_id()))
        or (public.pa_role() = 'mission_coordinator' and public.pa_mission_id() is not null
          and t.mission_id = public.pa_mission_id())
        or (public.pa_role() = 'sector_coordinator' and public.pa_sector_id() is not null
          and t.sector_id = public.pa_sector_id()
          and t.mission_id = public.pa_mission_id())))
$$;

create or replace function public.pa_can_assign_scope(p_role text, p_regional uuid, p_mission uuid, p_sector uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when public.pa_is_admin() then true
    when coalesce(p_role, 'user') not in ('regional_coordinator','mission_coordinator','sector_coordinator','user') then false
    when public.pa_role_level(coalesce(p_role, 'user')) >= public.pa_role_level(public.pa_role()) then false
    when public.pa_role() = 'regional_coordinator' then
      public.pa_regional_id() is not null
      and (p_regional is null or p_regional = public.pa_regional_id())
      and (p_mission is null or public.pa_mission_regional(p_mission) = public.pa_regional_id())
      and (p_regional is not null or p_mission is not null)
    when public.pa_role() = 'mission_coordinator' then
      public.pa_mission_id() is not null
      and p_mission = public.pa_mission_id()
      and (p_regional is null or p_regional = public.pa_mission_regional(p_mission))
    when public.pa_role() = 'sector_coordinator' then
      public.pa_sector_id() is not null
      and p_mission = public.pa_mission_id()
      and p_sector = public.pa_sector_id()
    else false
  end
$$;

revoke execute on function public.pa_can_manage_user(uuid) from public, anon;
revoke execute on function public.pa_can_assign_scope(text, uuid, uuid, uuid) from public, anon;
grant execute on function public.pa_can_manage_user(uuid) to authenticated, service_role;
grant execute on function public.pa_can_assign_scope(text, uuid, uuid, uuid) to authenticated, service_role;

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
    if old.id is distinct from public.pa_user_id() and public.pa_can_manage_user(old.id) then
      if not public.pa_can_assign_scope(new.role, new.regional_id, new.mission_id, new.sector_id) then
        raise exception 'Papel ou escopo fora da sua autoridade' using errcode = '42501';
      end if;
      new.id := old.id;
      new.email := old.email;
      new.auth_id := old.auth_id;
    else
      new.id := old.id;
      new.email := old.email;
      new.role := old.role;
      new.regional_id := old.regional_id;
      new.mission_id := old.mission_id;
      new.sector_id := old.sector_id;
      new.sector_limits := old.sector_limits;
      new.is_mission_responsible := old.is_mission_responsible;
      if old.auth_id is not null or new.auth_id is distinct from auth.uid() then
        new.auth_id := old.auth_id;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists pa_users_update_managed on public.users;
create policy pa_users_update_managed on public.users for update to authenticated
  using (public.pa_can_manage_user(id))
  with check (public.pa_can_manage_user(id));

create or replace function public.pa_responsible_ok(p_resp uuid, p_mission uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_resp is null or p_mission is null or exists (
    select 1 from public.users u
    where u.id = p_resp
      and (u.role = 'admin'
           or u.mission_id = p_mission
           or (u.regional_id is not null and u.regional_id = public.pa_mission_regional(p_mission))))
$$;

create or replace function public.pa_validate_responsible() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare m uuid;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.responsible_id is not distinct from old.responsible_id then
    return new;
  end if;
  if tg_table_name = 'tasks' then
    m := coalesce(new.mission_id, (select a.mission_id from public.actions a where a.id = new.action_id));
  else
    m := new.mission_id;
  end if;
  if not public.pa_responsible_ok(new.responsible_id, m) then
    raise exception 'Responsável não pertence à missão desta meta/ação/tarefa' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists pa_validate_responsible_trg on public.goals;
create trigger pa_validate_responsible_trg before insert or update on public.goals
  for each row execute function public.pa_validate_responsible();
drop trigger if exists pa_validate_responsible_trg on public.actions;
create trigger pa_validate_responsible_trg before insert or update on public.actions
  for each row execute function public.pa_validate_responsible();
drop trigger if exists pa_validate_responsible_trg on public.tasks;
create trigger pa_validate_responsible_trg before insert or update on public.tasks
  for each row execute function public.pa_validate_responsible();
