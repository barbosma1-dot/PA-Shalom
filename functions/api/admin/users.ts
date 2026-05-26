import { checkAdmin, jsonResponse, Env } from "./_shared";

export const onRequestOptions: PagesFunction<Env> = async () => {
  return jsonResponse(null, 204);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const authResult = await checkAdmin(request, env);
  if ("error" in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { adminSupabase } = authResult;

  try {
    const body = await request.json() as any;
    const { email, password, name, ...profileData } = body;

    if (!email || !password || !name) {
      return jsonResponse({ error: "Email, password and name are required" }, 400);
    }

    // 1. Create in auth.users
    const { data: authUser, error: authError } = await adminSupabase.auth.admin.createUser({
      email,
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
        email,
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
