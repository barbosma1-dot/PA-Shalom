import { checkManager, jsonResponse, Env } from "./_shared";

export const onRequestOptions: PagesFunction<Env> = async () => {
  return jsonResponse(null, 204);
};

const PROFILE_FIELDS = [
  "role", "regional_id", "mission_id", "sector_id", "phone", "avatar",
  "is_mission_responsible", "sector_limits"
];

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const authResult = await checkManager(request, env);
  if ("error" in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { adminSupabase, callerSupabase } = authResult;

  try {
    const body = await request.json() as any;
    const { email, password, name } = body;

    if (!email || !password || !name) {
      return jsonResponse({ error: "Email, password and name are required" }, 400);
    }

    const profileData: Record<string, any> = {};
    for (const f of PROFILE_FIELDS) {
      if (body[f] !== undefined) profileData[f] = body[f] === "" ? null : body[f];
    }
    profileData.role = profileData.role || "user";

    // Autoridade: o banco decide se o chamador pode atribuir este papel/escopo
    const { data: allowed, error: rpcError } = await callerSupabase.rpc("pa_can_assign_scope", {
      p_role: profileData.role,
      p_regional: profileData.regional_id ?? null,
      p_mission: profileData.mission_id ?? null,
      p_sector: profileData.sector_id ?? null
    });
    if (rpcError) return jsonResponse({ error: rpcError.message }, 500);
    if (allowed !== true) {
      return jsonResponse({ error: "Sem autoridade para criar usuário com este papel/escopo" }, 403);
    }

    const emailNormalized = String(email).trim().toLowerCase();

    // 1. Create in auth.users
    const { data: authUser, error: authError } = await adminSupabase.auth.admin.createUser({
      email: emailNormalized,
      password,
      email_confirm: true,
      user_metadata: { name }
    });

    if (authError) {
      return jsonResponse({ error: authError.message }, 500);
    }

    // 2. Create in public.users
    const { error: publicError } = await adminSupabase
      .from("users")
      .insert({
        id: authUser.user.id,
        email: emailNormalized,
        name,
        ...profileData
      });

    if (publicError) {
      // Rollback auth creation if profile fails
      await adminSupabase.auth.admin.deleteUser(authUser.user.id);
      return jsonResponse({ error: publicError.message }, 500);
    }

    return jsonResponse({ user: authUser.user });
  } catch (err: any) {
    return jsonResponse({ error: err.message || "Invalid request body" }, 400);
  }
};
