// Rodar: npx tsx pwa.test.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

let n = 0;
const out: Promise<void>[] = [];
const t = (name: string, fn: () => void | Promise<void>) => {
  out.push((async () => { await fn(); n++; console.log("ok -", name); })());
};
const pngSize = (f: string) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// ---------- manifest ----------
const man = JSON.parse(fs.readFileSync("public/manifest.json", "utf8"));
t("manifest: todos os ícones existem e têm o tamanho declarado", () => {
  for (const i of man.icons) {
    const [w, h] = pngSize("public" + i.src);
    assert.equal(`${w}x${h}`, i.sizes, i.src);
  }
});
t("manifest: 192 e 512 'any' + 192 e 512 'maskable' (separados)", () => {
  const has = (s: string, p: string) => man.icons.some((i: any) => i.sizes === s && i.purpose === p);
  assert.ok(has("192x192", "any") && has("512x512", "any") && has("192x192", "maskable") && has("512x512", "maskable"));
  assert.ok(!man.icons.some((i: any) => /any maskable|maskable any/.test(i.purpose || "")));
});
t("manifest: id, scope, start_url, cores e nenhum recurso externo", () => {
  assert.equal(man.id, "/"); assert.equal(man.scope, "/"); assert.equal(man.start_url, "/");
  assert.equal(man.display, "standalone"); assert.equal(man.theme_color, "#032756");
  assert.ok(!/https?:\/\//.test(JSON.stringify(man)));
});
t("badge é PNG RGBA 96x96", () => {
  assert.deepEqual(pngSize("public/icons/badge-96.png"), [96, 96]);
  assert.equal(fs.readFileSync("public/icons/badge-96.png")[25], 6); // color type 6 = RGBA
});
t("sw.js e index.html sem picsum nem URL externa; index.html não desregistra o SW", () => {
  const sw = fs.readFileSync("public/sw.js", "utf8");
  assert.ok(!/picsum|https?:\/\//.test(sw));
  const html = fs.readFileSync("index.html", "utf8");
  assert.ok(!/unregister|getRegistrations/.test(html));
});

// ---------- sw.js em ambiente simulado ----------
const ORIGIN = "https://pa.example.org";
function makeSw(opts: { online?: boolean; clients?: any[] } = {}) {
  const store = new Map<string, Map<string, any>>();
  const listeners: Record<string, Function> = {};
  const state = { online: opts.online ?? true, opened: [] as string[], shown: [] as any[], fetched: [] as string[] };
  const mkRes = (body: string, ct = "text/plain", status = 200) => {
    const r: any = new Response(body, { status, headers: { "content-type": ct } });
    Object.defineProperty(r, "type", { value: "basic" });
    return r;
  };
  const cacheApi = {
    keys: async () => [...store.keys()],
    delete: async (k: string) => store.delete(k),
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name)!;
      const key = (x: any) => (typeof x === "string" ? new URL(x, ORIGIN).href : x.url);
      return {
        match: async (x: any) => { const h = m.get(key(x)); return h ? h.clone() : undefined; },
        put: async (x: any, r: any) => { m.set(key(x), r); },
        add: async (x: any) => { m.set(key(x), mkRes("x", "image/png")); },
      };
    },
  };
  const self: any = {
    location: { origin: ORIGIN },
    addEventListener: (ev: string, fn: Function) => { listeners[ev] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: async () => {},
      matchAll: async () => opts.clients ?? [],
      openWindow: async (u: string) => { state.opened.push(u); },
    },
    registration: { showNotification: async (title: string, o: any) => { state.shown.push({ title, o }); } },
  };
  const ctx = vm.createContext({
    self, caches: cacheApi, URL, Response, Promise, console,
    fetch: async (req: any) => {
      const u = typeof req === "string" ? req : req.url; state.fetched.push(u);
      if (!state.online) throw new TypeError("offline");
      const p = new URL(u).pathname;
      if (p.startsWith("/assets/missing")) return mkRes("<html>spa</html>", "text/html");
      if (p.endsWith(".js")) return mkRes("js", "text/javascript");
      return mkRes("<html>app</html>", "text/html");
    },
  });
  vm.runInContext(fs.readFileSync("public/sw.js", "utf8"), ctx);
  const dispatchFetch = async (url: string, o: { method?: string; mode?: string } = {}) => {
    let responded: Promise<any> | null = null;
    const ev = { request: { url, method: o.method ?? "GET", mode: o.mode ?? "no-cors", clone() { return this; } }, respondWith: (p: any) => { responded = Promise.resolve(p); } };
    listeners.fetch(ev);
    return responded ? await responded : null;
  };
  const wait = async (fn: Function, ev: any) => { let p: any; ev.waitUntil = (x: any) => { p = x; }; fn(ev); await p; };
  return { listeners, state, store, dispatchFetch, wait, mkRes };
}

t("sw: /api/*, POST e outra origem não são interceptados", async () => {
  const s = makeSw();
  assert.equal(await s.dispatchFetch(`${ORIGIN}/api/admin/users`), null);
  assert.equal(await s.dispatchFetch(`${ORIGIN}/assets/a.js`, { method: "POST" }), null);
  assert.equal(await s.dispatchFetch("https://abc.supabase.co/rest/v1/tasks"), null);
});
t("sw: nada de /api/ chega a ser guardado em cache", async () => {
  const s = makeSw();
  await s.dispatchFetch(`${ORIGIN}/api/integrations/po/budget?year=2026`);
  for (const m of s.store.values()) for (const k of m.keys()) assert.ok(!k.includes("/api/"));
});
t("sw: navegação online guarda o casco; offline serve o casco guardado", async () => {
  const s = makeSw();
  const r1 = await s.dispatchFetch(`${ORIGIN}/`, { mode: "navigate" });
  assert.equal(await r1.text(), "<html>app</html>");
  await new Promise((r) => setTimeout(r, 5));
  s.state.online = false;
  const r2 = await s.dispatchFetch(`${ORIGIN}/qualquer`, { mode: "navigate" });
  assert.equal(await r2.text(), "<html>app</html>");
});
t("sw: navegação offline sem casco devolve 503 em texto", async () => {
  const s = makeSw({ online: false });
  const r = await s.dispatchFetch(`${ORIGIN}/`, { mode: "navigate" });
  assert.equal(r.status, 503);
});
t("sw: /assets/ guardado e servido do cache offline; HTML do fallback de SPA não é guardado", async () => {
  const s = makeSw();
  await s.dispatchFetch(`${ORIGIN}/assets/index-abc.js`);
  await new Promise((r) => setTimeout(r, 5));
  s.state.online = false;
  const hit = await s.dispatchFetch(`${ORIGIN}/assets/index-abc.js`);
  assert.equal(await hit.text(), "js");
  const s2 = makeSw();
  await s2.dispatchFetch(`${ORIGIN}/assets/missing.js`);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal([...(s2.store.get("pa-shalom-static-v3-google")?.keys() ?? [])].filter((k) => k.includes("missing")).length, 0);
});
t("sw: activate apaga caches antigos (v1) e mantém os atuais", async () => {
  const s = makeSw();
  await (await import("node:util")).promisify(setImmediate)();
  s.store.set("pa-shalom-v1", new Map()); s.store.set("pa-shalom-static-v3-google", new Map());
  await s.wait(s.listeners.activate, {});
  assert.ok(!s.store.has("pa-shalom-v1")); assert.ok(s.store.has("pa-shalom-static-v3-google"));
});
t("sw: push usa ícones locais e destino só da mesma origem", async () => {
  const s = makeSw();
  const push = (payload: any) => s.wait(s.listeners.push, { data: { json: () => payload, text: () => "texto" } });
  await push({ title: "Oi", body: "B", url: "https://evil.example/x" });
  await push({ title: "Oi2", url: "/tarefas?id=1" });
  const [a, b] = s.state.shown;
  assert.equal(a.o.icon, "/icons/icon-192.png"); assert.equal(a.o.badge, "/icons/badge-96.png");
  assert.equal(a.o.data.url, ORIGIN + "/"); assert.equal(b.o.data.url, ORIGIN + "/tarefas?id=1");
});
t("sw: push com corpo que não é JSON não derruba o handler", async () => {
  const s = makeSw();
  await s.wait(s.listeners.push, { data: { json: () => { throw new Error("x"); }, text: () => "aviso simples" } });
  assert.equal(s.state.shown[0].o.body, "aviso simples"); assert.equal(s.state.shown[0].title, "PA Shalom");
});
t("sw: clique na notificação foca janela existente ou abre uma nova (nunca origem externa)", async () => {
  const focused: string[] = [];
  const win = { url: ORIGIN + "/", focus: async () => { focused.push("f"); return { url: ORIGIN + "/", navigate: async (u: string) => focused.push(u) }; } };
  const s = makeSw({ clients: [win] });
  await s.wait(s.listeners.notificationclick, { notification: { close() {}, data: { url: ORIGIN + "/tarefas" } } });
  assert.deepEqual(focused, ["f", ORIGIN + "/tarefas"]);
  const s2 = makeSw();
  await s2.wait(s2.listeners.notificationclick, { notification: { close() {}, data: { url: "https://evil.example/" } } });
  assert.deepEqual(s2.state.opened, [ORIGIN + "/"]);
});

Promise.all(out).then(() => console.log(`\n${n} cenários OK`)).catch((e) => { console.error("FALHOU:", e); process.exit(1); });
