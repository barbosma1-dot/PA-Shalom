import { createClient } from "@supabase/supabase-js";

export interface Env {
  VITE_SUPABASE_URL?: string;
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

export async function checkAdmin(request: Request, env: Env) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return { error: "No authorization header", status: 401 };
  }

  const token = authHeader.split(" ")[1];
  const adminSupabase = getAdminSupabase(env);
  const { data: { user }, error } = await adminSupabase.auth.getUser(token);

  if (error || !user) {
    return { error: "Invalid token", status: 401 };
  }

  // Check role in public.users
  const { data: userData, error: userError } = await adminSupabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single();

  if (userError || !userData || userData.role !== "admin") {
    return { error: "Not authorized as admin", status: 403 };
  }

  return { user, adminSupabase };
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
