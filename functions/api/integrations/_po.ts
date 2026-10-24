// Integração PA <- PO (Tarefa 09). Só leitura. A chave do PO nunca vai ao navegador.
import { normalizeName, type WopContext } from "./_wop";

export interface PoEnv {
  PO_SUPABASE_URL?: string;
  PO_SUPABASE_ANON_KEY?: string;
  PO_INTEGRATION_KEY?: string;
}

// Mesmos papéis da integração com o Wop.
const ALLOWED_ROLES = ["admin", "regional_coordinator", "mission_coordinator"];

export function poConfigured(env: PoEnv): boolean {
  return !!(env.PO_SUPABASE_URL?.startsWith("https://") && env.PO_SUPABASE_ANON_KEY && env.PO_INTEGRATION_KEY);
}

export function parseYear(raw: unknown, now: Date = new Date()): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : now.getFullYear();
}

export async function callPoRpc(
  env: PoEnv,
  fn: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const base = (env.PO_SUPABASE_URL as string).replace(/\/+$/, "");
    const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.PO_SUPABASE_ANON_KEY as string,
        Authorization: `Bearer ${env.PO_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.PO_INTEGRATION_KEY, ...args }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const unauthorized = res.status === 401 || res.status === 403 || res.status === 400;
      // Detalhe técnico (status e código do PostgREST) só para facilitar o diagnóstico; nunca inclui a chave.
      const detail: any = await res.json().catch(() => null);
      const info = `HTTP ${res.status}${detail?.code ? ` ${String(detail.code).slice(0, 20)}` : ""}${detail?.message ? `: ${String(detail.message).slice(0, 140)}` : ""}`;
      if (res.status === 530 || res.status === 522 || res.status === 523 || res.status === 521) {
        return { ok: false, status: 502, error: `O endereço do banco do PO não respondeu (HTTP ${res.status}). Confira se PO_SUPABASE_URL está certo no Cloudflare (https://<projeto>.supabase.co, sem /rest/v1) e se o projeto não está pausado.` };
      }
      return { ok: false, status: 502, error: unauthorized ? "O PO recusou a chave de integração." : `O PO não respondeu como esperado (${info}).` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, status: 502, error: "Não foi possível falar com o PO." };
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// Núcleo único usado pela Function (Cloudflare) e pelo Express (dev).
export async function poBudget(
  ctx: WopContext,
  env: PoEnv,
  yearParam: unknown,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date()
): Promise<{ status: number; body: any }> {
  const { data: me } = await ctx.caller.from("users").select("role").eq("id", ctx.userId).maybeSingle();
  if (!me || !ALLOWED_ROLES.includes(me.role)) {
    return { status: 403, body: { error: "Sem permissão para ver dados do PO." } };
  }
  if (!poConfigured(env)) {
    return { status: 503, body: { error: "Integração com o PO não configurada.", configured: false } };
  }

  // Escopo: as missões que o RLS do PA deixa este usuário ver (vínculo pelo NOME da missão).
  const { data: visible } = await ctx.caller.from("missions").select("id, name");
  const paByName = new Map<string, string>();
  for (const m of visible || []) paByName.set(normalizeName(m.name), m.id);
  const isAdmin = me.role === "admin";

  const year = parseYear(yearParam, now);
  const r = await callPoRpc(env, "po_integration_budget", { p_year: year }, fetchImpl);
  if (r.ok === false) return { status: r.status, body: { error: r.error } };

  const missions = (Array.isArray(r.data) ? r.data : [])
    .filter((m: any) => m && (isAdmin || paByName.has(normalizeName(m.mission_name))))
    .map((m: any) => ({
      mission_name: m.mission_name,
      regional_name: m.regional_name ?? null,
      pa_mission_id: paByName.get(normalizeName(m.mission_name)) ?? null,
      revenue_planned: num(m.revenue_planned),
      revenue_actual: num(m.revenue_actual),
      expense_planned: num(m.expense_planned),
      expense_actual: num(m.expense_actual),
      events: num(m.events)
    }));
  return { status: 200, body: { missions, year, generated_at: now.toISOString() } };
}
