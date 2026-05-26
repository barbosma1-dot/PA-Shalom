-- REPARO TOTAL DE PERMISSÕES (RLS) - PA SHALOM
-- Execute este script no SQL Editor do Supabase para liberar todas as operações

DO $$ 
DECLARE
    t text;
    tables text[] := ARRAY['regionals', 'missions', 'sectors', 'users', 'years', 'goals', 'actions', 'tasks', 'task_templates', 'notifications', 'access_codes'];
BEGIN
    FOR i IN 1 .. array_upper(tables, 1) LOOP
        t := tables[i];
        
        -- Remove políticas que possam estar duplicadas ou conflitando
        EXECUTE format('DROP POLICY IF EXISTS "Permitir Tudo Autenticados" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Auth_Select" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Auth_All" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Permitir leitura para usuários autenticados" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Permitir gravação para usuários autenticados" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Permitir leitura para todos" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Permitir inserção no cadastro" ON public.%I', t);
        EXECUTE format('DROP POLICY IF EXISTS "Permitir atualização própria" ON public.%I', t);
        
        -- Habilita RLS caso não esteja (apenas por garantia)
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        
        -- Cria uma política universal simples: usuários autenticados podem fazer TUDO
        -- Nota: Isso é ideal para o estágio de desenvolvimento/MVP para evitar bloqueios constantes
        EXECUTE format('CREATE POLICY "Permitir Tudo Autenticados" ON public.%I FOR ALL USING (auth.role() = ''authenticated'') WITH CHECK (auth.role() = ''authenticated'')', t);
    END LOOP;
END $$;

-- Política especial para a tabela users para permitir o cadastro inicial (Insert)
-- Isso permite que o auth.signUp() funcione corretamente gravando na tabela public.users
DROP POLICY IF EXISTS "Permitir Tudo Autenticados" ON public.users;
CREATE POLICY "Permitir Tudo Autenticados" ON public.users FOR ALL USING (true) WITH CHECK (true);

-- Recarrega o cache do PostgREST
NOTIFY pgrst, 'reload schema';
