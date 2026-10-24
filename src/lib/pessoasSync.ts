import { supabase } from './supabase';

// Sincronização das pessoas (Comunidade de Vida e Aliança) com o Wop. A chave do Wop fica só no servidor.
export interface PessoasSyncResult {
  ok?: boolean;
  skipped?: string;
  status?: string;
  error?: string;
  configured?: boolean;
  changed?: number;       // pessoas do Wop que mudaram aqui (criadas, atualizadas, desativadas)
  push_sent?: number;     // edições do PA enviadas ao Wop
  push_configured?: boolean;
  push_error?: 'chave_recusada' | 'envio_falhou' | null;
  pulled?: Record<string, number>;
  pushed?: Record<string, number>;
}

export async function triggerPessoasSync(opts: { force?: boolean; full?: boolean } = {}): Promise<PessoasSyncResult> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: 'sem_sessao' };
  const qs = opts.full ? '?full=1' : opts.force ? '?force=1' : '';
  try {
    const r = await fetch(`/api/integrations/wop/pessoas/sync${qs}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    const body = await r.json().catch(() => ({}));
    return r.ok ? body : { ...body, error: body.error || `http_${r.status}` };
  } catch {
    return { error: 'rede' };
  }
}

export interface PessoasSyncStatus { last_ok_at: string | null; last_status: string | null; running: boolean }

export async function pessoasSyncStatus(): Promise<PessoasSyncStatus | null> {
  const { data, error } = await supabase.rpc('pa_people_sync_status');
  if (error || !data) return null;
  return { last_ok_at: data.last_ok_at ?? null, last_status: data.last_status ?? null, running: !!data.running };
}

// Texto curto para o usuário quando o PA recusa gravar o motivo técnico do envio (wop_sync_error).
export function motivoEnvio(code: string | null | undefined): string {
  switch (code) {
    case 'skipped_no_mission': return 'A missão ainda não tem vínculo aprovado no Wop.';
    case 'invalid_level': return 'O nível não existe para esta comunidade no Wop.';
    case 'invalid': return 'O Wop recusou os dados (nome ou comunidade).';
    case 'link_mismatch': return 'A pessoa já está ligada a outro cadastro no Wop.';
    case 'skipped_not_community': return 'No Wop esta pessoa não é da Comunidade de Vida nem da Aliança.';
    default: return code ? `O Wop não aceitou a edição (${code}).` : '';
  }
}
