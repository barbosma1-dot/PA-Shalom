// Integração PA <- Wop (Tarefa 08). Só leitura. A chave do Wop nunca vai ao navegador.

export interface WopEnv {
  WOP_SUPABASE_URL?: string;
  WOP_SUPABASE_ANON_KEY?: string;
  WOP_INTEGRATION_KEY?: string;
}

export type WopResource = "members" | "indicators";

// Papéis do PA que podem ver dados do Wop (mesmos que enxergam a aba Admin).
const ALLOWED_ROLES = ["admin", "regional_coordinator", "mission_coordinator"];

export function normalizeName(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function wopConfigured(env: WopEnv): boolean {
  return !!(env.WOP_SUPABASE_URL?.startsWith("https://") && env.WOP_SUPABASE_ANON_KEY && env.WOP_INTEGRATION_KEY);
}

export async function callWopRpc(
  env: WopEnv,
  fn: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const base = (env.WOP_SUPABASE_URL as string).replace(/\/+$/, "");
    const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.WOP_SUPABASE_ANON_KEY as string,
        Authorization: `Bearer ${env.WOP_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.WOP_INTEGRATION_KEY, ...args }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const unauthorized = res.status === 401 || res.status === 403 || res.status === 400;
      // Detalhe técnico (status e código do PostgREST) só para facilitar o diagnóstico; nunca inclui a chave.
      const detail: any = await res.json().catch(() => null);
      const info = `HTTP ${res.status}${detail?.code ? ` ${String(detail.code).slice(0, 20)}` : ""}${detail?.message ? `: ${String(detail.message).slice(0, 140)}` : ""}`;
      if (res.status === 530 || res.status === 522 || res.status === 523 || res.status === 521) {
        return { ok: false, status: 502, error: `O endereço do banco do Wop não respondeu (HTTP ${res.status}). Confira se WOP_SUPABASE_URL está certo no Cloudflare (https://<projeto>.supabase.co, sem /rest/v1) e se o projeto não está pausado.` };
      }
      return { ok: false, status: 502, error: unauthorized ? "O Wop recusou a chave de integração." : `O Wop não respondeu como esperado (${info}).` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, status: 502, error: "Não foi possível falar com o Wop." };
  } finally {
    clearTimeout(timer);
  }
}

export interface WopContext {
  userId: string;
  caller: any; // cliente Supabase com o JWT do chamador (RLS do PA)
  admin: any;  // cliente de serviço (só para checar e-mails já cadastrados)
}

// Núcleo único usado pelas Functions (Cloudflare) e pelo Express (dev).
export async function wopResource(
  resource: WopResource,
  ctx: WopContext,
  env: WopEnv,
  fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const { data: me } = await ctx.caller.from("users").select("role").eq("id", ctx.userId).maybeSingle();
  if (!me || !ALLOWED_ROLES.includes(me.role)) {
    return { status: 403, body: { error: "Sem permissão para ver dados do Wop." } };
  }
  if (!wopConfigured(env)) {
    return { status: 503, body: { error: "Integração com o Wop não configurada.", configured: false } };
  }

  // Escopo: as missões que o RLS do PA deixa este usuário ver.
  const { data: visible } = await ctx.caller.from("missions").select("id, name");
  const paByName = new Map<string, string>();
  for (const m of visible || []) paByName.set(normalizeName(m.name), m.id);
  const isAdmin = me.role === "admin";
  const inScope = (missionName: unknown) => {
    const key = normalizeName(missionName);
    return key !== "" && paByName.has(key);
  };

  if (resource === "members") {
    const r = await callWopRpc(env, "wop_integration_members", {}, fetchImpl);
    if (r.ok === false) return { status: r.status, body: { error: r.error } };
    const rows: any[] = (Array.isArray(r.data) ? r.data : []).filter(
      (m) => m && typeof m.email === "string" && m.email && (isAdmin || inScope(m.mission_name))
    );
    const emails = rows.map((m) => m.email.toLowerCase());
    const existing = new Set<string>();
    if (emails.length) {
      const { data: have } = await ctx.admin.from("users").select("email").in("email", emails);
      for (const u of have || []) existing.add(String(u.email).toLowerCase());
    }
    const members = rows.map((m) => ({
      wop_id: m.id,
      name: m.name,
      email: m.email.toLowerCase(),
      wop_role: m.role ?? null,
      mission_name: m.mission_name ?? null,
      pa_mission_id: paByName.get(normalizeName(m.mission_name)) ?? null,
      already_in_pa: existing.has(m.email.toLowerCase())
    }));
    return { status: 200, body: { members } };
  }

  const r = await callWopRpc(env, "wop_integration_indicators", { p_days: 30 }, fetchImpl);
  if (r.ok === false) return { status: r.status, body: { error: r.error } };
  const missions = (Array.isArray(r.data) ? r.data : [])
    .filter((m: any) => m && (isAdmin || inScope(m.mission_name)))
    .map((m: any) => ({
      mission_name: m.mission_name,
      pa_mission_id: paByName.get(normalizeName(m.mission_name)) ?? null,
      members_total: Number(m.members_total) || 0,
      members_active: Number(m.members_active) || 0,
      by_status: m.by_status || {},
      meetings: Number(m.meetings) || 0,
      attendance_rate: m.attendance_rate == null ? null : Number(m.attendance_rate),
      window_days: Number(m.window_days) || 30
    }));
  return { status: 200, body: { missions, generated_at: new Date().toISOString() } };
}
