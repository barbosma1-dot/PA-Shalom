// Integração PA <- Benfeitor da Paz (Tarefa 10). Só leitura. A chave nunca vai ao navegador.
import { normalizeName, type WopContext } from "./_wop";

export interface BenfeitorEnv {
  BENFEITOR_SUPABASE_URL?: string;
  BENFEITOR_SUPABASE_ANON_KEY?: string;
  BENFEITOR_INTEGRATION_KEY?: string;
}

// Mesmos papéis das integrações com Wop e PO.
const ALLOWED_ROLES = ["admin", "regional_coordinator", "mission_coordinator"];

export function benfeitorConfigured(env: BenfeitorEnv): boolean {
  return !!(
    env.BENFEITOR_SUPABASE_URL?.startsWith("https://") &&
    env.BENFEITOR_SUPABASE_ANON_KEY &&
    env.BENFEITOR_INTEGRATION_KEY
  );
}

// O Benfeitor chama a missão de "Guarulhos"; o PA pode chamar de "Missão Guarulhos" ou "Guarulhos-SP".
// Ignora o prefixo "Missão" e a sigla do estado no fim (só siglas válidas de UF, para não cortar nomes comuns).
const UFS = new Set(["ac","al","ap","am","ba","ce","df","es","go","ma","mt","ms","mg","pa","pb","pr","pe","pi","rj","rn","rs","ro","rr","sc","sp","se","to"]);
export function missionKey(name: unknown): string {
  const words = normalizeName(name).replace(/^missao\s+/, "").split(" ").filter(Boolean);
  if (words.length > 1 && UFS.has(words[words.length - 1])) words.pop();
  return words.join(" ");
}

// Ano e mês de hoje no fuso de São Paulo.
export function saoPauloYearMonth(now: Date = new Date()): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "numeric" }).formatToParts(now);
  return {
    year: Number(parts.find((p) => p.type === "year")?.value),
    month: Number(parts.find((p) => p.type === "month")?.value)
  };
}

export function parseYear(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : fallback;
}

export async function callBenfeitorRpc(
  env: BenfeitorEnv,
  fn: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const base = (env.BENFEITOR_SUPABASE_URL as string).replace(/\/+$/, "");
    const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.BENFEITOR_SUPABASE_ANON_KEY as string,
        Authorization: `Bearer ${env.BENFEITOR_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.BENFEITOR_INTEGRATION_KEY, ...args }),
      signal: ctrl.signal
    });
    if (!res.ok) {
      const unauthorized = res.status === 401 || res.status === 403 || res.status === 400;
      // Detalhe técnico (status e código do PostgREST) só para facilitar o diagnóstico; nunca inclui a chave.
      const detail: any = await res.json().catch(() => null);
      const info = `HTTP ${res.status}${detail?.code ? ` ${String(detail.code).slice(0, 20)}` : ""}${detail?.message ? `: ${String(detail.message).slice(0, 140)}` : ""}`;
      if (res.status === 530 || res.status === 522 || res.status === 523 || res.status === 521) {
        return { ok: false, status: 502, error: `O endereço do banco do Benfeitor da Paz não respondeu (HTTP ${res.status}). Confira se BENFEITOR_SUPABASE_URL está certo no Cloudflare (https://<projeto>.supabase.co, sem /rest/v1) e se o projeto não está pausado.` };
      }
      return { ok: false, status: 502, error: unauthorized ? "O Benfeitor da Paz recusou a chave de integração." : `O Benfeitor da Paz não respondeu como esperado (${info}).` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, status: 502, error: "Não foi possível falar com o Benfeitor da Paz." };
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// Núcleo único usado pela Function (Cloudflare) e pelo Express (dev).
export async function benfeitorProvidencia(
  ctx: WopContext,
  env: BenfeitorEnv,
  yearParam: unknown,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date()
): Promise<{ status: number; body: any }> {
  const { data: me } = await ctx.caller.from("users").select("role").eq("id", ctx.userId).maybeSingle();
  if (!me || !ALLOWED_ROLES.includes(me.role)) {
    return { status: 403, body: { error: "Sem permissão para ver dados do Benfeitor da Paz." } };
  }
  if (!benfeitorConfigured(env)) {
    return { status: 503, body: { error: "Integração com o Benfeitor da Paz não configurada.", configured: false } };
  }

  // Escopo: as missões que o RLS do PA deixa este usuário ver (vínculo pelo NOME da missão).
  const { data: visible } = await ctx.caller.from("missions").select("id, name");
  const paByName = new Map<string, string>();
  for (const m of visible || []) paByName.set(missionKey(m.name), m.id);
  const isAdmin = me.role === "admin";

  const today = saoPauloYearMonth(now);
  const year = parseYear(yearParam, today.year);
  // Ano corrente: meta e realizado até o mês de hoje; outros anos: ano inteiro.
  const untilMonth = year === today.year ? today.month : 12;

  const r = await callBenfeitorRpc(env, "benfeitor_integration_providencia", { p_year: year, p_until_month: untilMonth }, fetchImpl);
  if (r.ok === false) return { status: r.status, body: { error: r.error } };

  const missions = (Array.isArray(r.data) ? r.data : [])
    .filter((m: any) => m && (isAdmin || paByName.has(missionKey(m.mission_name))))
    .map((m: any) => ({
      mission_name: m.mission_name,
      regional_name: m.regional_name ?? null,
      pa_mission_id: paByName.get(missionKey(m.mission_name)) ?? null,
      cal_obra_meta: num(m.cal_obra_meta),
      cal_obra_realizado: num(m.cal_obra_realizado),
      benfeitor_meta: num(m.benfeitor_meta),
      benfeitor_realizado: num(m.benfeitor_realizado),
      benfeitores_ativos: num(m.benfeitores_ativos),
      lancamentos: num(m.lancamentos)
    }));
  return { status: 200, body: { missions, year, until_month: untilMonth, generated_at: now.toISOString() } };
}
