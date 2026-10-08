# PROMPT DE CONTINUAÇÃO — Hub de usuários no Wop (T5a entregue: PA consome o feed do Wop → pendências e T5b)

CONTEXTO
Comunidade Católica Shalom. Apps (Cloudflare Pages + Supabase + React/TS): PO, Wop, PA, Benfeitor da Paz, Portal Shalom (SSO), EvanSh e Adoração Sh. Níveis: admin (técnico), regional_coordinator, mission_coordinator, sector_coordinator, user. Função = rótulo (38), nunca concede privilégio. Área: financeiro | apostolico | formativo | nulo.
Objetivo: o Wop é o dono do cadastro de usuários e publica o feed (contrato v2: ids canônicos do Wop + app_ref por app + funcao por slug; cursor = seq; wrappers wop_<app>_changes(p_key,p_since,p_limit) e wop_<app>_snapshot_full(p_key)).

REGRAS DE TRABALHO
- Uma tarefa por vez. Ler os arquivos reais antes de codar; não inventar contratos.
- Entregar só arquivos modificados, separados e completos (sem trechos e sem ZIP).
- Nunca usar a service role de um app em outro. Chaves só em Cloudflare Secrets (nunca VITE_).
- Admin local nunca é alterado pelo feed. Nível maior ou igual com escopo não mapeado = nada muda; nível menor cai para user. Idempotente; cursor só avança sem erro.
- Ao final de CADA tarefa: o que foi feito, o que está pendente e novo prompt de continuação.

ESTADO
- T1 a T4b aplicadas no banco do Wop (tela T4b entregue; publicar e testar como admin ainda pendente).
- T5a (lado Wop): migration_wop_t5a_feed_resync.sql (+ rollback e testes) — full_resync_required em hub_feed_changes. Confirmar se foi aplicada.
- T5a (lado PA), ENTREGUE, ainda NÃO aplicada nem publicada: migrations/migration_task15_wop_feed_consumer.sql, rollback_task15_wop_feed_consumer.sql, task15_tests.sql, wop_seed_pa_links.sql; functions/api/integrations/_posync.ts, po/sync.ts, server.ts, posync.test.ts (17 testes passaram), src/lib/poSync.ts, src/PoSyncAdminButton.tsx; docs/integracao-wop-pa.md (passo a passo e rollback).
  - Fonte por PA_SYNC_SOURCE (po padrão | wop); segredos WOP_SUPABASE_URL, WOP_SUPABASE_ANON_KEY, WOP_SYNC_KEY; cursor/snapshot separados por fonte; troca de fonte reinicia o snapshot; simulação ?dry=1 (botão "Simular (Wop)") desfaz tudo e devolve só contagens.
  - Fonte Wop: ausente do snapshot NÃO perde acesso; coordenador de setor mantém o setor atual (o Wop ainda não envia allowed_sectors).
- Não rodei SQL real (sem Postgres aqui): task15_tests.sql precisa ser rodado no banco do PA; npm run build do PA ainda não rodou.

PENDENTE (ordem)
1. Aplicar T5a Wop; conferir wrappers wop_pa_changes / wop_pa_snapshot_full (select em pg_proc, ver docs/integracao-wop-pa.md); emitir chave 'pa'.
2. Aplicar migration_task15 + task15_tests.sql no PA (esperado TESTES_OK); copiar os arquivos; npm run build; publicar (ainda em po).
3. Wop: configurar o "Sync PO" do Wop (hoje "não configurada") e rodar, para o Wop ter os dados do PO antes da virada. Cadastrar as demais regionais (Wop tem 1) e setores (0); rodar wop_seed_pa_links.sql e aprovar os vínculos do PA no Hub.
4. Simular no PA e colar o resultado (rebaixados, sem vínculo, nomes). Só então virar PA_SYNC_SOURCE=wop.
5. Publicar a tela do Hub (T4b), entrada de coordenadores na tela de usuários, login bloqueando inativo, áreas das funções Casa CVida/Alimentação CVida/Pastor do GO, 3º admin do EvanSh.
6. allowed_sectors no Wop (setor por usuário) — destrava coordenador de setor novo via feed.

TAREFA T5b — PO passa a consumir o feed do Wop (hoje o PO é dono da identidade). Preciso do resultado destas consultas no SQL Editor do PO: pg_get_functiondef de po_sync_changes_core, po_sync_snapshot_core, po_key_ok, po_key_throttle; e `select app, direction, scopes, active, name from public.po_integration_keys;` (sem key_hash); e um print de uma linha aprovada de po_external_links. Primeiro: confirmar o que falta, propor o desenho (preservar o fluxo de aprovação po_external_links, troca atômica e reversível como no PA) e só depois escrever código.
