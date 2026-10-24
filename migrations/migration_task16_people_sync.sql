-- =====================================================================
-- PA SHALOM — Tarefa 16 (lado PA): pessoas da Comunidade de Vida e da Aliança sincronizadas com o Wop
--
-- Pré-requisito: migration_wop_t6_people_sync.sql aplicada no Wop.
--
-- O que faz (tabela mission_people, tela "Status da Missão"):
--  1) Colunas novas: wop_member_id (vínculo por UUID), active (ativo), wop_pending (edição do PA ainda não
--     enviada ao Wop), wop_sync_error, wop_synced_at.
--  2) Gatilho: edição de identidade (nome, comunidade, nível, missão, ativo) feita por usuário marca
--     wop_pending e carimba updated_at com a hora do servidor. Mudança vinda do Wop não marca nada (anti-laço).
--     Usuário do navegador NÃO consegue escrever wop_member_id / wop_synced_at nem limpar wop_pending.
--  3) pa_people_sync_state: cursor do feed de pessoas do Wop, separado do cursor de usuários.
--  4) RPCs só service_role: pa_people_sync_claim/finish, pa_people_apply_events/snapshot,
--     pa_people_push_batch/push_result.
--
-- Regras: Wop e PA editam identidade; vale a edição mais recente. Se o PA tem edição pendente MAIS NOVA que a
-- do Wop, o PA vence e a envia; senão o Wop vence. Sexo, estado civil, residência, casal, notas e situação
-- (exceto Ativo/Afastado automático) são só do PA e nunca saem daqui.
-- Pessoa que some do snapshot do Wop é desativada (nunca apagada). Pessoa criada à mão no PA é criada no Wop.
-- Idempotente. Não apaga dados.
-- =====================================================================

-- 1) Colunas ----------------------------------------------------------------
alter table public.mission_people add column if not exists wop_member_id uuid;
alter table public.mission_people add column if not exists active boolean not null default true;
alter table public.mission_people add column if not exists wop_pending boolean not null default false;
alter table public.mission_people add column if not exists wop_sync_error text;
alter table public.mission_people add column if not exists wop_synced_at timestamptz;
create unique index if not exists mission_people_wop_member_uidx on public.mission_people (wop_member_id) where wop_member_id is not null;
create index if not exists mission_people_wop_pending_idx on public.mission_people (updated_at) where wop_pending;

-- 2) Estado do sync de pessoas -------------------------------------------------
create table if not exists public.pa_people_sync_state (
  id            integer primary key check (id = 1),
  cursor        bigint not null default 0,
  has_snapshot  boolean not null default false,
  last_sync_at  timestamptz,
  last_ok_at    timestamptz,
  last_status   text,
  last_error    text,
  running_since timestamptz
);
insert into public.pa_people_sync_state (id) values (1) on conflict (id) do nothing;
alter table public.pa_people_sync_state enable row level security;
revoke all on table public.pa_people_sync_state from anon, authenticated;

-- 3) Gatilho de identidade / proteção das colunas de integração ----------------------
create or replace function public.pa_people_touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(current_setting('pa.sync_origin', true), '') = 'wop' then return new; end if;   -- veio do Wop

  if current_user in ('authenticated', 'anon') then   -- navegador: colunas de integração são só do servidor
    if tg_op = 'INSERT' then
      new.wop_member_id := null; new.wop_synced_at := null; new.wop_sync_error := null; new.wop_pending := false;
    else
      new.wop_member_id := old.wop_member_id; new.wop_synced_at := old.wop_synced_at;
      new.wop_sync_error := old.wop_sync_error; new.wop_pending := old.wop_pending;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.wop_pending := true;
    new.updated_at := now();
  elsif new.name is distinct from old.name
     or new.community is distinct from old.community
     or new.formative_level is distinct from old.formative_level
     or new.mission_id is distinct from old.mission_id
     or new.active is distinct from old.active then
    new.wop_pending := true;
    new.wop_sync_error := null;
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists pa_people_touch_trg on public.mission_people;
create trigger pa_people_touch_trg before insert or update on public.mission_people
  for each row execute function public.pa_people_touch();

-- 4) Claim / finish ---------------------------------------------------------------
create or replace function public.pa_people_sync_claim(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.pa_people_sync_state;
begin
  select * into s from public.pa_people_sync_state where id = 1 for update;
  if s.running_since is not null and s.running_since > now() - interval '5 minutes' then
    return jsonb_build_object('run', false, 'reason', 'running');
  end if;
  if not coalesce(p_force, false) and s.last_sync_at is not null and s.last_sync_at > now() - interval '60 seconds' then
    return jsonb_build_object('run', false, 'reason', 'recent');
  end if;
  update public.pa_people_sync_state set running_since = now() where id = 1;
  return jsonb_build_object('run', true, 'cursor', s.cursor, 'has_snapshot', s.has_snapshot);
end $$;

create or replace function public.pa_people_sync_finish(p_status text, p_error text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.pa_people_sync_state
     set running_since = null, last_sync_at = now(), last_status = left(p_status, 20), last_error = left(p_error, 300),
         last_ok_at = case when p_status = 'ok' then now() else last_ok_at end
   where id = 1
$$;

-- 5) Aplicar uma pessoa do Wop ------------------------------------------------------
-- Resultado: created | updated | deactivated | noop | conflict_pa_wins | link_mismatch | sem_missao | invalid | invalid_level
create or replace function public.pa_people_apply_one(e jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_wid uuid; v_pa uuid; v_comm text; v_name text; v_lvl text; v_act boolean; v_ts timestamptz; v_pm uuid; v_sit text;
  r public.mission_people; v_found boolean := false;
  c_cv  text[] := array['D1','D2','T1','T2','T3','T4','T5','T6','T7','T8','T9','Definitivo'];
  c_cal text[] := array['P1','P2'];
begin
  v_wid := nullif(e ->> 'wop_member_id', '')::uuid;
  if v_wid is null then return 'invalid'; end if;
  v_pa := nullif(e ->> 'pa_person_id', '')::uuid;
  perform set_config('pa.sync_origin', 'wop', true);

  select * into r from public.mission_people where wop_member_id = v_wid;
  v_found := found;
  if not v_found and v_pa is not null then
    select * into r from public.mission_people where id = v_pa;
    v_found := found;
    if v_found and r.wop_member_id is not null and r.wop_member_id <> v_wid then return 'link_mismatch'; end if;
  end if;

  if coalesce(e ->> 'op', 'upsert') = 'deactivate' then
    if not v_found then return 'noop'; end if;
    update public.mission_people
       set active = false,
           situation = case when situation is null or situation = 'Ativo' then 'Afastado' else situation end,
           wop_member_id = v_wid, wop_synced_at = now()
     where id = r.id;
    return 'deactivated';
  end if;

  v_comm := e ->> 'community';
  v_name := btrim(coalesce(e ->> 'name', ''));
  v_lvl  := nullif(btrim(coalesce(e ->> 'formative_level', '')), '');
  v_act  := case when jsonb_typeof(e -> 'active') = 'boolean' then (e ->> 'active')::boolean else true end;
  v_ts   := coalesce(nullif(e ->> 'updated_at', '')::timestamptz, now());
  v_pm   := nullif(e ->> 'pa_mission_id', '')::uuid;

  if v_comm not in ('vida', 'alianca') or v_name = '' or length(v_name) > 200 then return 'invalid'; end if;
  if v_lvl is not null and not (v_lvl = any (case when v_comm = 'vida' then c_cv else c_cal end)) then return 'invalid_level'; end if;
  if v_pm is null or not exists (select 1 from public.missions where id = v_pm) then return 'sem_missao'; end if;

  if not v_found then
    insert into public.mission_people (mission_id, community, name, formative_level, active, situation,
                                       wop_member_id, wop_synced_at, wop_pending)
    values (v_pm, v_comm, v_name, v_lvl, v_act, case when v_act then 'Ativo' else 'Afastado' end, v_wid, now(), false);
    return 'created';
  end if;

  if r.wop_pending and r.updated_at > v_ts then return 'conflict_pa_wins'; end if;   -- edição do PA é mais nova: será enviada

  v_sit := case when not v_act and (r.situation is null or r.situation = 'Ativo') then 'Afastado'
                when v_act and r.situation = 'Afastado' then 'Ativo'
                else r.situation end;
  update public.mission_people set
    mission_id = v_pm, community = v_comm, name = v_name, formative_level = v_lvl, active = v_act, situation = v_sit,
    house_id  = case when v_comm = 'alianca' then null else house_id end,
    couple_id = case when v_comm is distinct from r.community then null else couple_id end,
    wop_member_id = v_wid, wop_pending = false, wop_sync_error = null, wop_synced_at = now()
  where id = r.id;
  return 'updated';
end $$;

create or replace function public.pa_people_apply_events(p_events jsonb, p_next_cursor bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e jsonb; v_res text; c jsonb := '{}'::jsonb; errs int := 0;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array' then raise exception 'eventos inválidos' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_events) loop
    begin
      v_res := public.pa_people_apply_one(e);
    exception when others then
      v_res := 'error'; errs := errs + 1;
      perform public.pa_po_log('error', 'people_event', e ->> 'wop_member_id', sqlstate);
    end;
    c := jsonb_set(c, array[v_res], to_jsonb(coalesce((c ->> v_res)::int, 0) + 1), true);
  end loop;
  perform set_config('pa.sync_origin', '', true);
  if errs = 0 and p_next_cursor is not null then   -- cursor só avança sem erro
    update public.pa_people_sync_state set cursor = greatest(cursor, p_next_cursor) where id = 1;
  end if;
  return jsonb_build_object('results', c, 'errors', errs);
end $$;

create or replace function public.pa_people_apply_snapshot(p_snap jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e jsonb; v_res text; c jsonb := '{}'::jsonb; errs int := 0; v_people jsonb; v_ids uuid[]; v_off int;
begin
  v_people := p_snap -> 'people';
  if v_people is null or jsonb_typeof(v_people) <> 'array' then raise exception 'snapshot inválido' using errcode = '22023'; end if;
  if jsonb_array_length(v_people) = 0 and exists (select 1 from public.mission_people where wop_member_id is not null) then
    raise exception 'snapshot vazio recusado' using errcode = '22023';
  end if;
  for e in select value from jsonb_array_elements(v_people) loop
    begin
      v_res := public.pa_people_apply_one(e || jsonb_build_object('op', 'upsert'));
    exception when others then
      v_res := 'error'; errs := errs + 1;
      perform public.pa_po_log('error', 'people_snapshot', e ->> 'wop_member_id', sqlstate);
    end;
    c := jsonb_set(c, array[v_res], to_jsonb(coalesce((c ->> v_res)::int, 0) + 1), true);
  end loop;

  if errs = 0 then   -- quem sumiu do Wop (virou Obra, foi removido ou ficou sem missão) é desativado, nunca apagado
    select coalesce(array_agg((x ->> 'wop_member_id')::uuid), '{}') into v_ids from jsonb_array_elements(v_people) x;
    perform set_config('pa.sync_origin', 'wop', true);
    update public.mission_people
       set active = false,
           situation = case when situation is null or situation = 'Ativo' then 'Afastado' else situation end,
           wop_synced_at = now()
     where wop_member_id is not null and active and wop_member_id <> all (v_ids);
    get diagnostics v_off = row_count;
    c := jsonb_set(c, array['absent_deactivated'], to_jsonb(v_off), true);
    update public.pa_people_sync_state
       set cursor = coalesce(nullif(p_snap ->> 'cursor', '')::bigint, cursor), has_snapshot = true where id = 1;
  end if;
  perform set_config('pa.sync_origin', '', true);
  return jsonb_build_object('results', c, 'errors', errs);
end $$;

-- 6) Envio PA -> Wop ----------------------------------------------------------------
create or replace function public.pa_people_push_batch(p_limit integer default 100) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'pa_person_id', t.id, 'wop_member_id', t.wop_member_id, 'community', t.community, 'name', t.name,
           'formative_level', t.formative_level, 'active', t.active, 'pa_mission_id', t.mission_id,
           'updated_at', t.updated_at) order by t.updated_at), '[]'::jsonb)
    from (select * from public.mission_people where wop_pending order by updated_at
           limit least(greatest(coalesce(p_limit, 100), 1), 200)) t
$$;

-- p_results: [{pa_person_id, wop_member_id, result, sent_updated_at}]. Só limpa a pendência se a pessoa não foi
-- editada de novo depois do envio (updated_at igual ao enviado).
create or replace function public.pa_people_push_result(p_results jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; v_id uuid; v_wid uuid; v_res text; v_sent timestamptz; n_ok int := 0; n_err int := 0; n_skip int := 0; n int;
begin
  if p_results is null or jsonb_typeof(p_results) <> 'array' then raise exception 'resultado inválido' using errcode = '22023'; end if;
  perform set_config('pa.sync_origin', 'wop', true);
  for x in select value from jsonb_array_elements(p_results) loop
    v_id   := nullif(x ->> 'pa_person_id', '')::uuid;
    v_wid  := nullif(x ->> 'wop_member_id', '')::uuid;
    v_res  := coalesce(x ->> 'result', 'error');
    v_sent := nullif(x ->> 'sent_updated_at', '')::timestamptz;
    continue when v_id is null;
    if v_res in ('created', 'updated', 'unchanged', 'conflict_wop_wins', 'skipped_inactive_new') then   -- inativa nova não existe no Wop: nada a enviar
      update public.mission_people
         set wop_member_id = coalesce(v_wid, wop_member_id), wop_pending = false, wop_sync_error = null, wop_synced_at = now()
       where id = v_id and updated_at = v_sent;
      get diagnostics n = row_count;
      if n = 0 then n_skip := n_skip + 1; else n_ok := n_ok + 1; end if;
    else
      update public.mission_people set wop_pending = false, wop_sync_error = left(v_res, 80)
       where id = v_id and updated_at = v_sent;
      get diagnostics n = row_count;
      if n = 0 then n_skip := n_skip + 1; else n_err := n_err + 1; perform public.pa_po_log('warn', 'people_push', v_id::text, v_res); end if;
    end if;
  end loop;
  perform set_config('pa.sync_origin', '', true);
  return jsonb_build_object('ok', n_ok, 'erro', n_err, 'editadas_depois', n_skip);
end $$;

-- 7) Permissões: só o servidor (service_role) chama estas RPCs -------------------------
revoke all on function public.pa_people_touch() from public, anon, authenticated;
revoke all on function public.pa_people_sync_claim(boolean), public.pa_people_sync_finish(text, text),
  public.pa_people_apply_one(jsonb), public.pa_people_apply_events(jsonb, bigint), public.pa_people_apply_snapshot(jsonb),
  public.pa_people_push_batch(integer), public.pa_people_push_result(jsonb) from public, anon, authenticated;
grant execute on function public.pa_people_sync_claim(boolean), public.pa_people_sync_finish(text, text),
  public.pa_people_apply_events(jsonb, bigint), public.pa_people_apply_snapshot(jsonb),
  public.pa_people_push_batch(integer), public.pa_people_push_result(jsonb) to service_role;

-- 8) Status para a tela (qualquer usuário logado lê só o resumo do sync; o cursor e o erro detalhado ficam no servidor)
create or replace function public.pa_people_sync_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('last_ok_at', last_ok_at, 'last_sync_at', last_sync_at, 'last_status', last_status,
                            'has_snapshot', has_snapshot, 'running', running_since is not null and running_since > now() - interval '5 minutes')
    from public.pa_people_sync_state where id = 1
$$;
revoke all on function public.pa_people_sync_status() from public, anon;
grant execute on function public.pa_people_sync_status() to authenticated, service_role;
