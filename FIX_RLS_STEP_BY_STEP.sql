-- ==========================================
-- SCRIPT DE REPARO DEFINITIVO DE RLS (SUPABASE)
-- ==========================================
-- Se você está recebendo o erro "new row violates row-level security policy",
-- execute este script no SQL Editor do seu projeto Supabase.

-- 1. LIMPEZA TOTAL (OPCIONAL MAS RECOMENDADA)
-- Desativa e reativa o RLS para garantir um estado limpo
ALTER TABLE public.regionals DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;

ALTER TABLE public.regionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- 2. REMOÇÃO DE POLÍTICAS ANTIGAS
DROP POLICY IF EXISTS "Permitir tudo para autenticados" ON public.regionals;
DROP POLICY IF EXISTS "Permitir Tudo Autenticados" ON public.regionals;
DROP POLICY IF EXISTS "Permitir tudo" ON public.regionals;
DROP POLICY IF EXISTS "Users can insert regionals" ON public.regionals;

DROP POLICY IF EXISTS "Permitir tudo para autenticados" ON public.missions;
DROP POLICY IF EXISTS "Permitir tudo" ON public.missions;
DROP POLICY IF EXISTS "Users can insert missions" ON public.missions;

DROP POLICY IF EXISTS "Permitir inserção por usuários autenticados" ON public.users;
DROP POLICY IF EXISTS "Permitir tudo para o próprio usuário" ON public.users;

-- 3. CRIAÇÃO DE POLÍTICAS ROBUSTAS (BYPASS PARA TESTES)
-- Estas políticas permitem qualquer operação para usuários autenticados.
-- Em produção, você pode querer restringir quem pode criar regionais.

-- Políticas para REGIONAIS
CREATE POLICY "Permissao_Total_Regionais" ON public.regionals
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- Políticas para MISSÕES
CREATE POLICY "Permissao_Total_Missoes" ON public.missions
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- Políticas para USERS (Perfis)
CREATE POLICY "Permissao_Total_Users" ON public.users
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- 4. CONFIGURAÇÃO DE ADMIN (Obrigatório)
-- Garante que seu e-mail tenha papel de admin na tabela pública
INSERT INTO public.users (id, email, name, role)
SELECT auth.uid(), auth.email(), 'Administrador Principal', 'admin'
FROM auth.users
WHERE auth.email() = 'barbosma1@gmail.com'
ON CONFLICT (email) DO UPDATE SET role = 'admin';

-- 5. VERIFICAÇÃO DE PERMISSÕES ADICIONAIS
-- Garante que o schema public seja acessível aos roles padrão
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated;

-- ==========================================
-- FIM DO SCRIPT
-- ==========================================
