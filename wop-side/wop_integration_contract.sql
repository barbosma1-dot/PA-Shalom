-- Contrato de integração PA -> Wop (SOMENTE LEITURA). Rodar no Supabase do WOP.
-- Já aplicado no projeto Wop (dehuvsqbuatoobycpjst). A chave de integração só existe em texto
-- no Cloudflare Pages do PA (WOP_INTEGRATION_KEY); no Wop fica apenas o hash SHA-256.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.integration_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.integration_keys enable row level security;  -- sem policies: ninguém lê pela API

-- Para criar uma chave: gere 48 hex (openssl rand -hex 24) e grave SÓ o hash:
--   insert into public.integration_keys(name, key_hash)
--   values ('PA Shalom (leitura)', encode(extensions.digest('<CHAVE>', 'sha256'), 'hex'));

create or replace function public.wop_integration_check(p_key text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select p_key is not null and length(p_key) >= 32 and exists (
    select 1 from public.integration_keys k
    where k.active and k.key_hash = encode(digest(p_key, 'sha256'), 'hex')
  );
$$;

create or replace function public.wop_integration_members(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.wop_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id,
             'name', coalesce(nullif(p.display_name, ''), split_part(p.email, '@', 1)),
             'email', lower(p.email),
             'role', p.role,
             'mission_id', p.mission_id,
             'mission_name', m.name
           ) order by coalesce(p.display_name, p.email)), '[]'::jsonb)
    from public.profiles p
    left join public.missions m on m.id = p.mission_id
    where p.email is not null
  );
end;
$$;

create or replace function public.wop_integration_indicators(p_key text, p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not public.wop_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.mission_name), '[]'::jsonb)
    from (
      select
        m.id   as mission_id,
        m.name as mission_name,
        (select count(*) from public.members x where x.mission_id = m.id) as members_total,
        (select count(*) from public.members x
          where x.mission_id = m.id
            and coalesce(x.status, '') not in ('desligado', 'evadido')) as members_active,
        coalesce((select jsonb_object_agg(s, c) from (
            select coalesce(x.status, 'sem status') s, count(*) c
            from public.members x where x.mission_id = m.id group by 1) t), '{}'::jsonb) as by_status,
        coalesce((select jsonb_object_agg(s, c) from (
            select coalesce(x.type, 'sem tipo') s, count(*) c
            from public.members x where x.mission_id = m.id group by 1) t), '{}'::jsonb) as by_type,
        (select count(*) from public.meetings g
          where g.mission_id = m.id
            and g.date >= now() - make_interval(days => v_days)) as meetings,
        (select round(avg(q.r)::numeric, 3) from (
            select least(
                     jsonb_array_length(coalesce(g.attendance, '[]'::jsonb))::numeric
                     / nullif((select count(*) from public.members x
                                where x.group_id = g.group_id
                                  and coalesce(x.status, '') not in ('desligado', 'evadido')), 0),
                     1) as r
            from public.meetings g
            where g.mission_id = m.id
              and g.date >= now() - make_interval(days => v_days)
          ) q where q.r is not null) as attendance_rate,
        v_days as window_days
      from public.missions m
    ) r
  );
end;
$$;

-- A API (anon key) chama as duas funções de dados; o check fica interno.
revoke all on function public.wop_integration_check(text) from public, anon, authenticated;
grant execute on function public.wop_integration_members(text) to anon, authenticated;
grant execute on function public.wop_integration_indicators(text, integer) to anon, authenticated;
