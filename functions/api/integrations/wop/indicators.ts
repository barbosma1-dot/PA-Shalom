import { checkManager, jsonResponse, type Env } from "../../admin/_shared";
import { wopResource, type WopEnv } from "../_wop";

export const onRequestOptions = async () =>
  new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });

export const onRequestGet = async (context: { request: Request; env: Env & WopEnv }) => {
  const { request, env } = context;
  const auth = await checkManager(request, env);
  if ("error" in auth) return jsonResponse({ error: auth.error }, auth.status);
  const out = await wopResource("indicators", { userId: auth.user.id, caller: auth.callerSupabase, admin: auth.adminSupabase }, env);
  return jsonResponse(out.body, out.status);
};
