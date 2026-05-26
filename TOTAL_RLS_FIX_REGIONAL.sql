-- TOTAL RLS FIX FOR REGIONAL AND MISSION COORDINATORS
-- PA SHALOM - EXECUTE IN SUPABASE SQL EDITOR

-- 1. POLICIES FOR MISSIONS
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

-- 2. POLICIES FOR GOALS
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

-- 3. POLICIES FOR ACTIONS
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

-- 4. POLICIES FOR TASKS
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

-- 5. RELOAD SCHEMA
NOTIFY pgrst, 'reload schema';
