alter table public.tasks add column if not exists created_by uuid references public.users(id) on delete set null;
alter table public.tasks add column if not exists completion_note text;
alter table public.tasks add column if not exists completed_at timestamptz;
alter table public.notifications add column if not exists related_task_id uuid references public.tasks(id) on delete cascade;

create index if not exists tasks_daily_responsible_idx on public.tasks (responsible_id) where action_id is null;
create index if not exists tasks_daily_created_by_idx on public.tasks (created_by) where action_id is null;

create or replace function public.pa_user_mission(uid uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select mission_id from public.users where id = uid
$$;

create or replace function public.pa_can_manage_daily_task(resp uuid, creator uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.pa_is_admin()
      or (resp is not null and public.pa_can_manage_user(resp))
      or (creator is not null and creator = public.pa_user_id() and public.pa_role_level(public.pa_role()) > 0)
$$;

create or replace function public.pa_guard_tasks()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') or public.pa_is_admin() then
    return new;
  end if;

  if old.action_id is null then
    new.action_id := null;
    new.created_by := old.created_by;
    if not public.pa_can_manage_daily_task(old.responsible_id, old.created_by) then
      new.title := old.title;
      new.description := old.description;
      new.start_date := old.start_date;
      new.end_date := old.end_date;
      new.due_date := old.due_date;
      new.cost := old.cost;
      new.responsible_id := old.responsible_id;
      new.mission_id := old.mission_id;
      if new.status = 'cancelado' then new.status := old.status; end if;
    end if;
    return new;
  end if;

  if not public.pa_can_edit_task_scope(old.action_id) then
    new.action_id := old.action_id;
    new.responsible_id := old.responsible_id;
  end if;
  return new;
end;
$$;

create or replace function public.pa_task_daily()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_client boolean := current_user in ('authenticated', 'anon');
begin
  if new.status = 'realizado' then
    if tg_op = 'INSERT' or old.status is distinct from 'realizado' then
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;

  if new.action_id is not null then
    return new;
  end if;

  if tg_op = 'INSERT' and v_client then
    new.created_by := public.pa_user_id();
    if new.responsible_id is null then
      raise exception 'Informe o responsável pela tarefa' using errcode = '23514';
    end if;
  end if;

  if new.responsible_id is not null
     and (tg_op = 'INSERT' or new.responsible_id is distinct from old.responsible_id) then
    if v_client and not public.pa_is_admin()
       and new.responsible_id <> coalesce(public.pa_user_id(), '00000000-0000-0000-0000-000000000000'::uuid)
       and not public.pa_can_manage_user(new.responsible_id) then
      raise exception 'Você não pode atribuir tarefas a este membro' using errcode = '23514';
    end if;
    new.mission_id := coalesce(public.pa_user_mission(new.responsible_id), new.mission_id);
  end if;
  return new;
end;
$$;

drop trigger if exists pa_task_daily_trg on public.tasks;
create trigger pa_task_daily_trg before insert or update on public.tasks
  for each row execute function public.pa_task_daily();

create or replace function public.pa_task_daily_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid := public.pa_user_id();
begin
  if new.action_id is not null then return new; end if;

  if new.responsible_id is not null
     and (tg_op = 'INSERT' or new.responsible_id is distinct from old.responsible_id)
     and new.responsible_id is distinct from v_actor then
    insert into public.notifications (user_id, title, message, type, read, related_task_id)
    values (new.responsible_id, 'Nova tarefa',
      'Você recebeu a tarefa "' || new.title || '"' ||
        case when new.due_date is not null
          then ' para ' || to_char(new.due_date at time zone 'America/Sao_Paulo', 'DD/MM') else '' end || '.',
      'info', false, new.id);
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and new.status in ('realizado', 'impedido')
     and new.created_by is not null and new.created_by is distinct from v_actor then
    insert into public.notifications (user_id, title, message, type, read, related_task_id)
    values (new.created_by,
      case new.status when 'realizado' then 'Tarefa concluída' else 'Tarefa impedida' end,
      coalesce(new.responsible_name, 'O responsável') ||
        case new.status when 'realizado' then ' concluiu' else ' sinalizou impedimento em' end ||
        ' a tarefa "' || new.title || '".',
      case new.status when 'realizado' then 'success' else 'warning' end, false, new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists pa_task_daily_notify_trg on public.tasks;
create trigger pa_task_daily_notify_trg after insert or update on public.tasks
  for each row execute function public.pa_task_daily_notify();

drop policy if exists pa_tasks_daily_select on public.tasks;
create policy pa_tasks_daily_select on public.tasks for select to authenticated
  using (action_id is null and public.pa_can_manage_daily_task(responsible_id, created_by));

drop policy if exists pa_tasks_daily_insert on public.tasks;
create policy pa_tasks_daily_insert on public.tasks for insert to authenticated
  with check (action_id is null and public.pa_role_level(public.pa_role()) > 0
              and created_by = public.pa_user_id());

drop policy if exists pa_tasks_daily_update on public.tasks;
create policy pa_tasks_daily_update on public.tasks for update to authenticated
  using (action_id is null and public.pa_can_manage_daily_task(responsible_id, created_by))
  with check (action_id is null and public.pa_can_manage_daily_task(responsible_id, created_by));

drop policy if exists pa_tasks_daily_delete on public.tasks;
create policy pa_tasks_daily_delete on public.tasks for delete to authenticated
  using (action_id is null and public.pa_can_manage_daily_task(responsible_id, created_by));
