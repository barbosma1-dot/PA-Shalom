import { checkManager, jsonResponse, type Env } from "../../../admin/_shared";
import { wopEstruturaSync, type WopEstruturaEnv } from "../../_wopEstrutura";

export const onRequestOptions = async () =>
  new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });

export const onRequestPost = async (context: { request: Request; env: Env & WopEstruturaEnv }) => {
  const { request, env } = context;
  const auth = await checkManager(request, env);
  if ("error" in auth) return jsonResponse({ error: auth.error }, auth.status);
  const ctx = { userId: auth.user.id, caller: auth.callerSupabase, admin: auth.adminSupabase };
  const out = await wopEstruturaSync(ctx, env);
  return jsonResponse(out.body, out.status);
};
