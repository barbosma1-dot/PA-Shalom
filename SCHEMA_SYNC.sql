-- SINCRONIZAÇÃO DE COLUNAS FALTANTES - PA SHALOM
-- Execute este script no SQL Editor do Supabase para garantir que todas as tabelas tenham as colunas necessárias

-- Tabela GOALS
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS responsible_name text;

-- Tabela ACTIONS
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS responsible_name text; -- Ops, já acima, mas vamos garantir nas outras
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS goal_title text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Tabela TASKS
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS checklist jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS start_date timestamp with time zone;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS end_date timestamp with time zone;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Tabela USERS
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS auth_id uuid;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS mission_name text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS sector_name text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS sector_limits jsonb DEFAULT '{}'::jsonb;

-- Recarrega o cache para o Supabase reconhecer as novas colunas imediatamente
NOTIFY pgrst, 'reload schema';
