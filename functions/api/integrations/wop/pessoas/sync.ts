import { checkManager, jsonResponse, type Env } from "../../../admin/_shared";
import { wopPessoasSync, type WopPessoasEnv } from "../../_wopPessoas";

export const onRequestOptions = async () =>
  new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });

// POST /api/integrations/wop/pessoas/sync[?force=1|?full=1]
// Qualquer usuário logado pode disparar a sincronização normal (limitada a 1 por minuto no banco).
// force/full só para admin do PA. Exige Bearer do Supabase. As chaves do Wop ficam só no servidor.
export const onRequestPost = async (context: { request: Request; env: Env & WopPessoasEnv }) => {
  const { request, env } = context;
  const auth = await checkManager(request, env);
  if ("error" in auth) return jsonResponse({ error: auth.error }, auth.status);
  const q = new URL(request.url).searchParams;
  const out = await wopPessoasSync(
    { userId: auth.user.id, admin: auth.adminSupabase },
    env,
    { force: q.get("force") === "1", full: q.get("full") === "1" }
  );
  return jsonResponse(out.body, out.status);
};
