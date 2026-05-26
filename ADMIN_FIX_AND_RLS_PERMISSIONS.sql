-- SQL FOR FIXING ADMIN PERMISSIONS AND RLS ERRORS
-- EXECUTE THIS IN THE SUPABASE SQL EDITOR

-- 1. FIXING MISSION CREATION FOR REGIONAL COORDINATORS
DROP POLICY IF EXISTS "Regional_Coordinator_Manage_Missions" ON public.missions;
CREATE POLICY "Regional_Coordinator_Manage_Missions" ON public.missions
FOR ALL TO authenticated
USING (
  (SELECT role FROM public.users WHERE id = auth.uid()) = 'admin' OR 
  (
    (SELECT role FROM public.users WHERE id = auth.uid()) = 'regional_coordinator' AND 
    (regional_id IS NULL OR regional_id = (SELECT regional_id FROM public.users WHERE id = auth.uid()))
  )
)
WITH CHECK (
  (SELECT role FROM public.users WHERE id = auth.uid()) = 'admin' OR 
  (
    (SELECT role FROM public.users WHERE id = auth.uid()) = 'regional_coordinator' AND 
    regional_id = (SELECT regional_id FROM public.users WHERE id = auth.uid())
  )
);

-- 2. FIXING ACTION CREATION FOR COORDINATORS
DROP POLICY IF EXISTS "Coordinators_Manage_Actions" ON public.actions;
CREATE POLICY "Coordinators_Manage_Actions" ON public.actions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND (
        EXISTS (SELECT 1 FROM public.missions m WHERE m.id = public.actions.mission_id AND m.regional_id = u.regional_id)
        OR public.actions.mission_id IS NULL
      )) OR
      (u.role = 'mission_coordinator' AND (public.actions.mission_id = u.mission_id OR public.actions.mission_id IS NULL)) OR
      (u.role = 'sector_coordinator' AND public.actions.sector_id = u.sector_id AND public.actions.mission_id = u.mission_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() 
    AND (
      u.role = 'admin' OR 
      (u.role = 'regional_coordinator' AND (
        EXISTS (SELECT 1 FROM public.missions m WHERE m.id = public.actions.mission_id AND m.regional_id = u.regional_id)
        OR public.actions.mission_id IS NULL
      )) OR
      (u.role = 'mission_coordinator' AND (public.actions.mission_id = u.mission_id OR public.actions.mission_id IS NULL)) OR
      (u.role = 'sector_coordinator' AND public.actions.sector_id = u.sector_id AND public.actions.mission_id = u.mission_id)
    )
  )
);

-- 3. FIXING MISSION VISIBILITY FOR COORDINATORS
-- Ensure coordinators as responsibles can see their missions
DROP POLICY IF EXISTS "Missions_Read_All" ON public.missions;
CREATE POLICY "Missions_Read_All" ON public.missions
FOR SELECT TO authenticated
USING (true); -- Usually missions should be readable by all authenticated users in this app

-- 4. FIXING GOAL VISIBILITY
DROP POLICY IF EXISTS "Goals_Read_All" ON public.goals;
CREATE POLICY "Goals_Read_All" ON public.goals
FOR SELECT TO authenticated
USING (true);

-- 5. RELOAD POSTGREST SCHEMA
NOTIFY pgrst, 'reload schema';
