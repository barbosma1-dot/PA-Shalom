# PA ← PO: sincronização contínua (Tarefa 11b)

O PO é a fonte única de identidade, nível, área e catálogo (regional, missão, setor). O PA **puxa** o feed do PO (`po_pa_changes` / `po_pa_snapshot_full`, contrato em `docs/integracao-sincronizacao.md` do PO). O PA nunca escreve no PO por este caminho.

## Quando sincroniza
1. **No login/abertura do app** (`startPoSyncOnLogin`): pede ao servidor do PA `POST /api/integrations/po/sync`. O banco limita a 1 execução por 60 s e uma por vez.
2. **Botão "Sync PO"** (canto inferior esquerdo, só admin do PA): "Sincronizar agora" (ignora os 60 s) e "Ressincronizar tudo" (snapshot completo).
3. **Tarefa agendada: NÃO existe.** O PA roda em Cloudflare Pages e o banco não tem `pg_cron`/`pg_net`. Enquanto ninguém abre o app, nada sincroniza. Para agendar de verdade seria preciso um Worker com Cron Trigger chamando o mesmo endpoint (decisão do dono).

## Endpoint
`POST /api/integrations/po/sync[?force=1|?full=1]` (Cloudflare Function `functions/api/integrations/po/sync.ts`; espelho em `server.ts`). Exige `Authorization: Bearer <JWT do Supabase do PA>`. `force`/`full` só para admin do PA (senão 403).
Respostas: `200 {ok,status,mode,cursor,pages,events,catalog_changed,users_changed,errors,me_changed}`; `200 {ok:true,skipped:"recent"|"running"}`; `503 {configured:false}`; `502 {error}` (genérico, sem corpo do PO); `403`.
`me_changed=true`: o nível/escopo do próprio usuário mudou; o app recarrega **uma vez** (anti-laço de 2 min).

## Variáveis (só servidor / Cloudflare Secrets; nunca `VITE_`)
`PO_SUPABASE_URL`, `PO_SUPABASE_ANON_KEY`, `PO_SYNC_KEY` (chave `pa`/`outbound`/`sync:read`, emitida no PO). Usa também `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` do próprio PA (já existentes).

## Banco do PA (migration `task11b_po_sync_consumer`)
Colunas: `users.area`, `users.po_synced_at`, `sectors.area` (CHECK financeiro|apostolico|formativo|nulo). Guardas: nem admin do PA edita `area`/`po_synced_at` pelo navegador (só a sincronização).
Tabelas (RLS ligado, sem acesso de API): `pa_po_sync_state` (cursor, snapshot feito, status, `running_since`), `pa_po_entity_map` (PO id ↔ id do PA, `active`), `pa_po_sync_log` (30 dias, sem e-mails).
RPCs (só `service_role`): `pa_po_sync_claim(force)`, `pa_po_apply_events(events, next_cursor)`, `pa_po_apply_snapshot(snapshot)`, `pa_po_sync_finish(status,error,mode)`. `pa_po_sync_status()` (admin do PA, sem e-mails).

## Regras aplicadas
- **Idempotente**: reaplicar o mesmo evento não muda nada; o cursor só avança (`greatest`) e só se não houve erro; qualquer erro por evento deixa o cursor onde estava e o status fica `parcial`.
- **Catálogo**: vínculo por **id** (`external_id` aprovado no PO = id do PA). Sem `external_id`, só entra no mapa (`pa_id` nulo), nada é criado nem alterado no PA. Com vínculo: renomeia (nome sem espaços sobrando; regional e setor só se o nome não colidir), muda a regional da missão e a `area` do setor. Setor do PA é global por nome: se vários setores do PO (missões diferentes) apontam para o mesmo, não renomeia e só aplica a área se todos concordarem. Remoção no PO = `active=false` no mapa; **nada é apagado no PA**.
- **Usuário**: casa por `external_user_id` = `users.id` ou `users.auth_id`; se não achar, por e-mail (lower). Não cria usuário. Aplica `role`, `area`, regional/missão/setor (convertidos pelo mapa). Setor com vários `allowed_sectors`: o PA só guarda um (`sector_id`), escolhe o de menor nome e o resto fica só no PO.
- **Segurança**: **admin local do PA nunca é alterado** nem criado pelo feed; `nivel` fora dos 4 válidos é ignorado. Se o escopo não está mapeado: nível igual/maior que o atual = nada muda (log); nível **menor** = cai para `user` na hora. `deactivate` ou saída do snapshot = `user` sem escopo, sem `area`, sem responsável de missão (acesso cai na mesma sincronização).
- **Snapshot**: recusa snapshot sem usuários quando já houve usuários sincronizados (`snapshot_vazio_recusado`).

## Operação (admin do PO e do PA)
1. PO: `select public.po_issue_integration_key('pa','outbound',array['sync:read'],'PA sync feed');` (a chave aparece uma vez).
2. PA (Cloudflare → Variables and Secrets): `PO_SUPABASE_URL`, `PO_SUPABASE_ANON_KEY` (a anon do PO) e `PO_SYNC_KEY` como Secret; redeploy.
3. PO: aprovar os vínculos de regional/missão/setor do `app='pa'` e os vínculos de usuário (`po_external_links`); sem isso o feed vem vazio de usuários e o catálogo sem `external_id`.
4. PA: abrir o app como admin → "Sync PO" → "Sincronizar agora"; conferir "Entidades sem vínculo" e o log.

## Limites conhecidos
- A restrição por **área** (financeiro/apostólico) fica **gravada** no PA, mas as políticas RLS do PA ainda **não** a usam para filtrar ações/metas: precisa de tarefa própria.
- Entidades desativadas no PO ficam só marcadas no mapa; o PA ainda as mostra (a interface não filtra por `active`).
- Sem vínculos de usuário aprovados no PO, ninguém é atualizado.
