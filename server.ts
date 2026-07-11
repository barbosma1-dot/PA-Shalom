import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const supabaseUrl = process.env.VITE_SUPABASE_URL || "https://placeholder-project.supabase.co";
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

  // Middleware to check if requester is admin
  const checkAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "No authorization header" });

    const token = authHeader.split(" ")[1];
    const { data: { user }, error } = await adminSupabase.auth.getUser(token);

    if (error || !user) return res.status(401).json({ error: "Invalid token" });

    // Check role in public.users
    const { data: userData, error: userError } = await adminSupabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .single();

    if (userError || userData.role !== 'admin') {
      return res.status(403).json({ error: "Not authorized as admin" });
    }

    next();
  };

  // API Admin Routes
  app.post("/api/admin/change-password", checkAdmin, async (req, res) => {
    const { userId, newPassword } = req.body;
    if (!userId || !newPassword) return res.status(400).json({ error: "Missing parameters" });

    const { data, error } = await adminSupabase.auth.admin.updateUserById(userId, {
      password: newPassword
    });

    if (error) return res.status(500).json({ error: error.message });
    res.json({ message: "Password updated successfully" });
  });

  app.delete("/api/admin/users/:id", checkAdmin, async (req, res) => {
    const userId = req.params.id;
    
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

  app.post("/api/admin/users", checkAdmin, async (req, res) => {
    const { email, password, name, ...profileData } = req.body;
    
    if (!email || !password || !name) {
      return res.status(400).json({ error: "Email, password and name are required" });
    }

    // 1. Create in auth.users
    const { data: authUser, error: authError } = await adminSupabase.auth.admin.createUser({
      email,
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
        email,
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
