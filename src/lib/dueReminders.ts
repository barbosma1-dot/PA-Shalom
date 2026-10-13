// Tarefa 15 — Lembretes de prazo do dia (tarefas, ações e itens de checklist).
// Cada lembrete vira uma linha em `notifications` com uma chave única por dia
// (user_id + dedupe_key). Assim, o app aberto em vários aparelhos e o agendador do
// banco (migration_task15) nunca criam avisos repetidos. Se existir o gatilho de
// push do Supabase, a linha nova também chega como notificação do sistema.
import { supabase } from './supabase';
import { showLocalNotification } from './pwa';

const TZ = 'America/Sao_Paulo';
const CLOSED = new Set(['realizado', 'cancelado']);

export interface DueItem {
  key: string;
  title: string;
  message: string;
  taskId?: string;
  actionId?: string;
}

/** Hoje (YYYY-MM-DD) no horário de Brasília. */
export function todayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Parte da data (YYYY-MM-DD) de um valor do banco — mesma leitura usada para exibir o prazo no app. */
const dayOf = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 10) : '');

export function computeDueToday(args: {
  userId: string;
  tasks: any[];
  actions: any[];
  today?: string;
}): DueItem[] {
  const { userId, tasks, actions } = args;
  const today = args.today || todayISO();
  const out: DueItem[] = [];

  for (const a of actions || []) {
    if (a.responsible_id !== userId || CLOSED.has(a.status)) continue;
    if (dayOf(a.due_date) !== today) continue;
    out.push({
      key: `due:action:${a.id}:${today}`,
      title: 'Ação vence hoje',
      message: `A ação "${a.title}" tem prazo para hoje.`,
      actionId: a.id,
    });
  }

  for (const t of tasks || []) {
    if (t.responsible_id !== userId || CLOSED.has(t.status)) continue;
    if (dayOf(t.end_date || t.due_date) === today) {
      out.push({
        key: `due:task:${t.id}:${today}`,
        title: 'Tarefa vence hoje',
        message: `A tarefa "${t.title}" tem prazo para hoje.`,
        taskId: t.id,
      });
    }
    for (const c of Array.isArray(t.checklist) ? t.checklist : []) {
      if (!c || c.completed || dayOf(c.date) !== today) continue;
      out.push({
        key: `due:check:${t.id}:${c.id ?? c.title}:${today}`,
        title: 'Checklist vence hoje',
        message: `O item "${c.title}" da tarefa "${t.title}" vence hoje.`,
        taskId: t.id,
      });
    }
  }
  return out;
}

/**
 * Grava os lembretes que ainda não existem. Devolve só as linhas realmente criadas.
 * `showLocal`: quando o push do servidor não está ativo neste aparelho, mostra também
 * a notificação do sistema (só para as linhas novas).
 */
export async function sendDueReminders(
  userId: string,
  items: DueItem[],
  knownKeys: Set<string>,
  showLocal: boolean
): Promise<any[]> {
  const fresh = items.filter((i) => !knownKeys.has(i.key));
  if (!fresh.length) return [];
  const rows = fresh.map((i) => ({
    user_id: userId,
    title: i.title,
    message: i.message,
    type: 'warning',
    read: false,
    related_task_id: i.taskId ?? null,
    related_action_id: i.taskId ? null : i.actionId ?? null,
    dedupe_key: i.key,
  }));
  const { data, error } = await supabase
    .from('notifications')
    .upsert(rows, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true })
    .select();
  if (error) {
    console.warn('Lembretes de prazo: não foi possível gravar', error.message);
    return [];
  }
  const created = data || [];
  if (showLocal) {
    for (const n of created) {
      await showLocalNotification(n.title || 'PA Shalom', { body: n.message, tag: n.dedupe_key || n.id });
    }
  }
  return created;
}
