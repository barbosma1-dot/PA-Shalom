-- ==============================================================
-- REPAIR_DATABASE.sql - PA SHALOM
-- Correção Completa: Schema (current_value) + Segurança (RLS)
-- ==============================================================

-- PARTE 1: CORREÇÃO DE SCHEMA (COLUNAS FALTANTES)
-- Isso resolve o erro "Could not find the 'current_value' column"

-- Tabela GOALS
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS current_value text DEFAULT '0';
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS base_value text DEFAULT '0';
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS target_value text DEFAULT '0';
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS responsible_name text;

-- Tabela ACTIONS
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS goal_title text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.actions ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Tabela TASKS
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS responsible_name text;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id);

-- Tabela USERS
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS auth_id uuid;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS sector_limits jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_mission_responsible boolean DEFAULT false;


-- PARTE 2: CORREÇÃO DE SEGURANÇA (RLS)
-- Limpa e redefine todas as permissões para o ambiente real

-- 2.1 Limpar políticas antigas
DO $$ 
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN (SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public') LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

-- 2.2 Função de Admin Master (barbosma1)
CREATE OR REPLACE FUNCTION public.is_master_admin() RETURNS boolean AS $$
  BEGIN
    RETURN (auth.jwt() ->> 'email' = 'barbosma1@gmail.com');
  END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2.3 Aplicar RLS em todas as tabelas (PA Shalom + Critical Tables)
DO $$ 
DECLARE
    t text;
    tables text[] := ARRAY[
        'users', 'missions', 'regionals', 'sectors', 'years', 'goals', 'actions', 'tasks', 'notifications', 'access_codes',
        'groups', 'repertoires', 'formation', 'profiles', 'categories', 'songs', 'songbooks', 'communities', 'community_invites'
    ];
BEGIN
    FOR t IN SELECT unnest(tables) LOOP
        -- Habilitar RLS se a tabela existir
        BEGIN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
            
            -- Política Admin: Acesso Total
            EXECUTE format('CREATE POLICY "Admin_Full_%I" ON public.%I FOR ALL TO authenticated USING (is_master_admin()) WITH CHECK (is_master_admin())', t, t);
            
            -- Política Leitura: Todos os usuários veem os dados
            EXECUTE format('CREATE POLICY "Read_All_%I" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
        EXCEPTION WHEN undefined_table THEN
            CONTINUE;
        END;
    END LOOP;
END $$;

-- 2.4 Políticas de Autogestão de Usuário
CREATE POLICY "Users_Self_Update" ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Users_Self_Insert" ON public.users FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

-- 2.5 Privacidade de Notificações
DROP POLICY IF EXISTS "Read_All_notifications" ON public.notifications;
CREATE POLICY "Notifications_Private_Read" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());


-- PARTE 3: SINCRONIZAÇÃO FINAL
-- Promover admins e recarregar sistema
UPDATE public.users SET role = 'admin' WHERE email = 'barbosma1@gmail.com';
UPDATE public.users SET role = 'user' WHERE email = 'barbosma4@gmail.com';

-- Força o PostgREST a recarregar o schema e reconhecer 'current_value' agora mesmo
NOTIFY pgrst, 'reload schema';

-- ==============================================================
-- FIM DO REPARO
-- ==============================================================
