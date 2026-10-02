-- =====================================================================
-- PA SHALOM — SCHEMA BASE (Tarefa 02)
-- Substitui o SUPABASE_SETUP.sql antigo E o migration_supabase.sql
-- (apague o migration_supabase.sql do repositório).
--
-- Espelha o banco real (projeto PA). Idempotente, não apaga dados.
-- NÃO cria policies: o acesso é definido por migration_task01_rls.sql.
--
-- Ordem em um banco novo:
--   1. SUPABASE_SETUP.sql          (este arquivo)
--   2. migration_task01_rls.sql    (RLS, funções pa_*, triggers de guarda)
--   3. migration_task02_schema.sql (normalização, FKs, índices)
-- Em um banco que já existe, este arquivo não altera nada.
-- =====================================================================

create table if not exists public.regionals (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz default now()
);

create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  lat double precision,
  lng double precision,
  regional_id uuid references public.regionals(id) on delete set null,
  created_at timestamptz default now(),
  unique (name, regional_id)
);

create table if not exists public.sectors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz default now()
);

create table if not exists public.years (
  id uuid primary key default gen_random_uuid(),
  year integer not null unique,
  created_at timestamptz default now()
);

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique,
  name text not null,
  email text not null unique,
  avatar text,
  phone text,
  role text check (role in ('admin','regional_coordinator','mission_coordinator','sector_coordinator','user')),
  regional_id uuid references public.regionals(id) on delete set null,
  mission_id uuid references public.missions(id) on delete set null,
  sector_id uuid references public.sectors(id) on delete set null,
  is_mission_responsible boolean default false,
  sector_limits jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  base_value text,
  target_value text,
  current_value text default '0',
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  mission_id uuid references public.missions(id) on delete cascade,
  year_id uuid references public.years(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.actions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_date timestamptz not null,
  status text default 'a realizar'
    check (status in ('realizado','fazendo','a realizar','cancelado','impedido')),
  cost numeric default 0,
  sector_id uuid references public.sectors(id),
  year_id uuid references public.years(id),
  goal_id uuid references public.goals(id) on delete cascade,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  goal_title text,
  mission_id uuid references public.missions(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  action_id uuid references public.actions(id) on delete cascade,
  title text not null,
  description text,
  start_date timestamptz,
  end_date timestamptz,
  due_date timestamptz,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  status text default 'a realizar'
    check (status in ('realizado','fazendo','a realizar','cancelado','impedido')),
  cost numeric default 0,
  checklist jsonb default '[]'::jsonb,
  mission_id uuid references public.missions(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists public.task_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  created_at timestamptz default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  title text,
  message text not null,
  type text default 'info',
  read boolean default false,
  related_action_id uuid references public.actions(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  role text not null
    check (role in ('admin','regional_coordinator','mission_coordinator','sector_coordinator','user')),
  regional_id uuid references public.regionals(id) on delete cascade,
  mission_id uuid references public.missions(id) on delete cascade,
  sector_id uuid references public.sectors(id) on delete cascade,
  max_uses integer not null default 1,
  current_uses integer not null default 0,
  created_at timestamptz default now(),
  constraint access_codes_uses_check check (max_uses >= 1 and current_uses >= 0)
);

-- RLS ligada em tudo; as policies vêm só do migration_task01_rls.sql
alter table public.regionals      enable row level security;
alter table public.missions       enable row level security;
alter table public.sectors        enable row level security;
alter table public.years          enable row level security;
alter table public.users          enable row level security;
alter table public.goals          enable row level security;
alter table public.actions        enable row level security;
alter table public.tasks          enable row level security;
alter table public.task_templates enable row level security;
alter table public.notifications  enable row level security;
alter table public.access_codes   enable row level security;
