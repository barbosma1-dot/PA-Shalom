// Estrutura do Wop dentro do PA: espelho (wop_nos / wop_funcoes), sincronização e pedido de códigos por cargo.
// A leitura do espelho é direta no banco do PA (RLS: select para logados). Sincronizar e solicitar códigos
// passam pelo servidor, que guarda a chave do Wop.
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

export type PaRole = 'admin' | 'regional_coordinator' | 'mission_coordinator' | 'sector_coordinator' | 'user';

export interface WopNo {
  id: string; nome: string; tipo: string; area: string | null;
  wop_mission_id: string | null; wop_regional_id: string | null;
  pa_mission_id: string | null; pa_regional_id: string | null; ordem: number;
}
export interface WopFuncao { slug: string; nome: string; nivel_sugerido: PaRole; area: string | null; ordem: number; }
export type WopStatus = 'nao_enviado' | 'pendente' | 'autorizado' | 'rejeitado' | 'falhou';

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador', regional_coordinator: 'Responsável Regional', mission_coordinator: 'Responsável Local',
  sector_coordinator: 'Coordenador', user: 'Membro'
};
const AREA_LABEL: Record<string, string> = {
  missionario: 'Missionária', apostolico: 'Apostólica', financeiro: 'Financeira', formativo: 'Formativa'
};

async function authedPost(url: string, body?: unknown): Promise<{ ok: boolean; status: number; body: any }> {
  const call = async (token?: string | null) => fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {})
  });
  try {
    const { data: { session } } = await supabase.auth.getSession();
    let res = await call(session?.access_token);
    if (res.status === 401) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.access_token) res = await call(refreshed.session.access_token);
    }
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body: json };
  } catch {
    return { ok: false, status: 0, body: { error: 'Sem conexão com o servidor.' } };
  }
}

export const solicitarConviteWop = (codeId: string, estruturaId: string, funcaoSlug: string | null) =>
  authedPost('/api/integrations/wop/convite', { code_id: codeId, estrutura_id: estruturaId, funcao_slug: funcaoSlug });

export const consultarStatusWop = (ids: string[]) =>
  authedPost('/api/integrations/wop/convite/status', { ids });

export function useWopEstrutura(enabled: boolean) {
  const [nos, setNos] = useState<WopNo[]>([]);
  const [funcoes, setFuncoes] = useState<WopFuncao[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [n, f] = await Promise.all([
      supabase.from('wop_nos').select('id, nome, tipo, area, wop_mission_id, wop_regional_id, pa_mission_id, pa_regional_id, ordem').eq('ativo', true).order('ordem'),
      supabase.from('wop_funcoes').select('slug, nome, nivel_sugerido, area, ordem').eq('ativo', true).order('ordem')
    ]);
    if (!n.error) setNos((n.data || []) as WopNo[]);
    if (!f.error) setFuncoes((f.data || []) as WopFuncao[]);
    setLoading(false);
  }, []);

  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  const sync = useCallback(async () => {
    setSyncing(true); setMsg(null);
    const r = await authedPost('/api/integrations/wop/estrutura/sync');
    if (r.ok) {
      setMsg(`Estrutura sincronizada: ${r.body.nos ?? 0} nós, ${r.body.funcoes ?? 0} cargos.`);
      await load();
    } else {
      setMsg(r.body?.error || 'Não foi possível sincronizar a estrutura.');
    }
    setSyncing(false);
  }, [load]);

  return { nos, funcoes, loading, syncing, msg, sync, reload: load };
}

// Seleção de cargo e nó para gerar o código. O nível do PA vem do cargo; missão e regional vêm do nó.
export function WopCodeFields(props: {
  nos: WopNo[]; funcoes: WopFuncao[];
  missions: Array<{ id: string; name: string; regional_id?: string }>;
  regionals: Array<{ id: string; name: string }>;
  me: { role?: PaRole; mission_id?: string; regional_id?: string } | null;
  isAdmin: boolean;
  canAssignRole: (role: string) => boolean;
  funcaoSlug: string; noId: string;
  onChange: (v: { funcaoSlug: string; noId: string }) => void;
}) {
  const { nos, funcoes, missions, regionals, me, isAdmin, canAssignRole, funcaoSlug, noId, onChange } = props;

  const myMissionIds = new Set(missions.filter(m => me?.regional_id && String(m.regional_id) === String(me.regional_id)).map(m => String(m.id)));
  const noVisivel = (n: WopNo) => {
    if (isAdmin) return true;
    if (me?.role === 'regional_coordinator') {
      return (n.pa_regional_id && String(n.pa_regional_id) === String(me.regional_id)) || (n.pa_mission_id && myMissionIds.has(String(n.pa_mission_id)));
    }
    return !!n.pa_mission_id && String(n.pa_mission_id) === String(me?.mission_id);
  };
  const cargoPermitido = (f: WopFuncao) => {
    if (f.slug === 'gestor-estrategico') return isAdmin || me?.role === 'mission_coordinator'; // só o Responsável Local nomeia
    return canAssignRole(f.nivel_sugerido);
  };

  const nosOk = nos.filter(noVisivel);
  const funcoesOk = funcoes.filter(cargoPermitido);
  const label = (n: WopNo) => {
    const local = n.pa_mission_id ? missions.find(m => String(m.id) === String(n.pa_mission_id))?.name
      : n.pa_regional_id ? regionals.find(r => String(r.id) === String(n.pa_regional_id))?.name : null;
    return `${local ? local + ' · ' : ''}${n.nome}`;
  };
  const areas = Array.from(new Set(funcoesOk.map(f => f.area || 'geral')));
  const cls = 'w-full px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 outline-none';

  return (
    <>
      <div className="space-y-1">
        <label className="text-[10px] font-black uppercase text-slate-400">Cargo (Wop)</label>
        <select className={cls} value={funcaoSlug} onChange={e => onChange({ funcaoSlug: e.target.value, noId })}>
          <option value="">Só nível (sem cargo)</option>
          {areas.map(a => (
            <optgroup key={a} label={AREA_LABEL[a] || 'Geral'}>
              {funcoesOk.filter(f => (f.area || 'geral') === a).map(f => <option key={f.slug} value={f.slug}>{f.nome}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-[10px] font-black uppercase text-slate-400">Lugar na estrutura</label>
        <select className={cls} value={noId} onChange={e => onChange({ funcaoSlug, noId: e.target.value })} disabled={!funcaoSlug}>
          <option value="">{funcaoSlug ? 'Escolha o lugar…' : 'Escolha um cargo primeiro'}</option>
          {nosOk.map(n => <option key={n.id} value={n.id}>{label(n)}</option>)}
        </select>
      </div>
    </>
  );
}

const BADGE: Record<WopStatus, { t: string; c: string }> = {
  nao_enviado: { t: 'Não enviado ao Wop', c: 'bg-slate-100 text-slate-500 border-slate-200' },
  pendente: { t: 'Aguardando Wop', c: 'bg-amber-50 text-amber-700 border-amber-200' },
  autorizado: { t: 'Autorizado', c: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejeitado: { t: 'Rejeitado', c: 'bg-rose-50 text-rose-700 border-rose-200' },
  falhou: { t: 'Falha ao enviar', c: 'bg-rose-50 text-rose-700 border-rose-200' }
};
export function WopStatusBadge({ status, msg }: { status?: string | null; msg?: string | null }) {
  const b = BADGE[(status as WopStatus) || 'nao_enviado'] || BADGE.nao_enviado;
  return <span title={msg || ''} className={`inline-block text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md border ${b.c}`}>{b.t}</span>;
}
