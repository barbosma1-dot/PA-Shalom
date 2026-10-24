import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { wopResource } from "./functions/api/integrations/_wop";
import { wopEstruturaSync, wopConviteSolicitar, wopConviteStatus } from "./functions/api/integrations/_wopEstrutura";
import { poBudget } from "./functions/api/integrations/_po";
import { poSync } from "./functions/api/integrations/_posync";
import { wopPessoasSync } from "./functions/api/integrations/_wopPessoas";
import { benfeitorProvidencia } from "./functions/api/integrations/_benfeitor";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const supabaseUrl = process.env.VITE_SUPABASE_URL || "https://placeholder-project.supabase.co";
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "placeholder-anon-key";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key";
const adminSupabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Autentica o chamador; a autoridade por alvo/escopo é decidida no banco
  // (pa_can_manage_user / pa_can_assign_scope) com o JWT do próprio chamador.
  const checkManager = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "No authorization header" });

    const token = authHeader.split(" ")[1];
    const { data: { user }, error } = await adminSupabase.auth.getUser(token);

    if (error || !user) return res.status(401).json({ error: "Invalid token" });

    res.locals.user = user;
    res.locals.caller = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });
    next();
  };

  const PROFILE_FIELDS = [
    "role", "regional_id", "mission_id", "sector_id", "phone", "avatar",
    "is_mission_responsible", "sector_limits"
  ];

  // API Admin Routes
  app.post("/api/admin/change-password", checkManager, async (req, res) => {
    const { userId, newPassword } = req.body;
    if (!userId || !newPassword) return res.status(400).json({ error: "Missing parameters" });
    if (String(newPassword).length < 6) return res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres" });

    const { data: allowed, error: rpcError } = await res.locals.caller.rpc("pa_can_manage_user", { uid: userId });
    if (rpcError) return res.status(500).json({ error: rpcError.message });
    if (allowed !== true) return res.status(403).json({ error: "Sem autoridade para alterar a senha deste usuário" });

    const { error } = await adminSupabase.auth.admin.updateUserById(userId, {
      password: newPassword
    });

    if (error) return res.status(500).json({ error: error.message });
    res.json({ message: "Password updated successfully" });
  });

  app.delete("/api/admin/users/:id", checkManager, async (req, res) => {
    const userId = req.params.id;
    if (userId === res.locals.user.id) {
      return res.status(403).json({ error: "Você não pode excluir o próprio usuário" });
    }

    const { data: allowed, error: rpcError } = await res.locals.caller.rpc("pa_can_manage_user", { uid: userId });
    if (rpcError) return res.status(500).json({ error: rpcError.message });
    if (allowed !== true) return res.status(403).json({ error: "Sem autoridade para excluir este usuário" });

    // 1. Delete from auth.users
    const { error: authError } = await adminSupabase.auth.admin.deleteUser(userId);
    if (authError) return res.status(500).json({ error: authError.message });

    // 2. Delete from public.users (though RLS/triggers might handle it, we ensure it here)
    const { error: publicError } = await adminSupabase
      .from("users")
      .delete()
      .eq("id", userId);

    if (publicError) return res.status(500).json({ error: publicError.message });

    res.json({ message: "User deleted successfully" });
  });

  app.post("/api/admin/users", checkManager, async (req, res) => {
    const { email, password, name } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: "Email, password and name are required" });
    }

    const profileData: Record<string, any> = {};
    for (const f of PROFILE_FIELDS) {
      if (req.body[f] !== undefined) profileData[f] = req.body[f] === "" ? null : req.body[f];
    }
    profileData.role = profileData.role || "user";

    const { data: allowed, error: rpcError } = await res.locals.caller.rpc("pa_can_assign_scope", {
      p_role: profileData.role,
      p_regional: profileData.regional_id ?? null,
      p_mission: profileData.mission_id ?? null,
      p_sector: profileData.sector_id ?? null
    });
    if (rpcError) return res.status(500).json({ error: rpcError.message });
    if (allowed !== true) {
      return res.status(403).json({ error: "Sem autoridade para criar usuário com este papel/escopo" });
    }

    const emailNormalized = String(email).trim().toLowerCase();

    // 1. Create in auth.users
    const { data: authUser, error: authError } = await adminSupabase.auth.admin.createUser({
      email: emailNormalized,
      password,
      email_confirm: true,
      user_metadata: { name }
    });

    if (authError) return res.status(500).json({ error: authError.message });

    // 2. Create in public.users
    const { error: publicError } = await adminSupabase
      .from("users")
      .insert({
        id: authUser.user.id,
        email: emailNormalized,
        name,
        ...profileData
      });

    if (publicError) {
      // Rollback auth creation if profile fails
      await adminSupabase.auth.admin.deleteUser(authUser.user.id);
      return res.status(500).json({ error: publicError.message });
    }

    res.json({ user: authUser.user });
  });

  // Integração Wop (somente leitura); a mesma lógica roda nas Functions do Cloudflare.
  app.get("/api/integrations/wop/:resource", checkManager, async (req, res) => {
    const resource = req.params.resource;
    if (resource !== "members" && resource !== "indicators") {
      return res.status(404).json({ error: "Not found" });
    }
    const out = await wopResource(
      resource,
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any
    );
    res.status(out.status).json(out.body);
  });

  // Integrações PO e Benfeitor da Paz (somente leitura); mesma lógica das Functions do Cloudflare.
  app.get("/api/integrations/po/budget", checkManager, async (req, res) => {
    const out = await poBudget(
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any,
      typeof req.query.year === "string" ? req.query.year : null
    );
    res.status(out.status).json(out.body);
  });

  // Tarefa 11b: sincronização com o feed do PO (mesma lógica da Function do Cloudflare).
  app.post("/api/integrations/po/sync", checkManager, async (req, res) => {
    const out = await poSync(
      { userId: res.locals.user.id, admin: adminSupabase },
      process.env as any,
      { force: req.query.force === "1", full: req.query.full === "1", dry: req.query.dry === "1" }
    );
    res.status(out.status).json(out.body);
  });

  // Tarefa 16: pessoas da Comunidade de Vida e da Aliança (Wop <-> PA); mesma lógica da Function do Cloudflare.
  app.post("/api/integrations/wop/pessoas/sync", checkManager, async (req, res) => {
    const out = await wopPessoasSync(
      { userId: res.locals.user.id, admin: adminSupabase },
      process.env as any,
      { force: req.query.force === "1", full: req.query.full === "1" }
    );
    res.status(out.status).json(out.body);
  });

  app.get("/api/integrations/benfeitor/providencia", checkManager, async (req, res) => {
    const out = await benfeitorProvidencia(
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any,
      typeof req.query.year === "string" ? req.query.year : null
    );
    res.status(out.status).json(out.body);
  });

  // Estrutura do Wop (espelho no PA) e solicitação de códigos de convite; mesma lógica das Functions do Cloudflare.
  app.post("/api/integrations/wop/estrutura/sync", checkManager, async (req, res) => {
    const out = await wopEstruturaSync(
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any
    );
    res.status(out.status).json(out.body);
  });

  app.post("/api/integrations/wop/convite", checkManager, async (req, res) => {
    const out = await wopConviteSolicitar(
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any,
      req.body
    );
    res.status(out.status).json(out.body);
  });

  app.post("/api/integrations/wop/convite/status", checkManager, async (req, res) => {
    const out = await wopConviteStatus(
      { userId: res.locals.user.id, caller: res.locals.caller, admin: adminSupabase },
      process.env as any,
      req.body
    );
    res.status(out.status).json(out.body);
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(err => {
  console.error("Failed to start server:", err);
});
