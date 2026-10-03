create or replace function public.pa_sync_responsible_name()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if new.responsible_id is null then
    new.responsible_name := null;
  else
    select u.name into new.responsible_name from public.users u where u.id = new.responsible_id;
  end if;
  return new;
end $$;

drop trigger if exists pa_sync_responsible_name_trg on public.actions;
create trigger pa_sync_responsible_name_trg before insert or update on public.actions
  for each row execute function public.pa_sync_responsible_name();
drop trigger if exists pa_sync_responsible_name_trg on public.tasks;
create trigger pa_sync_responsible_name_trg before insert or update on public.tasks
  for each row execute function public.pa_sync_responsible_name();

create or replace function public.pa_propagate_user_name()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if new.name is distinct from old.name then
    update public.actions set responsible_name = new.name where responsible_id = new.id;
    update public.tasks   set responsible_name = new.name where responsible_id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists pa_propagate_user_name_trg on public.users;
create trigger pa_propagate_user_name_trg after update of name on public.users
  for each row execute function public.pa_propagate_user_name();

update public.actions a set responsible_name = u.name from public.users u
  where u.id = a.responsible_id and a.responsible_name is distinct from u.name;
update public.tasks t set responsible_name = u.name from public.users u
  where u.id = t.responsible_id and t.responsible_name is distinct from u.name;

create or replace function public.pa_task_validate_dates()
returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.start_date is distinct from old.start_date
     or new.end_date   is distinct from old.end_date then
    if new.start_date is not null and new.end_date is not null and new.end_date < new.start_date then
      raise exception 'A data final da tarefa não pode ser anterior à data inicial' using errcode = '23514';
    end if;
  end if;
  if new.due_date is null and new.end_date is not null then
    new.due_date := new.end_date;
  end if;
  return new;
end $$;

drop trigger if exists pa_task_validate_dates_trg on public.tasks;
create trigger pa_task_validate_dates_trg before insert or update on public.tasks
  for each row execute function public.pa_task_validate_dates();

create or replace function public.pa_action_sector_limit()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_limit numeric; v_sum numeric;
begin
  if new.responsible_id is null or new.sector_id is null then return new; end if;
  if tg_op = 'UPDATE'
     and new.responsible_id is not distinct from old.responsible_id
     and new.sector_id      is not distinct from old.sector_id
     and new.cost           is not distinct from old.cost then
    return new;
  end if;
  select case when jsonb_typeof(u.sector_limits -> new.sector_id::text) = 'number'
              then (u.sector_limits ->> new.sector_id::text)::numeric end
    into v_limit from public.users u where u.id = new.responsible_id;
  if v_limit is null then return new; end if;
  select coalesce(sum(a.cost), 0) into v_sum from public.actions a
    where a.responsible_id = new.responsible_id and a.sector_id = new.sector_id and a.id <> new.id;
  if v_sum + coalesce(new.cost, 0) > v_limit then
    raise exception 'Limite do responsável para este setor excedido (limite %, total %)', v_limit, v_sum + coalesce(new.cost, 0)
      using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists pa_action_sector_limit_trg on public.actions;
create trigger pa_action_sector_limit_trg before insert or update on public.actions
  for each row execute function public.pa_action_sector_limit();
