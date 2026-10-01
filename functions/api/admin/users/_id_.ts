import { checkManager, jsonResponse, Env } from "../_shared";

export const onRequestOptions: PagesFunction<Env> = async () => {
  return jsonResponse(null, 204);
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;

  const authResult = await checkManager(request, env);
  if ("error" in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { user, adminSupabase, callerSupabase } = authResult;
  const userId = params.id as string;

  if (!userId) {
    return jsonResponse({ error: "Missing user ID parameter" }, 400);
  }
  if (userId === user.id) {
    return jsonResponse({ error: "Você não pode excluir o próprio usuário" }, 403);
  }

  try {
    const { data: allowed, error: rpcError } = await callerSupabase.rpc("pa_can_manage_user", { uid: userId });
    if (rpcError) return jsonResponse({ error: rpcError.message }, 500);
    if (allowed !== true) {
      return jsonResponse({ error: "Sem autoridade para excluir este usuário" }, 403);
    }

    // 1. Delete from auth.users
    const { error: authError } = await adminSupabase.auth.admin.deleteUser(userId);
    if (authError) {
      return jsonResponse({ error: authError.message }, 500);
    }

    // 2. Delete from public.users
    const { error: publicError } = await adminSupabase
      .from("users")
      .delete()
      .eq("id", userId);

    if (publicError) {
      return jsonResponse({ error: publicError.message }, 500);
    }

    return jsonResponse({ message: "User deleted successfully" });
  } catch (err: any) {
    return jsonResponse({ error: err.message || "Operation failed" }, 500);
  }
};
