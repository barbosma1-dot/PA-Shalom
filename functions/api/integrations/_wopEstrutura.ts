// Integração PA <-> Wop: estrutura (árvore de cargos/ministérios) e solicitação de códigos de convite.
// Só servidor: a chave do app "pa" (WOP_SYNC_KEY) nunca vai ao navegador. Núcleo único usado pelas
// Functions do Cloudflare e pelo Express (dev). A leitura do espelho (wop_nos etc.) é feita pelo
// navegador direto no banco do PA (RLS: select para logados); aqui só ficam as operações com chave.
import { callWopRpc, type WopEnv } from "./_wop";

export type WopEstruturaEnv = WopEnv & { WOP_SYNC_KEY?: string };

export interface WopEstruturaContext {
  userId: string;
  caller: any; // cliente Supabase com o JWT do chamador (RLS do PA)
  admin: any;  // cliente de serviço
}

// Quem pode sincronizar a estrutura ou pedir códigos (mesmos papéis que enxergam a aba Admin).
const SYNC_ROLES = ["admin", "regional_coordinator", "mission_coordinator"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function configured(env: WopEstruturaEnv): boolean {
  return !!(env.WOP_SUPABASE_URL?.startsWith("https://") && env.WOP_SUPABASE_ANON_KEY && env.WOP_SYNC_KEY);
}

// callWopRpc envia p_key = WOP_INTEGRATION_KEY; aqui a chave é a do app "pa".
function asSyncEnv(env: WopEstruturaEnv): WopEnv {
  return { ...env, WOP_INTEGRATION_KEY: env.WOP_SYNC_KEY };
}

async function myRole(ctx: WopEstruturaContext): Promise<string | null> {
  const { data } = await ctx.caller.from("users").select("role").eq("id", ctx.userId).maybeSingle();
  return data?.role ?? null;
}

// Status do Wop -> status gravado no código do PA (access_codes.wop_status).
export function mapWopStatus(s: unknown): "pendente" | "autorizado" | "rejeitado" {
  if (s === "aprovada") return "autorizado";
  if (s === "rejeitada") return "rejeitado";
  return "pendente";
}

// POST estrutura/sync — copia a estrutura do Wop para o espelho do PA (pa_wop_estrutura_apply).
export async function wopEstruturaSync(
  ctx: WopEstruturaContext, env: WopEstruturaEnv, fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const role = await myRole(ctx);
  if (!role || !SYNC_ROLES.includes(role)) return { status: 403, body: { error: "Sem permissão para sincronizar a estrutura." } };
  if (!configured(env)) return { status: 503, body: { error: "Integração com o Wop não configurada.", configured: false } };

  const r = await callWopRpc(asSyncEnv(env), "wop_pa_estrutura", {}, fetchImpl);
  if (r.ok === false) return { status: r.status, body: { error: r.error } };
  const d = r.data;
  if (!d || !Array.isArray(d.nos) || !d.nos.length || !Array.isArray(d.funcoes) || !d.funcoes.length) {
    return { status: 502, body: { error: "O Wop devolveu uma estrutura vazia." } };
  }
  const { data, error } = await ctx.admin.rpc("pa_wop_estrutura_apply", { p_data: d });
  if (error) return { status: 500, body: { error: "Não foi possível gravar a estrutura no PA." } };
  return { status: 200, body: { ok: true, ...(data || {}) } };
}

// POST convite — envia ao Wop a solicitação de autorização de um código já criado no PA.
// body: { code_id, estrutura_id, funcao_slug }. O Wop (admin) autoriza; o PA só guarda o status.
export async function wopConviteSolicitar(
  ctx: WopEstruturaContext, env: WopEstruturaEnv, body: any, fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const role = await myRole(ctx);
  if (!role || !SYNC_ROLES.includes(role)) return { status: 403, body: { error: "Sem permissão para solicitar códigos ao Wop." } };
  const codeId = String(body?.code_id ?? "");
  const estId = String(body?.estrutura_id ?? "");
  const slug = body?.funcao_slug ? String(body.funcao_slug) : null;
  if (!UUID_RE.test(codeId) || !UUID_RE.test(estId)) return { status: 400, body: { error: "Dados inválidos." } };

  // O código precisa ser visível ao chamador (RLS do PA decide se ele pode geri-lo).
  const { data: code } = await ctx.caller.from("access_codes")
    .select("id, code, max_uses, wop_status").eq("id", codeId).maybeSingle();
  if (!code) return { status: 404, body: { error: "Código não encontrado." } };

  const { data: no } = await ctx.caller.from("wop_nos").select("id").eq("id", estId).eq("ativo", true).maybeSingle();
  if (!no) return { status: 400, body: { error: "Nó da estrutura não encontrado. Sincronize a estrutura e tente de novo." } };
  if (slug) {
    const { data: f } = await ctx.caller.from("wop_funcoes").select("slug").eq("slug", slug).eq("ativo", true).maybeSingle();
    if (!f) return { status: 400, body: { error: "Cargo não encontrado no catálogo." } };
  }
  if (!configured(env)) {
    await ctx.admin.from("access_codes").update({ wop_status: "falhou", wop_msg: "Integração com o Wop não configurada." }).eq("id", codeId);
    return { status: 503, body: { error: "Integração com o Wop não configurada.", configured: false } };
  }

  const { data: me } = await ctx.caller.from("users").select("email").eq("id", ctx.userId).maybeSingle();
  const payload = {
    external_id: codeId,
    code: code.code,
    estrutura_id: estId,
    funcao_slug: slug,
    max_uses: code.max_uses,
    requested_by_email: me?.email ?? null
  };
  const r = await callWopRpc(asSyncEnv(env), "wop_pa_convite_solicitar", { p_payload: payload }, fetchImpl);
  if (r.ok === false) {
    await ctx.admin.from("access_codes").update({ wop_status: "falhou", wop_msg: r.error, wop_funcao_slug: slug, wop_no_id: estId }).eq("id", codeId);
    return { status: r.status, body: { error: r.error } };
  }
  if (!r.data?.ok) {
    const msg = `O Wop recusou a solicitação (${r.data?.reason ?? "motivo desconhecido"}).`;
    await ctx.admin.from("access_codes").update({ wop_status: "falhou", wop_msg: msg, wop_funcao_slug: slug, wop_no_id: estId }).eq("id", codeId);
    return { status: 422, body: { error: msg } };
  }
  const st = mapWopStatus(r.data.status);
  await ctx.admin.from("access_codes").update({
    wop_status: st, wop_msg: null, wop_funcao_slug: slug, wop_no_id: estId, wop_sent_at: new Date().toISOString()
  }).eq("id", codeId);
  return { status: 200, body: { ok: true, wop_status: st } };
}

// POST convite/status — consulta no Wop o andamento dos códigos pendentes e atualiza o PA.
export async function wopConviteStatus(
  ctx: WopEstruturaContext, env: WopEstruturaEnv, body: any, fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const role = await myRole(ctx);
  if (!role || !SYNC_ROLES.includes(role)) return { status: 403, body: { error: "Sem permissão." } };
  if (!configured(env)) return { status: 503, body: { error: "Integração com o Wop não configurada.", configured: false } };
  const ids: string[] = (Array.isArray(body?.ids) ? body.ids : []).map(String).filter((x: string) => UUID_RE.test(x)).slice(0, 200);
  if (!ids.length) return { status: 200, body: { items: [] } };

  // Só consulta códigos que o chamador enxerga (RLS).
  const { data: mine } = await ctx.caller.from("access_codes").select("id").in("id", ids);
  const allowed = (mine || []).map((c: any) => c.id);
  if (!allowed.length) return { status: 200, body: { items: [] } };

  const r = await callWopRpc(asSyncEnv(env), "wop_pa_convite_status", { p_ids: allowed }, fetchImpl);
  if (r.ok === false) return { status: r.status, body: { error: r.error } };
  const items: Array<{ id: string; wop_status: string; motivo: string | null }> = [];
  for (const it of Array.isArray(r.data) ? r.data : []) {
    const id = String(it?.external_id ?? "");
    if (!allowed.includes(id)) continue;
    const st = mapWopStatus(it.status);
    await ctx.admin.from("access_codes").update({ wop_status: st, wop_msg: st === "rejeitado" ? (it.motivo ?? null) : null }).eq("id", id);
    items.push({ id, wop_status: st, motivo: it.motivo ?? null });
  }
  return { status: 200, body: { items } };
}
