# Migrations do PA Shalom (Supabase ref chnbkrimpsjbcokqnixs)

Ordem de aplicação (todas já aplicadas no banco de produção; todas idempotentes):
01_rls → 02_schema → 03_members → 04_actions_tasks → 05_daily_tasks → 13_revoke_anon_exec → 13b_block_done_with_open_tasks → 14_pa_integration_contract → 11b_po_sync_consumer (aplicada em 07/10/2026 como task11b_po_sync_consumer).

Os arquivos 01 a 05 foram exportados do próprio banco (supabase_migrations.schema_migrations) e conferidos por hash.
O `SUPABASE_SETUP.sql` na raiz é o schema-base; rode as migrations depois dele.
