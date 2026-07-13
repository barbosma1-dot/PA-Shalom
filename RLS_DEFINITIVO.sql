-- ==============================================================================
-- RLS_DEFINITIVO.sql - PA SHALOM (CONSOLIDADO E DEFINITIVO)
-- ==============================================================================
-- Este script define a estrutura final e robusta de Row Level Security (RLS)
-- para o PA Shalom, organizando o acesso conforme o papel do usuário:
--   - ADMIN (Acesso total)
--   - REGIONAL_COORDINATOR (Acesso filtrado por regional)
--   - MISSION_COORDINATOR (Acesso filtrado por missão)
--   - SECTOR_COORDINATOR (Acesso filtrado por setor e missão)
--   - USER / COORDENADOR RESPONSÁVEL (Acesso para visualização e autogestão)
-- ==============================================================================

-- 1. LIMPEZA SEGURA DE TODAS AS POLÍTICAS EXISTENTES
DO $$ 
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN (SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public') LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

-- 2. FUNÇÃO AUXILIAR DE ADMIN "MASTER"
CREATE OR REPLACE FUNCTION public.is_master_admin() RETURNS boolean AS $$
  BEGIN
    RETURN (auth.jwt() ->> 'email' = 'barbosma1@gmail.com');
  END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. HABILITAR RLS EM TODAS AS TABELAS DO PROJETO
DO $$ 
DECLARE
    t text;
    tables text[] := ARRAY[
        'users', 'missions', 'regionals', 'sectors', 'years', 'goals', 'actions', 'tasks', 'notifications', 'access_codes',
        'groups', 'repertoires', 'formation', 'profiles', 'categories', 'songs', 'songbooks', 'communities', 'community_invites'
    ];
BEGIN
    FOR t IN SELECT unnest(tables) LOOP
        BEGIN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXCEPTION WHEN undefined_table THEN
            CONTINUE;
        END;
    END LOOP;
END $$;

-- 4. POLÍTICAS DE ACESSO GERAL PARA ADMIN E LEITURA PÚBLICA
-- Para cada tabela, o Master Admin tem acesso irrestrito, e usuários autenticados podem ler por padrão.
DO $$ 
DECLARE
    t text;
    tables text[] := ARRAY[
        'users', 'missions', 'regionals', 'sectors', 'years', 'goals', 'actions', 'tasks', 'notifications', 'access_codes',
        'groups', 'repertoires', 'formation', 'profiles', 'categories', 'songs', 'songbooks', 'communities', 'community_invites'
    ];
BEGIN
    FOR t IN SELECT unnest(tables) LOOP
        BEGIN
            -- Política Admin: Acesso Total
            EXECUTE format('CREATE POLICY "Master_Admin_Full_%I" ON public.%I FOR ALL TO authenticated USING (is_master_admin() OR EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = ''admin'')) WITH CHECK (is_master_admin() OR EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = ''admin''))', t, t);
            
            -- Política de Leitura Pública por padrão para autenticados
            EXECUTE format('CREATE POLICY "Public_Read_%I" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
        EXCEPTION WHEN undefined_table THEN
            CONTINUE;
        END;
    END LOOP;
END $$;

-- 5. REGRAS E POLÍTICAS ESPECÍFICAS DE ESCRITA E EDIÇÃO (SOBREPOSIÇÃO)

-- 5.1 Tabela: USERS (Autogestão de Perfis)
DROP POLICY IF EXISTS "Users_Update_Own" ON public.users;
CREATE POLICY "Users_Update_Own" ON public.users 
FOR UPDATE TO authenticated 
USING (auth.uid() = id) 
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users_Insert_Own" ON public.users;
CREATE POLICY "Users_Insert_Own" ON public.users 
FOR INSERT TO authenticated 
WITH CHECK (auth.uid() = id);

-- 5.2 Tabela: NOTIFICATIONS (Privacidade)
DROP POLICY IF EXISTS "Public_Read_notifications" ON public.notifications;
DROP POLICY IF EXISTS "Notifications_Own_Read" ON public.notifications;
CREATE POLICY "Notifications_Own_Read" ON public.notifications 
FOR SELECT TO authenticated 
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Notifications_Own_Write" ON public.notifications;
CREATE POLICY "Notifications_Own_Write" ON public.notifications 
FOR ALL TO authenticated 
USING (user_id = auth.uid()) 
WITH CHECK (user_id = auth.uid());

-- 5.3 Tabela: MISSIONS (Coordenadores Regionais podem gerenciar Missões de sua regional)
DROP POLICY IF EXISTS "Regional_Coordinator_Manage_Missions" ON public.missions;
CREATE POLICY "Regional_Coordinator_Manage_Missions" ON public.missions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (role = 'admin' OR (role = 'regional_coordinator' AND (regional_id = public.missions.regional_id OR regional_id IS NULL)))
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (role = 'admin' OR (role = 'regional_coordinator' AND regional_id = public.missions.regional_id))
  )
);

-- 5.4 Tabela: SECTORS (Coordenadores Regionais podem gerenciar Setores)
DROP POLICY IF EXISTS "Regional_Coordinator_Manage_Sectors" ON public.sectors;
CREATE POLICY "Regional_Coordinator_Manage_Sectors" ON public.sectors
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (role = 'admin' OR role = 'regional_coordinator')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (role = 'admin' OR role = 'regional_coordinator')
  )
);

-- 5.5 Tabela: GOALS (Coordenadores Regionais e de Missão)
DROP POLICY IF EXISTS "Coordinators_Manage_Goals" ON public.goals;
CREATE POLICY "Coordinators_Manage_Goals" ON public.goals
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users u
    LEFT JOIN public.missions m ON m.id = public.goals.mission_id
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND (m.regional_id = u.regional_id OR m.id IS NULL)) OR
      (u.role = 'mission_coordinator' AND public.goals.mission_id = u.mission_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users u
    LEFT JOIN public.missions m ON m.id = public.goals.mission_id
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND m.regional_id = u.regional_id) OR
      (u.role = 'mission_coordinator' AND public.goals.mission_id = u.mission_id)
    )
  )
);

-- 5.6 Tabela: ACTIONS (Coordenadores Regionais, de Missão e de Setor)
DROP POLICY IF EXISTS "Coordinators_Manage_Actions" ON public.actions;
CREATE POLICY "Coordinators_Manage_Actions" ON public.actions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users u
    LEFT JOIN public.missions m ON m.id = public.actions.mission_id
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND (m.regional_id = u.regional_id OR m.id IS NULL)) OR
      (u.role = 'mission_coordinator' AND public.actions.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND public.actions.sector_id = u.sector_id AND public.actions.mission_id = u.mission_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users u
    LEFT JOIN public.missions m ON m.id = public.actions.mission_id
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND m.regional_id = u.regional_id) OR
      (u.role = 'mission_coordinator' AND public.actions.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND public.actions.sector_id = u.sector_id AND public.actions.mission_id = u.mission_id)
    )
  )
);

-- 5.7 Tabela: TASKS (Coordenadores Regionais, de Missão e de Setor)
DROP POLICY IF EXISTS "Coordinators_Manage_Tasks" ON public.tasks;
CREATE POLICY "Coordinators_Manage_Tasks" ON public.tasks
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.actions a
    JOIN public.users u ON u.id = auth.uid()
    LEFT JOIN public.missions m ON m.id = a.mission_id
    WHERE a.id = public.tasks.action_id
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND (m.regional_id = u.regional_id OR m.id IS NULL)) OR
      (u.role = 'mission_coordinator' AND a.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND a.sector_id = u.sector_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.actions a
    JOIN public.users u ON u.id = auth.uid()
    LEFT JOIN public.missions m ON m.id = a.mission_id
    WHERE a.id = public.tasks.action_id
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND m.regional_id = u.regional_id) OR
      (u.role = 'mission_coordinator' AND a.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND a.sector_id = u.sector_id)
    )
  )
);

-- 6. ATUALIZAÇÕES ADICIONAIS DE SEGURANÇA E PROMOÇÃO DE ADMINS MASTER
UPDATE public.users SET role = 'admin' WHERE email = 'barbosma1@gmail.com';
UPDATE public.users SET role = 'user' WHERE email = 'barbosma4@gmail.com';

-- 7. RECARREGAR O CACHE DO POSTGREST PARA RECONHECIMENTO IMEDIATO DAS POLÍTICAS
NOTIFY pgrst, 'reload schema';
