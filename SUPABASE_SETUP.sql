-- PA SHALOM - SUPABASE SETUP SCRIPT
-- Copy and paste this into your Supabase SQL Editor (https://supabase.com/dashboard/project/_/sql)

-- 1. Create Tables
create table if not exists public.regionals (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists public.missions (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  regional_id uuid references public.regionals(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists public.sectors (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists public.users (
  id uuid primary key, -- Use the Supabase Auth ID
  auth_id uuid unique,
  name text not null,
  email text unique not null,
  role text default 'user',
  mission_id uuid references public.missions(id) on delete set null,
  regional_id uuid references public.regionals(id) on delete set null,
  sector_id uuid references public.sectors(id) on delete set null,
  is_mission_responsible boolean default false,
  avatar text,
  sector_limits jsonb,
  created_at timestamptz default now()
);

create table if not exists public.years (
  id uuid default gen_random_uuid() primary key,
  year text not null unique,
  created_at timestamptz default now()
);

create table if not exists public.goals (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  description text,
  base_value text,
  target_value text,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  mission_id uuid references public.missions(id) on delete cascade,
  year_id uuid references public.years(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.actions (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  description text,
  goal_id uuid references public.goals(id) on delete cascade,
  due_date date,
  sector_id uuid references public.sectors(id) on delete set null,
  year_id uuid references public.years(id) on delete cascade,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  status text default 'a realizar',
  mission_id uuid references public.missions(id) on delete cascade,
  cost numeric default 0,
  created_at timestamptz default now()
);

create table if not exists public.tasks (
  id uuid default gen_random_uuid() primary key,
  action_id uuid references public.actions(id) on delete cascade,
  title text not null,
  description text,
  status text default 'a realizar',
  responsible_id uuid references public.users(id) on delete set null,
  due_date date,
  checklist jsonb default '[]'::jsonb,
  cost numeric default 0,
  created_at timestamptz default now()
);

create table if not exists public.task_templates (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  description text,
  sector_id uuid references public.sectors(id) on delete set null,
  base_cost numeric default 0,
  checklist jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.notifications (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.users(id) on delete cascade,
  title text not null,
  message text,
  type text default 'info',
  read boolean default false,
  related_action_id uuid references public.actions(id) on delete cascade,
  created_at timestamptz default now()
);

create table if not exists public.access_codes (
  id uuid default gen_random_uuid() primary key,
  code text unique not null,
  role text not null,
  mission_id uuid references public.missions(id),
  regional_id uuid references public.regionals(id),
  sector_id uuid references public.sectors(id),
  max_uses int default 10,
  current_uses int default 0,
  created_at timestamptz default now()
);

-- 2. Enable Row Level Security (RLS)
alter table public.regionals enable row level security;
alter table public.missions enable row level security;
alter table public.sectors enable row level security;
alter table public.users enable row level security;
alter table public.years enable row level security;
alter table public.goals enable row level security;
alter table public.actions enable row level security;
alter table public.tasks enable row level security;
alter table public.task_templates enable row level security;
alter table public.notifications enable row level security;
alter table public.access_codes enable row level security;

-- 3. Create Basic Policies (Allow Authenticated Users to Read/Write for MVP)
-- In a production app, you would refine these to specific roles/user_ids.

create policy "Permitir leitura para usuários autenticados" on public.regionals for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.regionals for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.missions for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.missions for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.sectors for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.sectors for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.users for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para o próprio usuário ou admin" on public.users for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.years for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.years for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.goals for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.goals for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.actions for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.actions for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.tasks for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.tasks for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.task_templates for select using (auth.role() = 'authenticated');
create policy "Permitir gravação para usuários autenticados" on public.task_templates for all using (auth.role() = 'authenticated');

create policy "Permitir leitura para usuários autenticados" on public.notifications for select using (auth.uid() = user_id);
create policy "Permitir gravação para notificações próprias" on public.notifications for all using (auth.uid() = user_id);

create policy "Permitir leitura de códigos de acesso para autenticados" on public.access_codes for select using (auth.role() = 'authenticated');
create policy "Permitir gravação de códigos para autenticados" on public.access_codes for all using (auth.role() = 'authenticated');
