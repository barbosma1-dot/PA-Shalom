-- TAREFA 13b (aplicada no Supabase do PA como "task13b_block_done_with_open_tasks").
-- Bloqueia marcar uma ação como "realizado" enquanto houver tarefas em aberto.
-- Só dispara quando o status MUDA para realizado; ações já realizadas não são tocadas.
create or replace function public.pa_action_done_requires_tasks()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_open int;
begin
  if new.status = 'realizado' and (tg_op = 'INSERT' or old.status is distinct from 'realizado') then
    select count(*) into v_open from public.tasks t
      where t.action_id = new.id and t.status not in ('realizado', 'cancelado');
    if v_open > 0 then
      raise exception 'A ação ainda tem % tarefa(s) em aberto. Conclua ou cancele as tarefas antes de marcar a ação como realizada.', v_open
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.pa_action_done_requires_tasks() from public, anon;
grant execute on function public.pa_action_done_requires_tasks() to authenticated, service_role;

drop trigger if exists pa_action_done_requires_tasks_trg on public.actions;
create trigger pa_action_done_requires_tasks_trg
  before insert or update of status on public.actions
  for each row execute function public.pa_action_done_requires_tasks();
