import { createClient } from "@supabase/supabase-js";

export interface Env {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export function getAdminSupabase(env: Env) {
  const supabaseUrl = env.VITE_SUPABASE_URL || "";
  const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// Cliente que age COMO o chamador (JWT dele): é nele que as funções
// pa_can_manage_user / pa_can_assign_scope decidem a autoridade.
export function getCallerSupabase(env: Env, token: string) {
  return createClient(env.VITE_SUPABASE_URL || "", env.VITE_SUPABASE_ANON_KEY || "", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}

// Autentica o chamador (qualquer usuário logado). A autorização por alvo/escopo
// é feita pelo handler via RPC no banco (fonte de verdade).
export async function checkManager(request: Request, env: Env) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return { error: "No authorization header", status: 401 };
  }

  if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.VITE_SUPABASE_ANON_KEY) {
    return {
      error: "Servidor sem configuração: defina VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY no Cloudflare Pages.",
      status: 500
    };
  }

  const token = authHeader.split(" ")[1];
  if (!token || token === "undefined" || token === "null") {
    return { error: "Sessão ausente ou expirada. Saia e entre novamente.", status: 401 };
  }
  const adminSupabase = getAdminSupabase(env);
  const { data: { user }, error } = await adminSupabase.auth.getUser(token);

  if (error || !user) {
    return { error: "Invalid token", status: 401 };
  }

  return { user, adminSupabase, callerSupabase: getCallerSupabase(env, token) };
}

export async function checkAdmin(request: Request, env: Env) {
  const result = await checkManager(request, env);
  if ("error" in result) return result;

  const { data: userData, error: userError } = await result.adminSupabase
    .from("users")
    .select("role")
    .or(`auth_id.eq.${result.user.id},id.eq.${result.user.id}`)
    .order("role", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (userError || !userData || userData.role !== "admin") {
    return { error: "Not authorized as admin", status: 403 };
  }

  return result;
}

export function jsonResponse(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS, DELETE",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    }
  });
}
