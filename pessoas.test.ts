// Rodar: npx tsx pessoas.test.ts  (sem rede, sem banco: Wop e Supabase simulados)
import assert from "node:assert/strict";
import { wopPessoasSync, pessoasReadConfigured, pessoasWriteConfigured } from "./functions/api/integrations/_wopPessoas";

let n = 0;
const t = async (name: string, fn: () => Promise<void> | void) => { await fn(); n++; console.log("ok -", name); };

const ENV = { WOP_SUPABASE_URL: "https://wop.example.co", WOP_SUPABASE_ANON_KEY: "anon", WOP_SYNC_KEY: "read_key", WOP_PEOPLE_KEY: "write_key" };
const ENV_READ = { WOP_SUPABASE_URL: ENV.WOP_SUPABASE_URL, WOP_SUPABASE_ANON_KEY: "anon", WOP_SYNC_KEY: "read_key" };
const UID = "11111111-1111-4111-8111-111111111111";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const W1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function fakeAdmin(o: { role?: string; claim?: any; batches?: any[][]; applyEvents?: any; applySnap?: any } = {}) {
  const calls: Array<{ fn: string; args: any }> = [];
  const batches = [...(o.batches ?? [[]])];
  const admin: any = {
    from: () => ({ select: () => ({ or: () => ({ limit: async () => ({ data: [{ role: o.role ?? "user" }] }) }) }) }),
    rpc: async (fn: string, args: any) => {
      calls.push({ fn, args });
      if (fn === "pa_people_sync_claim") return { data: o.claim ?? { run: true, cursor: 5, has_snapshot: true }, error: null };
      if (fn === "pa_people_apply_events") return { data: o.applyEvents ?? { results: { updated: 1 }, errors: 0 }, error: null };
      if (fn === "pa_people_apply_snapshot") return { data: o.applySnap ?? { results: { created: 2, absent_deactivated: 1 }, errors: 0 }, error: null };
      if (fn === "pa_people_push_batch") return { data: batches.shift() ?? [], error: null };
      if (fn === "pa_people_push_result") return { data: { ok: args.p_results.length }, error: null };
      return { data: null, error: null };
    }
  };
  return { admin, calls };
}

// Wop simulado: responde por função e confere a chave usada em cada uma.
function wop(o: { pages?: any[]; push?: any; log?: string[]; snapCursor?: number } = {}) {
  const pages = [...(o.pages ?? [{ events: [], next_cursor: 5, has_more: false }])];
  return async (url: any, init: any) => {
    const fn = String(url).split("/rpc/")[1];
    o.log?.push(fn);
    const body = JSON.parse(init.body);
    if (fn === "wop_pa_people_apply") assert.equal(body.p_key, "write_key"); else assert.equal(body.p_key, "read_key");
    assert.equal(init.headers.apikey, "anon");
    if (fn === "wop_pa_people_snapshot") return new Response(JSON.stringify({ cursor: o.snapCursor ?? 42, people: [{ wop_member_id: W1 }] }), { status: 200 });
    if (fn === "wop_pa_people_changes") {
      const p = pages.shift();
      if (p === "401") return new Response("{}", { status: 401 });
      return new Response(JSON.stringify(p), { status: 200 });
    }
    if (fn === "wop_pa_people_apply") {
      if (o.push === "401") return new Response("{}", { status: 401 });
      return new Response(JSON.stringify(typeof o.push === "function" ? o.push(body) : o.push), { status: 200 });
    }
    throw new Error("chamada inesperada " + fn);
  };
}

await t("configuração: leitura e escrita são separadas", () => {
  assert.equal(pessoasReadConfigured({}), false);
  assert.equal(pessoasReadConfigured(ENV_READ), true);
  assert.equal(pessoasWriteConfigured(ENV_READ), false);
  assert.equal(pessoasWriteConfigured(ENV), true);
});

await t("sem configuração: 503 e nenhuma chamada", async () => {
  const { admin, calls } = fakeAdmin();
  const r = await wopPessoasSync({ userId: UID, admin }, {}, {}, wop());
  assert.equal(r.status, 503); assert.equal(calls.length, 0);
});

await t("force/full exigem admin do PA", async () => {
  const { admin, calls } = fakeAdmin({ role: "user" });
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, { force: true }, wop());
  assert.equal(r.status, 403); assert.equal(calls.length, 0);
});

await t("claim recusado (recente): não chama o Wop", async () => {
  const { admin } = fakeAdmin({ claim: { run: false, reason: "recent" } });
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ log }));
  assert.equal(r.status, 200); assert.equal(r.body.skipped, "recent"); assert.equal(log.length, 0);
});

await t("sem snapshot: aplica o snapshot completo e termina ok", async () => {
  const { admin, calls } = fakeAdmin({ claim: { run: true, cursor: 0, has_snapshot: false } });
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ log }));
  assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.mode, "snapshot");
  assert.equal(r.body.changed, 3); // 2 criadas + 1 ausente desativada
  assert.deepEqual(log, ["wop_pa_people_snapshot"]);
  assert.equal(calls.find(c => c.fn === "pa_people_sync_finish")!.args.p_status, "ok");
});

await t("feed normal: aplica eventos, avança cursor e não envia nada sem pendências", async () => {
  const { admin, calls } = fakeAdmin();
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ log, pages: [{ events: [{ op: "upsert" }], next_cursor: 9, has_more: false }] }));
  assert.equal(r.body.ok, true); assert.equal(r.body.cursor, 9); assert.equal(r.body.events, 1);
  assert.deepEqual(log, ["wop_pa_people_changes"]);
  assert.equal(calls.find(c => c.fn === "pa_people_apply_events")!.args.p_next_cursor, 9);
});

await t("full_resync_required: troca para snapshot", async () => {
  const { admin } = fakeAdmin();
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ log, pages: [{ full_resync_required: true, events: [], next_cursor: 0, has_more: false }] }));
  assert.equal(r.body.mode, "snapshot"); assert.deepEqual(log, ["wop_pa_people_changes", "wop_pa_people_snapshot"]);
});

await t("erro ao aplicar evento: cursor não avança e fica 'parcial'", async () => {
  const { admin, calls } = fakeAdmin({ applyEvents: { results: { error: 1 }, errors: 1 } });
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ pages: [{ events: [{}], next_cursor: 9, has_more: true }] }));
  assert.equal(r.body.status, "parcial"); assert.equal(r.body.cursor, 5);
  assert.equal(calls.filter(c => c.fn === "pa_people_apply_events").length, 1); // parou na primeira página
});

await t("Wop recusa a chave de leitura: 502 sem vazar detalhe e status 'erro'", async () => {
  const { admin, calls } = fakeAdmin();
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ pages: ["401"] }));
  assert.equal(r.status, 502); assert.ok(!JSON.stringify(r.body).includes("read_key"));
  assert.equal(calls.find(c => c.fn === "pa_people_sync_finish")!.args.p_status, "erro");
});

await t("envio PA -> Wop: manda só identidade, usa a chave de escrita e devolve resultados com a hora enviada", async () => {
  const batch = [
    { pa_person_id: P1, wop_member_id: null, community: "vida", name: "Ana", formative_level: "T1", active: true, pa_mission_id: "m1", updated_at: "2026-10-24T10:00:00+00:00" },
    { pa_person_id: P2, wop_member_id: W1, community: "alianca", name: "Bia", formative_level: "P1", active: false, pa_mission_id: "m1", updated_at: "2026-10-24T10:01:00+00:00" }
  ];
  const { admin, calls } = fakeAdmin({ batches: [batch] });
  let sent: any = null;
  const push = (body: any) => { sent = body; return { results: [
    { pa_person_id: P1, wop_member_id: W1, result: "created" },
    { pa_person_id: P2, wop_member_id: W1, result: "conflict_wop_wins" }
  ] }; };
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ push, log }));
  assert.equal(r.body.ok, true); assert.equal(r.body.push_sent, 2);
  for (const p of sent.p_people) for (const k of Object.keys(p)) assert.ok(["pa_person_id","wop_member_id","community","name","formative_level","active","pa_mission_id","updated_at"].includes(k), "campo inesperado " + k);
  const res = calls.find(c => c.fn === "pa_people_push_result")!.args.p_results;
  assert.equal(res[0].sent_updated_at, "2026-10-24T10:00:00+00:00"); assert.equal(res[1].result, "conflict_wop_wins");
  // conflito perdido no Wop: busca o estado atual pelo snapshot
  assert.deepEqual(log, ["wop_pa_people_changes", "wop_pa_people_apply", "wop_pa_people_snapshot"]);
});

await t("sem chave de escrita: recebe do Wop, não tenta enviar e avisa", async () => {
  const { admin, calls } = fakeAdmin({ batches: [[{ pa_person_id: P1, updated_at: "x" }]] });
  const log: string[] = [];
  const r = await wopPessoasSync({ userId: UID, admin }, ENV_READ, {}, wop({ log }));
  assert.equal(r.body.push_configured, false); assert.deepEqual(log, ["wop_pa_people_changes"]);
  assert.equal(calls.filter(c => c.fn === "pa_people_push_batch").length, 0);
});

await t("Wop recusa a chave de escrita: pendências ficam, status 'parcial', erro genérico ao navegador", async () => {
  const { admin, calls } = fakeAdmin({ batches: [[{ pa_person_id: P1, updated_at: "2026-10-24T10:00:00+00:00" }]] });
  const r = await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ push: "401" }));
  assert.equal(r.status, 200); assert.equal(r.body.ok, false); assert.equal(r.body.status, "parcial"); assert.equal(r.body.push_error, "chave_recusada");
  assert.equal(calls.filter(c => c.fn === "pa_people_push_result").length, 0);
  assert.ok(!JSON.stringify(r.body).includes("write_key"));
});

await t("resultado do Wop de pessoa que não foi enviada é ignorado", async () => {
  const { admin, calls } = fakeAdmin({ batches: [[{ pa_person_id: P1, updated_at: "2026-10-24T10:00:00+00:00" }]] });
  const push = () => ({ results: [{ pa_person_id: P1, wop_member_id: W1, result: "created" }, { pa_person_id: P2, wop_member_id: W1, result: "created" }] });
  await wopPessoasSync({ userId: UID, admin }, ENV, {}, wop({ push }));
  assert.equal(calls.find(c => c.fn === "pa_people_push_result")!.args.p_results.length, 1);
});

console.log(`\n${n} testes passaram`);
