-- ==========================================
-- SCRIPT DE AJUSTE DE SCHEMA: TABELA GOALS
-- ==========================================
-- Este script adiciona a coluna 'current_value' que está faltando 
-- na tabela 'goals' e sincroniza o cache do postgREST.

-- 1. ADIÇÃO DA COLUNA FALTANTE
ALTER TABLE public.goals 
ADD COLUMN IF NOT EXISTS current_value text DEFAULT '0';

-- 2. GARANTIR OUTRAS COLUNAS ÚTEIS (Prevenção)
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS base_value text DEFAULT '0';
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS target_value text DEFAULT '0';
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS responsible_name text;

-- Sincronização ACTIONS
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS goal_title text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Sincronização TASKS
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Tabela USERS
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS auth_id uuid;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS sector_limits jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_mission_responsible boolean DEFAULT false;

-- 3. NOTIFICAR O SUPABASE PARA RECARREGAR O SCHEMA
-- Isso limpa o cache do PostgREST e reconhece a nova coluna imediatamente
NOTIFY pgrst, 'reload schema';

-- ==========================================
-- FIM DO SCRIPT
-- ==========================================
