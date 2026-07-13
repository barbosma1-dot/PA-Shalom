import { getAdminSupabase, jsonResponse, Env } from "../admin/_shared";

export const onRequestOptions: PagesFunction<Env> = async () => {
  return jsonResponse(null, 204);
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  // 1. Authenticate with Service Role Key
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return jsonResponse({ error: "No authorization header" }, 401);
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return jsonResponse({ error: "Invalid authorization header format" }, 401);
  }

  const token = parts[1];
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    return jsonResponse({ error: "Server environment is not configured (missing SUPABASE_SERVICE_ROLE_KEY)" }, 500);
  }

  if (token !== serviceRoleKey) {
    return jsonResponse({ error: "Unauthorized: Invalid Service Role Key" }, 401);
  }

  const adminSupabase = getAdminSupabase(env);

  try {
    // 2. Fetch all required tables
    const [missionsRes, goalsRes, actionsRes] = await Promise.all([
      adminSupabase.from("missions").select("id, name"),
      adminSupabase.from("goals").select("id, title, base_value, target_value, mission_id"),
      adminSupabase.from("actions").select("id, status, cost, mission_id")
    ]);

    if (missionsRes.error) {
      return jsonResponse({ error: "Error fetching missions: " + missionsRes.error.message }, 500);
    }
    if (goalsRes.error) {
      return jsonResponse({ error: "Error fetching goals: " + goalsRes.error.message }, 500);
    }
    if (actionsRes.error) {
      return jsonResponse({ error: "Error fetching actions: " + actionsRes.error.message }, 500);
    }

    const missions = missionsRes.data || [];
    const goals = goalsRes.data || [];
    const actions = actionsRes.data || [];

    // 3. Aggregate data per mission
    const summary = missions.map(mission => {
      const missionActions = actions.filter(a => a.mission_id === mission.id);
      const missionGoals = goals.filter(g => g.mission_id === mission.id);

      // Group actions by status and sum cost
      const actions_by_status: Record<string, { count: number; total_cost: number }> = {};
      let total_actions = 0;

      for (const action of missionActions) {
        const status = action.status || "sem status";
        const cost = Number(action.cost) || 0;

        if (!actions_by_status[status]) {
          actions_by_status[status] = { count: 0, total_cost: 0 };
        }
        actions_by_status[status].count += 1;
        actions_by_status[status].total_cost += cost;
        total_actions += 1;
      }

      // Map goals with base_value and target_value
      const goals_list = missionGoals.map(g => ({
        id: g.id,
        title: g.title,
        base_value: g.base_value || "0",
        target_value: g.target_value || "0"
      }));

      return {
        mission_id: mission.id,
        mission_name: mission.name,
        actions_summary: {
          total_actions,
          by_status: actions_by_status
        },
        goals_summary: {
          total_goals: goals_list.length,
          goals: goals_list
        }
      };
    });

    return jsonResponse({
      timestamp: new Date().toISOString(),
      summary
    });
  } catch (err: any) {
    return jsonResponse({ error: "Internal Server Error: " + (err.message || String(err)) }, 500);
  }
};
