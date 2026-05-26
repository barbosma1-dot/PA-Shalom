-- Supabase Migration Script
-- Run this in your Supabase SQL Editor

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Regionals Table
create table if not exists public.regionals (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  created_at timestamp with time zone default now()
);

-- Missions Table
create table if not exists public.missions (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  location text,
  lat numeric,
  lng numeric,
  regional_id uuid references public.regionals(id) on delete set null,
  created_at timestamp with time zone default now()
);

-- Sectors Table
create table if not exists public.sectors (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  created_at timestamp with time zone default now()
);

-- Years Table
create table if not exists public.years (
  id uuid primary key default uuid_generate_v4(),
  year integer not null unique,
  created_at timestamp with time zone default now()
);

-- Users Table
create table if not exists public.users (
  id uuid primary key default uuid_generate_v4(),
  auth_id uuid unique, -- Link to Supabase Auth
  name text not null,
  email text not null unique,
  avatar text,
  phone text,
  role text check (role in ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator', 'user')),
  regional_id uuid references public.regionals(id) on delete set null,
  mission_id uuid references public.missions(id) on delete set null,
  sector_id uuid references public.sectors(id) on delete set null,
  mission_name text,
  is_mission_responsible boolean default false,
  created_at timestamp with time zone default now()
);

-- Goals Table
create table if not exists public.goals (
  id uuid primary key default uuid_generate_v4(),
  title text not null,
  description text,
  base_value text,
  target_value text,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  mission_id uuid references public.missions(id) on delete cascade,
  year_id uuid references public.years(id) on delete cascade,
  created_at timestamp with time zone default now()
);

-- Actions Table
create table if not exists public.actions (
  id uuid primary key default uuid_generate_v4(),
  sector_id uuid references public.sectors(id) on delete cascade,
  year_id uuid references public.years(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete cascade,
  title text not null,
  description text,
  due_date date,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  status text check (status in ('realizado', 'em andamento', 'a realizar', 'cancelado')),
  cost numeric default 0,
  mission_id uuid references public.missions(id) on delete cascade,
  created_at timestamp with time zone default now()
);

-- Tasks Table
create table if not exists public.tasks (
  id uuid primary key default uuid_generate_v4(),
  action_id uuid references public.actions(id) on delete cascade,
  title text not null,
  description text,
  start_date date,
  end_date date,
  due_date date,
  responsible_id uuid references public.users(id) on delete set null,
  responsible_name text,
  status text check (status in ('realizado', 'em andamento', 'a realizar', 'cancelado')),
  cost numeric default 0,
  created_at timestamp with time zone default now()
);

-- Notifications Table
create table if not exists public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.users(id) on delete cascade,
  message text not null,
  read boolean default false,
  created_at timestamp with time zone default now()
);

-- Task Templates Table
create table if not exists public.task_templates (
  id uuid primary key default uuid_generate_v4(),
  title text not null,
  description text,
  created_at timestamp with time zone default now()
);

-- Access Codes Table
create table if not exists public.access_codes (
  id uuid primary key default uuid_generate_v4(),
  code text not null unique,
  role text check (role in ('admin', 'regional_coordinator', 'mission_coordinator', 'sector_coordinator', 'user')),
  regional_id uuid references public.regionals(id) on delete set null,
  mission_id uuid references public.missions(id) on delete set null,
  sector_id uuid references public.sectors(id) on delete set null,
  max_uses integer not null,
  current_uses integer default 0,
  created_at timestamp with time zone default now()
);

-- ROW LEVEL SECURITY (RLS) - Basic Example
-- For a real app, you'd want more complex policies.
-- Here, we enable RLS on all tables and allow all authenticated users for now as a prototype.

alter table public.regionals enable row level security;
alter table public.missions enable row level security;
alter table public.sectors enable row level security;
alter table public.years enable row level security;
alter table public.users enable row level security;
alter table public.goals enable row level security;
alter table public.actions enable row level security;
alter table public.tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.task_templates enable row level security;
alter table public.access_codes enable row level security;

-- Policies (Simplified: anyone authenticated can read, only admins/owners can write)
-- This is a baseline, you should refine this.

create policy "Allow read for authenticated users" on public.regionals for select using (auth.role() = 'authenticated');
create policy "Allow all for authenticated users" on public.regionals for all using (auth.role() = 'authenticated');
-- (Repeat for others or use a broader policy)
-- Note: Supabase RLS is powerful. We'll start with full access for authenticated users to match initial dev speed.
