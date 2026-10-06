-- PA Shalom — Tarefa 11b: consumidor do feed contínuo do PO (identidade, nível, área, escopo e catálogo).
-- Idempotente. O PA nunca apaga dados por causa do feed; admin local do PA nunca é alterado pelo feed.
-- Escrita só por funções SECURITY DEFINER executáveis apenas por service_role (a Function do PA).

-- 1) Colunas de área e marca de sincronização (a área só muda por sincronização com o PO)
alter table public.users   add column if not exists area text;
alter table public.users   add column if not exists po_synced_at timestamptz;
alter table public.sectors add column if not exists area text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_area_chk') then
    alter table public.users add constraint users_area_chk check (area is null or area in ('financeiro','apostolico','formativo'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sectors_area_chk') then
    alter table public.sectors add constraint sectors_area_chk check (area is null or area in ('financeiro','apostolico','formativo'));
  end if;
end $$;

-- 2) Guardas: ninguém (nem admin do PA) edita area/po_synced_at pelo navegador
create or replace function public.pa_guard_users()
returns trigger language plpgsql set search_path = public, pg_temp as $function$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.area := null; new.po_synced_at := null;
    else
      new.area := old.area; new.po_synced_at := old.po_synced_at;
    end if;
  end if;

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
$function$;

create or replace function public.pa_guard_sector_area()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.area := null; else new.area := old.area; end if;
  end if;
  return new;
end $$;
drop trigger if exists pa_guard_sector_area_trg on public.sectors;
create trigger pa_guard_sector_area_trg before insert or update on public.sectors
  for each row execute function public.pa_guard_sector_area();

-- 3) Estado, mapa de entidades e log (sem acesso de API)
create table if not exists public.pa_po_sync_state (
  id            int primary key default 1 check (id = 1),
  last_cursor   bigint not null default 0,
  has_snapshot  boolean not null default false,
  last_sync_at  timestamptz,
  last_ok_at    timestamptz,
  last_status   text,
  last_error    text,
  last_mode     text,
  running_since timestamptz
);
insert into public.pa_po_sync_state(id) values (1) on conflict (id) do nothing;

create table if not exists public.pa_po_entity_map (
  entity_type  text not null check (entity_type in ('regional','mission','sector')),
  po_id        uuid not null,
  pa_id        uuid,                       -- null = ainda sem vínculo aprovado no PO
  po_name      text,
  po_parent_id uuid,
  area         text,
  active       boolean not null default true,
  updated_at   timestamptz not null default now(),
  primary key (entity_type, po_id)
);
create index if not exists pa_po_entity_map_pa_idx on public.pa_po_entity_map (entity_type, pa_id);

create table if not exists public.pa_po_sync_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  level  text not null default 'info',
  kind   text not null,
  ref    text,
  detail text
);
create index if not exists pa_po_sync_log_at_idx on public.pa_po_sync_log (at desc);

alter table public.pa_po_sync_state enable row level security;
alter table public.pa_po_entity_map enable row level security;
alter table public.pa_po_sync_log   enable row level security;
revoke all on public.pa_po_sync_state, public.pa_po_entity_map, public.pa_po_sync_log from public, anon, authenticated;

-- 4) Auxiliares internos
create or replace function public.pa_po_uuid(t text) returns uuid
language sql immutable set search_path = public, pg_temp as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

create or replace function public.pa_po_norm_area(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case translate(lower(btrim(coalesce(t,''))), 'óô', 'oo')
           when 'financeiro' then 'financeiro' when 'apostolico' then 'apostolico'
           when 'formativo' then 'formativo' else null end
$$;

create or replace function public.pa_po_log(p_level text, p_kind text, p_ref text, p_detail text default null)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.pa_po_sync_log(level, kind, ref, detail) values (p_level, p_kind, left(p_ref, 80), left(p_detail, 300))
$$;

-- 5) Catálogo: um evento (regional | mission | sector). Retorna true se mudou algo no PA.
create or replace function public.pa_po_apply_catalog(p_ev jsonb)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type text := p_ev->>'type';
  v_po uuid := public.pa_po_uuid(p_ev->>'id');
  v_ext uuid := public.pa_po_uuid(p_ev->>'external_id');
  v_pa uuid; v_parent uuid; v_area text; v_n int := 0; v_cnt int; v_agree boolean; v_reg uuid;
  v_name text := regexp_replace(btrim(coalesce(p_ev->>'name','')), '\s+', ' ', 'g');
begin
  if v_type not in ('regional','mission','sector') or v_po is null then
    perform public.pa_po_log('warn','catalogo_invalido', p_ev->>'id', v_type); return false;
  end if;

  if p_ev->>'op' = 'deactivate' then
    update public.pa_po_entity_map set active = false, updated_at = now()
     where entity_type = v_type and po_id = v_po and active;
    return found;
  end if;

  if v_ext is not null then
    v_pa := case v_type
      when 'regional' then (select id from public.regionals where id = v_ext)
      when 'mission'  then (select id from public.missions  where id = v_ext)
      else (select id from public.sectors where id = v_ext) end;
    if v_pa is null then
      perform public.pa_po_log('warn','external_id_inexistente', v_po::text, v_type);
    end if;
  end if;

  v_parent := case v_type when 'mission' then public.pa_po_uuid(p_ev->>'regional_id')
                          when 'sector'  then public.pa_po_uuid(p_ev->>'mission_id') end;
  v_area := case when v_type = 'sector' then public.pa_po_norm_area(p_ev->>'area') end;

  insert into public.pa_po_entity_map(entity_type, po_id, pa_id, po_name, po_parent_id, area, active, updated_at)
  values (v_type, v_po, v_pa, nullif(v_name,''), v_parent, v_area, true, now())
  on conflict (entity_type, po_id) do update
    set pa_id = excluded.pa_id, po_name = excluded.po_name, po_parent_id = excluded.po_parent_id,
        area = excluded.area, active = true, updated_at = now();

  if v_pa is null then return false; end if;

  if v_type = 'regional' then
    update public.regionals set name = v_name
     where id = v_pa and v_name <> '' and name is distinct from v_name
       and not exists (select 1 from public.regionals x where x.id <> v_pa and x.name = v_name);
    get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
  elsif v_type = 'mission' then
    update public.missions set name = v_name where id = v_pa and v_name <> '' and name is distinct from v_name;
    get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    select m.pa_id into v_reg from public.pa_po_entity_map m
     where m.entity_type = 'regional' and m.po_id = v_parent and m.active and m.pa_id is not null;
    if v_reg is not null then
      update public.missions set regional_id = v_reg where id = v_pa and regional_id is distinct from v_reg;
      get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    end if;
  else
    -- setor do PA é global por nome; vários setores do PO (um por missão) podem apontar para o mesmo
    select count(*), count(distinct coalesce(area,'~')) = 1 into v_cnt, v_agree
      from public.pa_po_entity_map where entity_type = 'sector' and pa_id = v_pa and active;
    if v_cnt = 1 and v_name <> '' then
      update public.sectors set name = v_name
       where id = v_pa and name is distinct from v_name
         and not exists (select 1 from public.sectors x where x.id <> v_pa and x.name = v_name);
      get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    elsif v_cnt > 1 then
      perform public.pa_po_log('info','setor_compartilhado_sem_renomear', v_pa::text, 'varios setores do PO apontam para o mesmo setor do PA');
    end if;
    if v_agree then
      update public.sectors set area = (select max(area) from public.pa_po_entity_map where entity_type='sector' and pa_id = v_pa and active)
       where id = v_pa and area is distinct from (select max(area) from public.pa_po_entity_map where entity_type='sector' and pa_id = v_pa and active);
      get diagnostics v_cnt = row_count; v_n := v_n + v_cnt;
    else
      perform public.pa_po_log('warn','setor_area_divergente', v_pa::text, 'areas diferentes entre missoes; area mantida');
    end if;
  end if;
  return v_n > 0;
end $$;

-- 6) Usuário: um evento. Retorna {matched, changed}. Nunca toca admin local; nunca concede admin.
create or replace function public.pa_po_apply_user(p_ev jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ext text := btrim(coalesce(p_ev->>'external_user_id',''));
  v_email text := lower(btrim(coalesce(p_ev->>'email','')));
  u public.users; n int; v_nivel text := p_ev->>'nivel'; v_area text;
  v_reg uuid; v_mis uuid; v_sec uuid; v_ok boolean; v_cur int; v_new int;
  v_role text; v_r uuid; v_m uuid; v_s uuid; v_resp boolean; v_cnt int;
begin
  if v_ext = '' then perform public.pa_po_log('warn','usuario_sem_id', null); return jsonb_build_object('matched', null, 'changed', false); end if;

  select count(*) into n from public.users where id::text = v_ext or auth_id::text = v_ext;
  if n = 1 then
    select * into u from public.users where id::text = v_ext or auth_id::text = v_ext;
  elsif n = 0 and v_email <> '' then
    select count(*) into n from public.users where lower(email) = v_email;
    if n = 1 then
      select * into u from public.users where lower(email) = v_email;
      perform public.pa_po_log('info','usuario_casado_por_email', v_ext);
    end if;
  end if;
  if n > 1 then perform public.pa_po_log('warn','usuario_ambiguo', v_ext); return jsonb_build_object('matched', null, 'changed', false); end if;
  if u.id is null then perform public.pa_po_log('info','usuario_sem_vinculo_no_pa', v_ext); return jsonb_build_object('matched', null, 'changed', false); end if;
  if u.role = 'admin' then
    perform public.pa_po_log('info','admin_local_ignorado', u.id::text);
    return jsonb_build_object('matched', u.id, 'changed', false);
  end if;

  if p_ev->>'op' = 'deactivate' then
    update public.users set role = 'user', regional_id = null, mission_id = null, sector_id = null,
           is_mission_responsible = false, area = null
     where id = u.id and (role, regional_id, mission_id, sector_id, is_mission_responsible, area)
           is distinct from ('user', null, null, null, false, null);
    get diagnostics v_cnt = row_count;
    update public.users set po_synced_at = now() where id = u.id;
    return jsonb_build_object('matched', u.id, 'changed', v_cnt > 0);
  end if;

  if v_nivel not in ('regional_coordinator','mission_coordinator','sector_coordinator','user') then
    perform public.pa_po_log('warn','nivel_invalido', u.id::text, v_nivel);
    return jsonb_build_object('matched', u.id, 'changed', false);
  end if;
  v_area := public.pa_po_norm_area(p_ev->>'area');

  select m.pa_id into v_reg from public.pa_po_entity_map m
   where m.entity_type='regional' and m.po_id = public.pa_po_uuid(p_ev->>'regional_id') and m.active and m.pa_id is not null;
  select m.pa_id into v_mis from public.pa_po_entity_map m
   where m.entity_type='mission' and m.po_id = public.pa_po_uuid(p_ev->>'mission_id') and m.active and m.pa_id is not null;
  select m.pa_id into v_sec
    from public.pa_po_entity_map m
    join lateral jsonb_array_elements_text(coalesce(p_ev->'allowed_sectors','[]'::jsonb)) a(x) on public.pa_po_uuid(a.x) = m.po_id
    join public.sectors s on s.id = m.pa_id
   where m.entity_type='sector' and m.active and m.pa_id is not null
   order by s.name, s.id limit 1;

  v_ok := case v_nivel
            when 'regional_coordinator' then v_reg is not null
            when 'mission_coordinator'  then v_mis is not null
            when 'sector_coordinator'   then v_mis is not null and v_sec is not null
            else true end;
  v_cur := public.pa_role_level(u.role);
  v_new := public.pa_role_level(v_nivel);

  v_role := u.role; v_r := u.regional_id; v_m := u.mission_id; v_s := u.sector_id; v_resp := u.is_mission_responsible;

  if v_ok then
    v_role := v_nivel;
    if v_nivel = 'regional_coordinator' then
      v_r := v_reg; v_m := null; v_s := null;
    elsif v_nivel = 'mission_coordinator' then
      v_m := v_mis; v_r := coalesce((select regional_id from public.missions where id = v_mis), v_reg); v_s := null;
    elsif v_nivel = 'sector_coordinator' then
      v_m := v_mis; v_r := coalesce((select regional_id from public.missions where id = v_mis), v_reg); v_s := v_sec;
    else
      v_r := coalesce(v_reg, u.regional_id); v_m := coalesce(v_mis, u.mission_id); v_s := coalesce(v_sec, u.sector_id);
    end if;
  elsif v_new < v_cur then
    -- escopo não mapeado, mas o PO reduziu o nível: o acesso cai já (para 'user'), sem escopo elevado
    v_role := 'user'; v_s := null;
    perform public.pa_po_log('warn','queda_sem_escopo_mapeado', u.id::text, v_nivel);
  else
    perform public.pa_po_log('warn','escopo_nao_mapeado_sem_alteracao', u.id::text, v_nivel);
  end if;
  if public.pa_role_level(v_role) < 2 then v_resp := false; end if;

  update public.users set role = v_role, regional_id = v_r, mission_id = v_m, sector_id = v_s,
         is_mission_responsible = v_resp, area = v_area
   where id = u.id and (role, regional_id, mission_id, sector_id, is_mission_responsible, area)
         is distinct from (v_role, v_r, v_m, v_s, v_resp, v_area);
  get diagnostics v_cnt = row_count;
  update public.users set po_synced_at = now() where id = u.id;
  return jsonb_build_object('matched', u.id, 'changed', v_cnt > 0);
end $$;

-- 7) Orquestração (somente service_role)
create or replace function public.pa_po_sync_claim(p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.pa_po_sync_state;
begin
  delete from public.pa_po_sync_log where at < now() - interval '30 days';
  select * into s from public.pa_po_sync_state where id = 1 for update;
  if s.running_since is not null and s.running_since > now() - interval '5 minutes' then
    return jsonb_build_object('run', false, 'reason', 'running');
  end if;
  if not coalesce(p_force, false) and s.last_sync_at is not null and s.last_sync_at > now() - interval '60 seconds' then
    return jsonb_build_object('run', false, 'reason', 'recent');
  end if;
  update public.pa_po_sync_state set running_since = now() where id = 1;
  return jsonb_build_object('run', true, 'cursor', s.last_cursor, 'has_snapshot', s.has_snapshot);
end $$;

create or replace function public.pa_po_sync_finish(p_status text, p_error text, p_mode text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.pa_po_sync_state
     set running_since = null, last_sync_at = now(), last_status = left(p_status, 20),
         last_error = left(p_error, 300), last_mode = left(p_mode, 20),
         last_ok_at = case when p_status = 'ok' then now() else last_ok_at end
   where id = 1
$$;

create or replace function public.pa_po_apply_events(p_events jsonb, p_next_cursor bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare e jsonb; v_cat int := 0; v_usr int := 0; v_err int := 0; v_ev jsonb := coalesce(p_events, '[]'::jsonb); r jsonb;
begin
  if jsonb_typeof(v_ev) <> 'array' then raise exception 'events deve ser array' using errcode = '22023'; end if;
  -- 1) catálogo (upserts: regional → missão → setor), depois remoções; 2) usuários
  for e in select value from jsonb_array_elements(v_ev)
            where value->>'type' in ('regional','mission','sector') and value->>'op' = 'upsert'
            order by case value->>'type' when 'regional' then 1 when 'mission' then 2 else 3 end, (value->>'cursor')::bigint loop
    begin
      if public.pa_po_apply_catalog(e) then v_cat := v_cat + 1; end if;
    exception when others then
      v_err := v_err + 1; perform public.pa_po_log('error','erro_catalogo', e->>'id', sqlerrm);
    end;
  end loop;
  for e in select value from jsonb_array_elements(v_ev)
            where value->>'type' in ('regional','mission','sector') and value->>'op' = 'deactivate'
            order by (value->>'cursor')::bigint loop
    begin
      if public.pa_po_apply_catalog(e) then v_cat := v_cat + 1; end if;
    exception when others then
      v_err := v_err + 1; perform public.pa_po_log('error','erro_catalogo', e->>'id', sqlerrm);
    end;
  end loop;
  for e in select value from jsonb_array_elements(v_ev) where value->>'type' = 'user' order by (value->>'cursor')::bigint loop
    begin
      r := public.pa_po_apply_user(e);
      if (r->>'changed')::boolean then v_usr := v_usr + 1; end if;
    exception when others then
      v_err := v_err + 1; perform public.pa_po_log('error','erro_usuario', e->>'external_user_id', sqlerrm);
    end;
  end loop;
  -- cursor só avança se não houve erro (o mesmo bloco pode ser reaplicado: tudo é idempotente)
  if v_err = 0 and p_next_cursor is not null then
    update public.pa_po_sync_state set last_cursor = greatest(last_cursor, p_next_cursor) where id = 1;
  end if;
  return jsonb_build_object('catalog_changed', v_cat, 'users_changed', v_usr, 'errors', v_err);
end $$;

create or replace function public.pa_po_apply_snapshot(p_snap jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rg jsonb; ms jsonb; sc jsonb; us jsonb; r jsonb; v_cat int := 0; v_usr int := 0; v_err int := 0; v_off int := 0;
  a_reg uuid[] := '{}'; a_mis uuid[] := '{}'; a_sec uuid[] := '{}'; a_usr uuid[] := '{}'; v_prev int; v_u uuid; v_cnt int;
  v_users jsonb := coalesce(p_snap->'users', '[]'::jsonb);
begin
  if p_snap is null or p_snap->'catalog' is null or p_snap->'cursor' is null then raise exception 'snapshot inválido' using errcode = '22023'; end if;
  select count(*) into v_prev from public.users where po_synced_at is not null and role <> 'admin';
  if jsonb_array_length(v_users) = 0 and v_prev > 0 then
    perform public.pa_po_log('error','snapshot_vazio_recusado', null, 'snapshot sem usuarios; ressincronizacao total recusada');
    raise exception 'snapshot_vazio_recusado' using errcode = '22023';
  end if;

  for rg in select value from jsonb_array_elements(coalesce(p_snap->'catalog'->'regionals','[]'::jsonb)) loop
    begin
      a_reg := a_reg || public.pa_po_uuid(rg->>'id');
      if public.pa_po_apply_catalog(jsonb_build_object('op','upsert','type','regional','id',rg->>'id','name',rg->>'name','external_id',rg->>'external_id')) then v_cat := v_cat + 1; end if;
    exception when others then v_err := v_err + 1; perform public.pa_po_log('error','erro_catalogo', rg->>'id', sqlerrm); end;
  end loop;
  for rg in select value from jsonb_array_elements(coalesce(p_snap->'catalog'->'regionals','[]'::jsonb)) loop
    for ms in select value from jsonb_array_elements(coalesce(rg->'missions','[]'::jsonb)) loop
      begin
        a_mis := a_mis || public.pa_po_uuid(ms->>'id');
        if public.pa_po_apply_catalog(jsonb_build_object('op','upsert','type','mission','id',ms->>'id','name',ms->>'name','external_id',ms->>'external_id','regional_id',rg->>'id')) then v_cat := v_cat + 1; end if;
      exception when others then v_err := v_err + 1; perform public.pa_po_log('error','erro_catalogo', ms->>'id', sqlerrm); end;
    end loop;
  end loop;
  for rg in select value from jsonb_array_elements(coalesce(p_snap->'catalog'->'regionals','[]'::jsonb)) loop
    for ms in select value from jsonb_array_elements(coalesce(rg->'missions','[]'::jsonb)) loop
      for sc in select value from jsonb_array_elements(coalesce(ms->'sectors','[]'::jsonb)) loop
        begin
          a_sec := a_sec || public.pa_po_uuid(sc->>'id');
          if public.pa_po_apply_catalog(jsonb_build_object('op','upsert','type','sector','id',sc->>'id','name',sc->>'name','external_id',sc->>'external_id','mission_id',ms->>'id','area',sc->>'area')) then v_cat := v_cat + 1; end if;
        exception when others then v_err := v_err + 1; perform public.pa_po_log('error','erro_catalogo', sc->>'id', sqlerrm); end;
      end loop;
    end loop;
  end loop;
  -- entidades que o PO não tem mais: só marcadas inativas no mapa (nada é apagado no PA)
  a_reg := array_remove(a_reg, null::uuid); a_mis := array_remove(a_mis, null::uuid); a_sec := array_remove(a_sec, null::uuid);
  update public.pa_po_entity_map set active = false, updated_at = now() where entity_type='regional' and active and not (po_id = any(a_reg));
  get diagnostics v_cnt = row_count; v_off := v_off + v_cnt;
  update public.pa_po_entity_map set active = false, updated_at = now() where entity_type='mission' and active and not (po_id = any(a_mis));
  get diagnostics v_cnt = row_count; v_off := v_off + v_cnt;
  update public.pa_po_entity_map set active = false, updated_at = now() where entity_type='sector' and active and not (po_id = any(a_sec));
  get diagnostics v_cnt = row_count; v_off := v_off + v_cnt;

  for us in select value from jsonb_array_elements(v_users) loop
    begin
      r := public.pa_po_apply_user(us || jsonb_build_object('op','upsert'));
      if (r->>'matched') is not null then a_usr := a_usr || (r->>'matched')::uuid; end if;
      if (r->>'changed')::boolean then v_usr := v_usr + 1; end if;
    exception when others then v_err := v_err + 1; perform public.pa_po_log('error','erro_usuario', us->>'external_user_id', sqlerrm); end;
  end loop;
  -- quem foi sincronizado antes e não está no snapshot perde o acesso (admin local nunca)
  if v_err = 0 then
    for v_u in select id from public.users where po_synced_at is not null and role <> 'admin' and not (id = any(a_usr)) loop
      r := public.pa_po_apply_user(jsonb_build_object('op','deactivate','external_user_id', v_u::text));
      if (r->>'changed')::boolean then v_usr := v_usr + 1; end if;
    end loop;
    update public.pa_po_sync_state set last_cursor = (p_snap->>'cursor')::bigint, has_snapshot = true where id = 1;
  end if;
  return jsonb_build_object('catalog_changed', v_cat, 'users_changed', v_usr, 'entities_deactivated', v_off, 'errors', v_err);
end $$;

-- 8) Status para o admin do PA (sem e-mails)
create or replace function public.pa_po_sync_status()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.pa_is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'state', (select to_jsonb(s) - 'id' from public.pa_po_sync_state s where id = 1),
    'unmapped', (select count(*) from public.pa_po_entity_map where active and pa_id is null),
    'log', coalesce((select jsonb_agg(to_jsonb(l) - 'id' order by l.at desc)
                       from (select * from public.pa_po_sync_log order by at desc limit 20) l), '[]'::jsonb));
end $$;

-- 9) Privilégios
revoke all on function public.pa_po_uuid(text), public.pa_po_norm_area(text) from public;
revoke all on function public.pa_po_log(text,text,text,text), public.pa_po_apply_catalog(jsonb), public.pa_po_apply_user(jsonb) from public, anon, authenticated;
revoke all on function public.pa_po_sync_claim(boolean), public.pa_po_sync_finish(text,text,text),
                       public.pa_po_apply_events(jsonb,bigint), public.pa_po_apply_snapshot(jsonb) from public, anon, authenticated;
grant execute on function public.pa_po_sync_claim(boolean), public.pa_po_sync_finish(text,text,text),
                          public.pa_po_apply_events(jsonb,bigint), public.pa_po_apply_snapshot(jsonb) to service_role;
revoke all on function public.pa_po_sync_status() from public, anon;
grant execute on function public.pa_po_sync_status() to authenticated, service_role;
