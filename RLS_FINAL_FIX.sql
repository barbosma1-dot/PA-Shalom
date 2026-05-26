-- ==============================================================
-- RLS_FINAL_FIX.sql - PA SHALOM
-- Sincronização de Políticas de Segurança (RLS) para o Schema Real
-- ==============================================================

-- 1. LIMPEZA SEGURA DE POLÍTICAS EXISTENTES
DO $$ 
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN (SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public') LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

-- 2. FUNÇÃO DE ADMIN "MASTER"
-- Garante acesso total baseado no e-mail do token JWT
CREATE OR REPLACE FUNCTION public.is_master_admin() RETURNS boolean AS $$
  BEGIN
    RETURN (auth.jwt() ->> 'email' = 'barbosma1@gmail.com');
  END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. APLICAÇÃO DE RLS NAS TABELAS REAIS DO PROJETO
DO $$ 
DECLARE
    t text;
    -- Tabelas reais do projeto PA Shalom + Tabelas em estado CRITICAL
    tables text[] := ARRAY[
        'users', 'missions', 'regionals', 'sectors', 'years', 'goals', 'actions', 'tasks', 'notifications', 'access_codes',
        'groups', 'repertoires', 'formation', 'profiles', 'categories', 'songs', 'songbooks', 'communities', 'community_invites'
    ];
BEGIN
    FOR t IN SELECT unnest(tables) LOOP
        -- Habilitar RLS se a tabela existir
        BEGIN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
            
            -- Política Master: Admin total
            EXECUTE format('CREATE POLICY "Master_Admin_Full_%I" ON public.%I FOR ALL TO authenticated USING (is_master_admin()) WITH CHECK (is_master_admin())', t, t);
            
            -- Política de Leitura Pública: Todos autorizados veem os dados
            EXECUTE format('CREATE POLICY "Public_Read_%I" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
        EXCEPTION WHEN undefined_table THEN
            CONTINUE;
        END;
    END LOOP;
END $$;

-- 4. POLÍTICAS ESPECÍFICAS PARA EDIÇÃO DE PERFIL
-- Permite que usuários editem seus próprios perfis
CREATE POLICY "Users_Update_Own" ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
-- Permite inserção do próprio perfil durante o cadastro
CREATE POLICY "Users_Insert_Own" ON public.users FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

-- 5. POLÍTICAS PARA NOTIFICAÇÕES
-- Usuários só veem suas próprias notificações (Sobrescrevendo a de leitura pública se necessário)
DROP POLICY "Public_Read_notifications" ON public.notifications;
CREATE POLICY "Notifications_Own_Read" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 6. GARANTIR STATUS DE ADMIN NO BANCO PARA OS EMAILS MASTER
UPDATE public.users SET role = 'admin' WHERE email = 'barbosma1@gmail.com';
UPDATE public.users SET role = 'user' WHERE email = 'barbosma4@gmail.com';

-- 7. RECARREGAR CACHE DO POSTGREST
NOTIFY pgrst, 'reload schema';

-- ==============================================================
-- FIM DO SCRIPT
-- ==============================================================
