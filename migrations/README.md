# Migrations do PA Shalom (Supabase ref chnbkrimpsjbcokqnixs)

Ordem de aplicação (todas já aplicadas no banco de produção; todas idempotentes):
01_rls → 02_schema → 03_members → 04_actions_tasks → 05_daily_tasks → 13_revoke_anon_exec → 13b_block_done_with_open_tasks.

Os arquivos 01 a 05 foram exportados do próprio banco (supabase_migrations.schema_migrations) e conferidos por hash.
O `SUPABASE_SETUP.sql` na raiz é o schema-base; rode as migrations depois dele.
