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
    const { userId, newPassword } = body;
    if (!userId || !newPassword) {
      return jsonResponse({ error: "Missing parameters" }, 400);
    }

    const { data, error } = await adminSupabase.auth.admin.updateUserById(userId, {
      password: newPassword
    });

    if (error) {
      return jsonResponse({ error: error.message }, 500);
    }

    return jsonResponse({ message: "Password updated successfully" });
  } catch (err: any) {
    return jsonResponse({ error: err.message || "Invalid request body" }, 400);
  }
};
