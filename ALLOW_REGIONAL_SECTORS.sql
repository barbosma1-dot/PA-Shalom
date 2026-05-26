-- ALLOW REGIONAL COORDINATORS TO MANAGE SECTORS
-- EXECUTE IN SUPABASE SQL EDITOR

-- Enable Regional Coordinators to create sectors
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

-- Ensure they can see the sectors too (usually already covered by a read all policy)
DROP POLICY IF EXISTS "Sectors_Read_All" ON public.sectors;
CREATE POLICY "Sectors_Read_All" ON public.sectors
FOR SELECT TO authenticated
USING (true);

NOTIFY pgrst, 'reload schema';
