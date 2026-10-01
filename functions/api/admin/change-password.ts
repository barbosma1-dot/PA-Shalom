import { checkManager, jsonResponse, Env } from "./_shared";

export const onRequestOptions: PagesFunction<Env> = async () => {
  return jsonResponse(null, 204);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  const authResult = await checkManager(request, env);
  if ("error" in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { adminSupabase, callerSupabase } = authResult;

  try {
    const body = await request.json() as any;
    const { userId, newPassword } = body;
    if (!userId || !newPassword) {
      return jsonResponse({ error: "Missing parameters" }, 400);
    }
    if (String(newPassword).length < 6) {
      return jsonResponse({ error: "A senha deve ter pelo menos 6 caracteres" }, 400);
    }

    const { data: allowed, error: rpcError } = await callerSupabase.rpc("pa_can_manage_user", { uid: userId });
    if (rpcError) return jsonResponse({ error: rpcError.message }, 500);
    if (allowed !== true) {
      return jsonResponse({ error: "Sem autoridade para alterar a senha deste usuário" }, 403);
    }

    const { error } = await adminSupabase.auth.admin.updateUserById(userId, {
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
