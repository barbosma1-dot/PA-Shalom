// Integração PA <-> Wop (Tarefa 16 / T2): pessoas da Comunidade de Vida e da Aliança.
// O Wop e o PA editam a identidade (nome, comunidade, nível, missão, ativo); vale a edição mais recente.
// Sexo, estado civil, residência, casal, notas e situação (exceto Ativo/Afastado automático) são só do PA e nunca saem daqui.
// Só servidor: as chaves (WOP_SYNC_KEY para ler, WOP_PEOPLE_KEY para escrever) nunca vão ao navegador.
// Núcleo único usado pela Function (Cloudflare) e pelo Express (dev). A aplicação no banco é feita por RPCs service_role (pa_people_*).
import { callWopRpc, type WopEnv } from "./_wop";

export interface WopPessoasEnv extends WopEnv {
  WOP_SYNC_KEY?: string;    // chave do app "pa" (já usada no feed de usuários): só leitura do feed de pessoas
  WOP_PEOPLE_KEY?: string;  // chave de escrita do PA no Wop (wop_people_issue_key): envia as edições do PA
}
export interface WopPessoasContext { userId: string; admin: any }
export interface WopPessoasOptions {
  force?: boolean; // ignora o limite de 60 s (só admin do PA)
  full?: boolean;  // ressincronização total pelo snapshot (só admin do PA)
}

const PAGE_LIMIT = 200;
const MAX_PAGES = 10;
const PUSH_LIMIT = 100;
const MAX_PUSH_BATCHES = 5;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function pessoasReadConfigured(env: WopPessoasEnv): boolean {
  return !!(env.WOP_SUPABASE_URL?.startsWith("https://") && env.WOP_SUPABASE_ANON_KEY && env.WOP_SYNC_KEY);
}
export function pessoasWriteConfigured(env: WopPessoasEnv): boolean {
  return !!(env.WOP_SUPABASE_URL?.startsWith("https://") && env.WOP_SUPABASE_ANON_KEY && env.WOP_PEOPLE_KEY);
}

const readEnv = (env: WopPessoasEnv): WopEnv => ({ ...env, WOP_INTEGRATION_KEY: env.WOP_SYNC_KEY });
const writeEnv = (env: WopPessoasEnv): WopEnv => ({ ...env, WOP_INTEGRATION_KEY: env.WOP_PEOPLE_KEY });

async function callerRole(admin: any, userId: string): Promise<string | null> {
  if (!UUID_RE.test(userId)) return null;
  const { data } = await admin.from("users").select("role").or(`id.eq.${userId},auth_id.eq.${userId}`).limit(1);
  return data && data[0] ? data[0].role ?? null : null;
}

const sumInto = (acc: Record<string, number>, results: Record<string, number> | undefined) => {
  for (const [k, v] of Object.entries(results || {})) acc[k] = (acc[k] || 0) + (Number(v) || 0);
};

export async function wopPessoasSync(
  ctx: WopPessoasContext,
  env: WopPessoasEnv,
  opts: WopPessoasOptions = {},
  fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  if (!pessoasReadConfigured(env)) {
    return { status: 503, body: { error: "Sincronização de pessoas com o Wop não configurada.", configured: false } };
  }
  if ((opts.force || opts.full) && (await callerRole(ctx.admin, ctx.userId)) !== "admin") {
    return { status: 403, body: { error: "Apenas o administrador pode forçar a sincronização." } };
  }

  const claim = await ctx.admin.rpc("pa_people_sync_claim", { p_force: !!(opts.force || opts.full) });
  if (claim.error || !claim.data) return { status: 500, body: { error: "Sincronização de pessoas indisponível." } };
  if (!claim.data.run) return { status: 200, body: { ok: true, skipped: claim.data.reason } };

  const pulled: Record<string, number> = {};
  const pushed: Record<string, number> = {};
  const totals = { pages: 0, events: 0, errors: 0, mode: "changes", push_sent: 0, push_configured: pessoasWriteConfigured(env) };
  let cursor = Number(claim.data.cursor) || 0;
  let failure: string | null = null;
  let pushFailure: string | null = null;
  let needsSnapshot = false;

  const runSnapshot = async () => {
    totals.mode = "snapshot";
    const s = await callWopRpc(readEnv(env), "wop_pa_people_snapshot", {}, fetchImpl);
    if (s.ok === false) throw new Error(`wop:${s.error}`.slice(0, 120));
    if (!s.data || !Array.isArray(s.data.people)) throw new Error("resposta_invalida");
    const applied = await ctx.admin.rpc("pa_people_apply_snapshot", { p_snap: s.data });
    if (applied.error) throw new Error(`apply_snapshot:${applied.error.message}`.slice(0, 120));
    sumInto(pulled, applied.data?.results);
    totals.errors += applied.data?.errors ?? 0;
    cursor = Number(s.data.cursor) || cursor;
  };

  try {
    // 1) Wop -> PA (primeiro): resolve os casos em que o Wop é mais novo; os do PA mais novos continuam pendentes e são enviados abaixo.
    if (opts.full || !claim.data.has_snapshot) {
      await runSnapshot();
    } else {
      for (let page = 0; page < MAX_PAGES; page++) {
        const r = await callWopRpc(readEnv(env), "wop_pa_people_changes", { p_since: cursor, p_limit: PAGE_LIMIT }, fetchImpl);
        if (r.ok === false) throw new Error(`wop:${r.error}`.slice(0, 120));
        const d = r.data;
        if (d?.full_resync_required) { await runSnapshot(); break; }
        if (!Array.isArray(d?.events)) throw new Error("resposta_invalida");
        totals.pages++;
        totals.events += d.events.length;
        const applied = await ctx.admin.rpc("pa_people_apply_events", { p_events: d.events, p_next_cursor: Number(d.next_cursor) });
        if (applied.error) throw new Error(`apply_events:${applied.error.message}`.slice(0, 120));
        sumInto(pulled, applied.data?.results);
        if ((applied.data?.errors ?? 0) > 0) { totals.errors += applied.data.errors; break; } // cursor não avançou
        cursor = Number(d.next_cursor) || cursor;
        if (!d.has_more) break;
      }
    }

    // 2) PA -> Wop: só as pessoas com edição pendente, só os campos de identidade.
    if (pessoasWriteConfigured(env)) {
      for (let i = 0; i < MAX_PUSH_BATCHES; i++) {
        const b = await ctx.admin.rpc("pa_people_push_batch", { p_limit: PUSH_LIMIT });
        if (b.error) throw new Error(`push_batch:${b.error.message}`.slice(0, 120));
        const batch: any[] = Array.isArray(b.data) ? b.data : [];
        if (!batch.length) break;
        const w = await callWopRpc(writeEnv(env), "wop_pa_people_apply", { p_people: batch }, fetchImpl);
        if (w.ok === false) { pushFailure = w.error; break; } // continua pendente; tenta de novo no próximo sync
        const sentAt = new Map<string, string>(batch.map(p => [String(p.pa_person_id), String(p.updated_at)]));
        const results = (Array.isArray(w.data?.results) ? w.data.results : [])
          .filter((x: any) => sentAt.has(String(x?.pa_person_id)))
          .map((x: any) => ({
            pa_person_id: x.pa_person_id,
            wop_member_id: x.wop_member_id ?? null,
            result: String(x.result ?? "error"),
            sent_updated_at: sentAt.get(String(x.pa_person_id))
          }));
        if (!results.length) { pushFailure = "O Wop respondeu sem resultados."; break; }
        const fin = await ctx.admin.rpc("pa_people_push_result", { p_results: results });
        if (fin.error) throw new Error(`push_result:${fin.error.message}`.slice(0, 120));
        totals.push_sent += results.length;
        for (const x of results) pushed[x.result] = (pushed[x.result] || 0) + 1;
        if (results.some((x: any) => x.result === "conflict_wop_wins")) needsSnapshot = true;
        if (batch.length < PUSH_LIMIT) break;
      }
    }

    // 3) Se o Wop era mais novo em alguma pessoa que o PA tentou enviar, o evento dele já foi consumido antes: busca o estado atual.
    if (needsSnapshot && !pushFailure) await runSnapshot();
  } catch (e: any) {
    failure = String(e?.message || "erro").slice(0, 120);
  }

  const status = failure ? "erro" : pushFailure ? "parcial" : totals.errors > 0 ? "parcial" : "ok";
  await ctx.admin.rpc("pa_people_sync_finish", { p_status: status, p_error: failure ?? pushFailure });
  if (failure) return { status: 502, body: { error: "Não foi possível sincronizar as pessoas com o Wop.", mode: totals.mode } };
  return {
    status: 200,
    body: {
      ok: status === "ok", status, cursor, ...totals,
      pulled, pushed,
      push_error: pushFailure ? (/recusou a chave/i.test(pushFailure) ? "chave_recusada" : "envio_falhou") : null, // o detalhe fica só em pa_people_sync_state.last_error
      changed: (pulled.created || 0) + (pulled.updated || 0) + (pulled.deactivated || 0) + (pulled.absent_deactivated || 0)
    }
  };
}
