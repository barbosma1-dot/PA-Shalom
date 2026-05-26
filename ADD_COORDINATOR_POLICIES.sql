-- PA SHALOM - FIX COORDINATOR RLS
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql

-- 1. Actions Policies
DROP POLICY IF EXISTS "Coordinators_Manage_Actions" ON public.actions;
CREATE POLICY "Coordinators_Manage_Actions" ON public.actions
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (
      role = 'admin' OR 
      (role = 'mission_coordinator' AND mission_id = public.actions.mission_id) OR
      (role = 'sector_coordinator' AND sector_id = public.actions.sector_id AND mission_id = public.actions.mission_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.users 
    WHERE id = auth.uid() 
    AND (
      role = 'admin' OR 
      (role = 'mission_coordinator' AND (mission_id = public.actions.mission_id OR mission_id IS NULL)) OR
      (role = 'sector_coordinator' AND sector_id = public.actions.sector_id AND mission_id = public.actions.mission_id)
    )
  )
);

-- 2. Tasks Policies
DROP POLICY IF EXISTS "Coordinators_Manage_Tasks" ON public.tasks;
CREATE POLICY "Coordinators_Manage_Tasks" ON public.tasks
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.actions a
    JOIN public.users u ON u.id = auth.uid()
    WHERE a.id = public.tasks.action_id
    AND (
      u.role = 'admin' OR 
      (u.role = 'mission_coordinator' AND a.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND a.sector_id = u.sector_id)
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.actions a
    JOIN public.users u ON u.id = auth.uid()
    WHERE a.id = public.tasks.action_id
    AND (
      u.role = 'admin' OR 
      (u.role = 'mission_coordinator' AND a.mission_id = u.mission_id) OR
      (u.role = 'sector_coordinator' AND a.sector_id = u.sector_id)
    )
  )
);

-- 3. Restore basic reading if missing
DROP POLICY IF EXISTS "Public_Read_actions" ON public.actions;
CREATE POLICY "Public_Read_actions" ON public.actions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Public_Read_tasks" ON public.tasks;
CREATE POLICY "Public_Read_tasks" ON public.tasks FOR SELECT TO authenticated USING (true);
