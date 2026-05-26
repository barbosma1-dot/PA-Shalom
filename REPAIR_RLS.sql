-- REPARO FINAL DE RLS PARA REGIONAIS E MISSÕES
-- Copie e cole este código no SQL Editor do seu Dashboard do Supabase

-- 1. Regionais: Permitir que todos os usuários autenticados criem e gerenciem
DROP POLICY IF EXISTS "Permitir tudo para autenticados" ON public.regionals;
DROP POLICY IF EXISTS "Permitir Tudo Autenticados" ON public.regionals;
ALTER TABLE public.regionals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir tudo para autenticados" ON public.regionals
FOR ALL USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 2. Missões: Garantir que usuários autenticados possam criar missões
DROP POLICY IF EXISTS "Permitir tudo para autenticados" ON public.missions;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir tudo para autenticados" ON public.missions
FOR ALL USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 3. Configurar Administrador Principal
UPDATE public.users SET role = 'admin' WHERE email = 'barbosma1@gmail.com';

-- 4. Verificar se a tabela de usuários permite inserção para novos cadastros
DROP POLICY IF EXISTS "Permitir inserção por usuários autenticados" ON public.users;
CREATE POLICY "Permitir inserção por usuários autenticados" ON public.users
FOR INSERT WITH CHECK (auth.role() = 'authenticated');
