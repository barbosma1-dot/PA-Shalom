# Pessoas da Comunidade de Vida e da Aliança: PA ⇄ Wop (Tarefa 16)

## O que sincroniza
- **Wop ⇄ PA (nos dois sentidos):** nome, comunidade (Vida/Aliança), nível formativo, missão e ativo. Vale a edição **mais recente**.
- **Só no PA (nunca saem):** sexo, estado civil, residência, casal, filhos, notas, notas humana/vocacional e situação (exceto Ativo/Afastado, que acompanha o "ativo").
- Pessoa que some do Wop é **desativada** no PA, nunca apagada. Pessoa que vem do Wop **não pode ser apagada** no PA: o botão vira Desativar/Reativar.
- Pessoa criada à mão no PA é criada no Wop (precisa de missão com vínculo aprovado no Wop).

## Como funciona
1. Ao abrir uma missão em "Status da Missão" (e ao salvar uma pessoa), o PA chama `POST /api/integrations/wop/pessoas/sync`.
2. A Function (servidor) primeiro **busca** do Wop (`wop_pa_people_changes`, ou `wop_pa_people_snapshot` na primeira vez), depois **envia** as edições pendentes (`wop_pa_people_apply`).
3. O banco limita a 1 sincronização por minuto. Se uma edição for salva nesse intervalo, a tela tenta de novo após ~1 min; se fechar a tela, a próxima pessoa que abrir "Status da Missão" envia.
4. Cada pessoa mostra: *Sincronizado com o Wop*, *Aguardando envio ao Wop* ou o motivo do erro de envio.

## Chaves (só no Cloudflare Pages do PA, nunca VITE_)
| Segredo | Para quê | Situação |
|---|---|---|
| `WOP_SUPABASE_URL`, `WOP_SUPABASE_ANON_KEY` | endereço do Wop | já existem |
| `WOP_SYNC_KEY` | chave do app "pa": **ler** o feed de pessoas | já existe |
| `WOP_PEOPLE_KEY` | chave de **escrita** do PA no Wop | **falta emitir** |

Emitir a chave (admin do Wop, SQL Editor do Wop): `select public.wop_people_issue_key('PA Shalom');`  
Ela aparece uma única vez. Copie direto para o Cloudflare do PA como `WOP_PEOPLE_KEY` (Production) e publique de novo. Não cole no chat.  
Sem `WOP_PEOPLE_KEY` o PA só **recebe** do Wop; a tela avisa que o envio não está configurado.

## Ordem de entrega
1. Banco do PA: `migrations/migration_task16_people_sync.sql` (já aplicada e testada; `task16_tests.sql` → `TESTES_OK`).
2. Copiar os arquivos para o GitHub do PA e publicar.
3. Emitir e configurar `WOP_PEOPLE_KEY`.
4. Abrir "Status da Missão": a 1ª sincronização é um snapshot completo (a tabela de pessoas do PA está vazia, então só cria).
5. Teste de ida e volta: editar o nível de alguém no PA → aguardar ~1 min → conferir no Wop; editar o nome no Wop → "Sincronizar com o Wop" no PA.

## Voltar atrás
Tirar `WOP_PEOPLE_KEY` para o envio; publicar a versão anterior do PA. `migrations/rollback_task16_people_sync.sql` remove as colunas e funções (não apaga pessoas) — só rodar com aviso.
