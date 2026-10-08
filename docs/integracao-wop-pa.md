# PA ← Wop (T5a): como trocar a fonte do PA com segurança

## O que mudou
- O PA agora sabe consumir o feed do Wop (contrato v2) além do feed do PO. Quem decide é `PA_SYNC_SOURCE` (Cloudflare): `po` (padrão) ou `wop`. Sem a variável, nada muda.
- Wop chamado: `wop_pa_changes(p_key, p_since, p_limit)` e `wop_pa_snapshot_full(p_key)` (anon + chave de app `pa`). Cursor = `seq`.
- Segredos do PA (Cloudflare Secrets, nunca VITE_): `WOP_SUPABASE_URL`, `WOP_SUPABASE_ANON_KEY`, `WOP_SYNC_KEY`. As do PO continuam até a virada.
- Cursor e snapshot de cada fonte são separados. Trocar de fonte (nos dois sentidos) força snapshot completo da fonte nova, dentro do `claim` (com trava de linha): a troca é atômica e reversível.

## Regra de conflito PO × Wop (enquanto o PO ainda for dono do PO)
1. Em cada momento só UMA fonte alimenta o PA (a do `PA_SYNC_SOURCE`). Não há mistura.
2. Com fonte = wop, o cadastro que vale no PA é o do Wop. Mudança feita só no PO não chega ao PA (nem ao Wop, se o "Sync PO" do Wop não estiver configurado).
3. Antes de virar: o Wop precisa estar com os dados do PO (Sync PO do Wop configurado e rodado) e com os vínculos do PA aprovados.
4. Escopo: nível maior ou igual com escopo não mapeado = nada muda; nível menor cai para user; admin local nunca muda.
5. Diferenças da fonte Wop: quem não aparece no Wop NÃO perde acesso (só `ativo=false` desativa); coordenador de setor mantém o setor atual do PA até o Wop enviar `allowed_sectors`.

## Passo a passo (cada passo é reversível)
1. **Wop**: aplicar `migration_wop_t5a_feed_resync.sql` (e `wop_t5a_tests.sql`). Conferir que existem os wrappers: `select proname, pg_get_function_arguments(oid) from pg_proc where proname in ('wop_pa_changes','wop_pa_snapshot_full');`
2. **Wop**: emitir a chave do PA: `select public.hub_issue_key('pa', 'PA Shalom', 60);` e guardar a chave direto no Cloudflare do PA (`WOP_SYNC_KEY`).
3. **PA**: rodar `migration_task15_wop_feed_consumer.sql` e depois `task15_tests.sql` (esperado `TESTES_OK`). Publicar o código novo. Ainda em `po`.
4. **Vínculos**: rodar `wop_seed_pa_links.sql` no PA, colar o resultado no Wop, aprovar em Hub > Vínculos.
5. **Simular**: no PA, botão "Sync PO" > "Simular (Wop)". Nada é gravado. Olhar: rebaixados (esperado 0 ou só os conhecidos), sem vínculo, nomes que mudariam.
6. **Virar**: pôr `PA_SYNC_SOURCE=wop` e republicar. No PA: "Ressincronizar tudo" (faz o snapshot do Wop). Conferir o status (Fonte: Wop).
7. **Voltar (rollback)**: `PA_SYNC_SOURCE=po` (ou apagar) e republicar; o próximo sync refaz o snapshot do PO. Rollback do banco só se precisar: `rollback_task15_wop_feed_consumer.sql` (depois de tirar a variável).
