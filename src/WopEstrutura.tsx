// Estrutura do Wop dentro do PA: espelho (wop_nos / wop_funcoes), sincronização e pedido de códigos por cargo.
// A leitura do espelho é direta no banco do PA (RLS: select para logados). Sincronizar e solicitar códigos
// passam pelo servidor, que guarda a chave do Wop.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [pais, setPais] = useState<Array<{ child_id: string; parent_id: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [n, f, pp] = await Promise.all([
      supabase.from('wop_nos').select('id, nome, tipo, area, wop_mission_id, wop_regional_id, pa_mission_id, pa_regional_id, ordem').eq('ativo', true).order('ordem'),
      supabase.from('wop_funcoes').select('slug, nome, nivel_sugerido, area, ordem').eq('ativo', true).order('ordem'),
      supabase.from('wop_nos_pais').select('child_id, parent_id').eq('ativo', true)
    ]);
    if (!pp.error) setPais((pp.data || []) as Array<{ child_id: string; parent_id: string }>);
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

  return { nos, funcoes, pais, loading, syncing, msg, sync, reload: load };
}

// ---------------------------------------------------------------------------------------------
// Geração de código em passos (modo guiado). Cada passo depende do anterior e o que é automático
// fica travado:
//   Abrangência (Regional/Local) → Regional → Missão → Área → Ministério/Função → Nível
// Só Administrador e Responsável Regional escolhem a abrangência e a missão; os demais são sempre Local,
// na própria regional e missão. O modo avançado mantém o formato antigo (por cargo do Wop).
// ---------------------------------------------------------------------------------------------
export interface CodeSelection {
  guided: boolean; ready: boolean;
  funcaoSlug: string; noId: string;
  role?: PaRole; regionalId?: string; missionId?: string;
}
export const EMPTY_CODE_SELECTION: CodeSelection = { guided: true, ready: false, funcaoSlug: '', noId: '' };

const SEC = '__secretaria';
const ECO = '__economo_local';
const AREAS_GUIADO: Array<{ k: string; t: string }> = [
  { k: 'missionaria', t: 'Missionária / Comunitária / Estratégica' },
  { k: 'apostolica', t: 'Apostólica' },
  { k: 'financeira', t: 'Financeira' },
  { k: 'formativa', t: 'Formativa' }
];
// Nós usam a área no feminino (apostolica); o catálogo de cargos usa o masculino (apostolico).
const AREA_CARGO: Record<string, string> = { missionaria: 'missionario', apostolica: 'apostolico', financeira: 'financeiro', formativa: 'formativo' };
// Cargos do Conselho Regional, por área.
const CARGO_REGIONAL: Record<string, string> = {
  missionaria: 'responsavel-regional', apostolica: 'animador-apostolico-regional',
  financeira: 'economo-regional', formativa: 'animador-formativo-regional'
};
const NIVEIS_GUIADO: Array<{ k: 'coordenador' | 'nucleo' | 'membro'; t: string; role: PaRole }> = [
  { k: 'coordenador', t: 'Coordenador', role: 'sector_coordinator' },
  { k: 'nucleo', t: 'Núcleo', role: 'user' },
  { k: 'membro', t: 'Membro', role: 'user' }
];
// Nós cujo coordenador tem cargo próprio no catálogo, com nome diferente do nó.
const CARGO_COORD_DO_NO: Record<string, string> = {
  'nucleo apostolico': 'cap-coordenador-apostolico',
  'grupos de oracao': 'pastor-grupo-de-oracao',
  'celulas da alianca': 'formador-comunitario-cal'
};
const ROTULO_COORD: Record<string, string> = {
  'cap-coordenador-apostolico': 'Coordenador Apostólico',
  'pastor-grupo-de-oracao': 'Pastor',
  'formador-comunitario-cal': 'Formador Comunitário'
};
const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Nós que são só "casca" da estrutura (a missão, a regional, o conselho, a área): não são ministérios.
const ESTRUTURAL = /^(area|missao|regional|conselho|conselho_local|conselho_regional|raiz|root)$/;
const ESTRUTURAL_REGIONAL = /^(missao|regional|conselho|conselho_local|conselho_regional|raiz|root)$/; // no Regional, o nó da área é o próprio cargo

// Ordena os nós como árvore (pai, depois filhos) e devolve a profundidade para recuar o texto.
function ordenarArvore(lista: WopNo[], pais: Array<{ child_id: string; parent_id: string }>): Array<{ n: WopNo; depth: number }> {
  const ids = new Set(lista.map(n => n.id));
  const kids = new Map<string, WopNo[]>();
  const temPai = new Set<string>();
  const byId = new Map(lista.map(n => [n.id, n] as const));
  for (const e of pais) {
    if (!ids.has(e.child_id) || !ids.has(e.parent_id)) continue;
    temPai.add(e.child_id);
    kids.set(e.parent_id, [...(kids.get(e.parent_id) || []), byId.get(e.child_id) as WopNo]);
  }
  const byOrdem = (a: WopNo, b: WopNo) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome);
  const out: Array<{ n: WopNo; depth: number }> = [];
  const seen = new Set<string>();
  const visita = (n: WopNo, depth: number) => {
    if (seen.has(n.id)) return;
    seen.add(n.id); out.push({ n, depth });
    for (const c of (kids.get(n.id) || []).sort(byOrdem)) visita(c, depth + 1);
  };
  for (const r of lista.filter(n => !temPai.has(n.id)).sort(byOrdem)) visita(r, 0);
  for (const n of lista.sort(byOrdem)) visita(n, 0); // sobras (ciclos)
  return out;
}

export function WopCodeFields(props: {
  nos: WopNo[]; funcoes: WopFuncao[]; pais: Array<{ child_id: string; parent_id: string }>;
  missions: Array<{ id: string; name: string; regional_id?: string }>;
  regionals: Array<{ id: string; name: string }>;
  me: { role?: PaRole; mission_id?: string; regional_id?: string } | null;
  isAdmin: boolean;
  canAssignRole: (role: string) => boolean;
  value: CodeSelection;
  onChange: (v: CodeSelection) => void;
}) {
  const { nos, funcoes, pais, missions, regionals, me, isAdmin, canAssignRole, value, onChange } = props;
  const [guided, setGuided] = useState(true);
  const [abr, setAbr] = useState<'regional' | 'local'>('local');
  const [regionalSel, setRegionalSel] = useState('');
  const [missionSel, setMissionSel] = useState('');
  const [area, setArea] = useState('');
  const [noId, setNoId] = useState('');
  const [nivel, setNivel] = useState<'' | 'coordenador' | 'nucleo' | 'membro'>('');
  const cls = 'w-full px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 outline-none disabled:opacity-50';
  const lbl = 'text-[10px] font-black uppercase text-slate-400';

  // 1) Abrangência: quem não é Administrador nem Responsável Regional é sempre Local.
  const podeRegional = isAdmin || me?.role === 'regional_coordinator';
  const abrEf: 'regional' | 'local' = podeRegional ? abr : 'local';

  // 2) Regional: a minha (travada) para quem não é Administrador.
  const minhaRegional = String(me?.regional_id || missions.find(m => String(m.id) === String(me?.mission_id))?.regional_id || '');
  const regionalEf = isAdmin ? regionalSel : minhaRegional;

  // 3) Missão: só vale na abrangência Local. Quem é Regional/Admin escolhe dentro da regional; os demais usam a própria.
  const missoesDaRegional = missions.filter(m => !regionalEf || String(m.regional_id) === regionalEf);
  const missaoEf = abrEf === 'regional' ? '' : (podeRegional
    ? (missoesDaRegional.some(m => String(m.id) === missionSel) ? missionSel : '')
    : String(me?.mission_id || ''));

  // 4) Área e 5) Ministério/Função: nós daquela área dentro do escopo escolhido.
  const noDoEscopo = (n: WopNo) => abrEf === 'local'
    ? !!missaoEf && String(n.pa_mission_id) === missaoEf
    : !!regionalEf && !n.pa_mission_id && String(n.pa_regional_id) === regionalEf;
  const ministerios = useMemo(() => {
    if (!area) return [];
    const lista = nos.filter(n => noDoEscopo(n) && n.area === area && !(abrEf === 'regional' ? ESTRUTURAL_REGIONAL : ESTRUTURAL).test(norm(n.tipo)));
    return ordenarArvore(lista, pais);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nos, pais, area, abrEf, missaoEf, regionalEf]);
  // Secretária do Conselho: cargo do Conselho (regional ou local) na área Missionária. Fica ligado ao nó da própria área.
  const secCargo = funcoes.find(f => f.slug === 'secretaria-do-conselho');
  const areaNode = area === 'missionaria' ? nos.find(n => noDoEscopo(n) && n.area === 'missionaria' && norm(n.tipo) === 'area') : undefined;
  const secDisponivel = !!secCargo && !!areaNode;
  const secSel = secDisponivel && noId === SEC;
  // Ecônomo Local: cargo que lidera a área Financeira da missão. Fica ligado ao nó da própria área.
  const ecoCargo = funcoes.find(f => f.slug === 'economo-local');
  const areaNodeFin = area === 'financeira' && abrEf === 'local' ? nos.find(n => noDoEscopo(n) && n.area === 'financeira' && norm(n.tipo) === 'area') : undefined;
  const ecoDisponivel = !!ecoCargo && !!areaNodeFin;
  const ecoSel = ecoDisponivel && noId === ECO;
  const noEf = secSel ? SEC : ecoSel ? ECO : (ministerios.some(x => x.n.id === noId) ? noId : '');
  const no = secSel ? areaNode : ecoSel ? areaNodeFin : ministerios.find(x => x.n.id === noEf)?.n;

  // 6) Nível: tenta achar o cargo equivalente no catálogo do Wop; sem ele, vai só nível + lugar.
  const semCoord = (nome: string) => norm(nome).replace(/^coord\.?\s*/, '').replace(/^coordenador(a)?\s+(de\s+)?/, '');
  const acharCargo = (k: string): WopFuncao | undefined => {
    const exato = (nome: string) => funcoes.find(f => norm(f.nome) === nome);
    if (k === 'nucleo') return exato('nucleo');
    if (k === 'membro') return exato('membro');
    if (!no) return undefined;
    if (abrEf === 'regional') return funcoes.find(f => f.slug === CARGO_REGIONAL[area]);
    // Coordenador: o cargo "Coord. X" cujo X é o nome do ministério (ex.: Coord. Liturgia ↔ Liturgia);
    // também vale quando o cargo se chama igual ao nó (Secretaria Vocacional). Respeita a área do cargo.
    const nome = norm(no.nome);
    const esp = CARGO_COORD_DO_NO[nome];
    if (esp) return funcoes.find(f => f.slug === esp);
    return funcoes.find(f => {
      if (f.area && f.area !== AREA_CARGO[area]) return false;
      const c = semCoord(f.nome);
      return c === nome || (c.startsWith(nome + ' ') && c.length > nome.length);
    });
  };
  type NivelOpt = { k: 'coordenador' | 'nucleo' | 'membro'; t: string; role: PaRole; cargo?: WopFuncao; ok: boolean };
  // Mesmo nível do Gestor Estratégico: no Local quem convida é o Responsável Local; no Regional, o Responsável Regional (ou o Administrador).
  const niveis: NivelOpt[] = secSel && secCargo ? [{
    k: 'coordenador', t: secCargo.nome, cargo: secCargo,
    role: (abrEf === 'regional' ? 'regional_coordinator' : secCargo.nivel_sugerido) as PaRole,
    ok: isAdmin || me?.role === (abrEf === 'regional' ? 'regional_coordinator' : 'mission_coordinator')
  }] : ecoSel && ecoCargo ? [{
    k: 'coordenador', t: ecoCargo.nome, cargo: ecoCargo,
    role: ecoCargo.nivel_sugerido as PaRole, ok: canAssignRole(ecoCargo.nivel_sugerido)
  }] : NIVEIS_GUIADO.map(n => {
    const cargo = acharCargo(n.k);
    const role = (cargo?.nivel_sugerido || n.role) as PaRole;
    // No Regional o nível é sempre Coordenador (o cargo do Conselho Regional). Só o Responsável Regional é restrito ao Administrador;
    // ele mesmo pode convidar os demais membros do conselho (as áreas são submissas a ele).
    const ok = abrEf === 'regional'
      ? n.k === 'coordenador' && !!cargo && (isAdmin || (me?.role === 'regional_coordinator' && cargo.slug !== 'responsavel-regional'))
      : canAssignRole(role);
    return { ...n, t: n.k === 'coordenador' && cargo && ROTULO_COORD[cargo.slug] ? ROTULO_COORD[cargo.slug] : n.t, cargo, role, ok };
  }).filter(n => abrEf !== 'regional' || n.k === 'coordenador');
  const nivelEf = niveis.find(n => n.k === (abrEf === 'regional' || secSel || ecoSel ? 'coordenador' : nivel) && n.ok);
  const mission = missions.find(m => String(m.id) === missaoEf);
  const regionalDoCodigo = abrEf === 'local' ? String(mission?.regional_id || regionalEf || '') : regionalEf;
  const pronto = !!(nivelEf && no && (abrEf === 'local' ? missaoEf : regionalEf));

  // Informa o pai só quando algo mudou (evita laço de atualização).
  const chave = guided ? JSON.stringify([pronto, no?.id, nivelEf?.k, nivelEf?.cargo?.slug, nivelEf?.role, regionalDoCodigo, missaoEf]) : '';
  const last = useRef('');
  const cb = useRef(onChange); cb.current = onChange;
  useEffect(() => {
    if (!guided || last.current === chave) return;
    last.current = chave;
    cb.current(pronto && nivelEf
      ? { guided: true, ready: true, funcaoSlug: nivelEf.cargo?.slug || '', noId: no?.id || '', role: nivelEf.role, regionalId: regionalDoCodigo || undefined, missionId: missaoEf || undefined }
      : { guided: true, ready: false, funcaoSlug: '', noId: '' });
  }, [chave, guided]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!guided) return <AdvancedFields {...props} onBackToGuided={() => { last.current = ''; setGuided(true); onChange(EMPTY_CODE_SELECTION); }} />;

  const regionaisLista = regionals;
  return (
    <>
      <div className="space-y-1">
        <label className={lbl}>Nível (Regional / Local)</label>
        <select className={cls} value={abrEf} disabled={!podeRegional} onChange={e => { setAbr(e.target.value as any); setMissionSel(''); setNoId(''); }}>
          {podeRegional && <option value="regional">Regional</option>}
          <option value="local">Local</option>
        </select>
        {!podeRegional && <p className="text-[10px] font-bold text-slate-400">Automático: Local.</p>}
      </div>
      <div className="space-y-1">
        <label className={lbl}>Regional</label>
        <select className={cls} value={regionalEf} disabled={!isAdmin} onChange={e => { setRegionalSel(e.target.value); setMissionSel(''); setNoId(''); }}>
          {isAdmin && <option value="">{abrEf === 'regional' ? 'Escolha a regional…' : 'Todas'}</option>}
          {regionaisLista.filter(r => isAdmin || String(r.id) === minhaRegional).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          {!isAdmin && !regionaisLista.some(r => String(r.id) === minhaRegional) && <option value="">Sem regional</option>}
        </select>
        {!isAdmin && <p className="text-[10px] font-bold text-slate-400">Automático: a sua regional.</p>}
      </div>
      <div className="space-y-1">
        <label className={lbl}>Missão</label>
        <select className={cls} value={missaoEf} disabled={abrEf === 'regional' || !podeRegional} onChange={e => { setMissionSel(e.target.value); setNoId(''); }}>
          {abrEf === 'regional' ? <option value="">Não se aplica</option> : (<>
            {podeRegional && <option value="">Escolha a missão…</option>}
            {(podeRegional ? missoesDaRegional : missions.filter(m => String(m.id) === missaoEf)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </>)}
        </select>
        {abrEf === 'local' && !podeRegional && <p className="text-[10px] font-bold text-slate-400">Automático: a sua missão.</p>}
      </div>
      <div className="space-y-1">
        <label className={lbl}>Área</label>
        <select className={cls} value={area} onChange={e => { setArea(e.target.value); setNoId(''); }}>
          <option value="">Escolha a área…</option>
          {AREAS_GUIADO.map(a => <option key={a.k} value={a.k}>{a.t}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <label className={lbl}>Ministério / Função</label>
        <select className={cls} value={noEf} disabled={!area || !(abrEf === 'local' ? missaoEf : regionalEf)} onChange={e => setNoId(e.target.value)}>
          <option value="">{!area ? 'Escolha a área primeiro' : !(abrEf === 'local' ? missaoEf : regionalEf) ? (abrEf === 'local' ? 'Escolha a missão primeiro' : 'Escolha a regional primeiro') : ministerios.length ? 'Escolha o ministério…' : 'Nenhum ministério encontrado'}</option>
          {secDisponivel && <option value={SEC}>{secCargo?.nome}</option>}
          {ecoDisponivel && <option value={ECO}>{ecoCargo?.nome}</option>}
          {ministerios.map(({ n, depth }) => <option key={n.id} value={n.id}>{'\u00A0\u00A0'.repeat(depth)}{depth ? '› ' : ''}{abrEf === 'regional' ? (funcoes.find(f => f.slug === CARGO_REGIONAL[n.area || ''])?.nome || n.nome) : n.nome}</option>)}
        </select>
        {area && !!(abrEf === 'local' ? missaoEf : regionalEf) && !ministerios.length && !secDisponivel && !ecoDisponivel && (
          <p className="text-[10px] font-bold text-amber-500">Sem nós nesta área. Sincronize a estrutura do Wop.</p>
        )}
      </div>
      <div className="space-y-1">
        <label className={lbl}>Nível (Coordenador / Núcleo / Membro)</label>
        <select className={cls} value={nivelEf?.k || ''} disabled={!no || abrEf === 'regional' || secSel || ecoSel} onChange={e => setNivel(e.target.value as any)}>
          <option value="">{no ? 'Escolha o nível…' : 'Escolha o ministério primeiro'}</option>
          {niveis.map(n => <option key={n.k} value={n.k} disabled={!n.ok}>{n.t}</option>)}
        </select>
        {secSel && no && <p className="text-[10px] font-bold text-slate-400">Automático: mesmo nível do Gestor Estratégico.</p>}
        {ecoSel && no && !nivelEf && <p className="text-[10px] font-bold text-amber-500">Você não pode convidar para este cargo.</p>}
        {ecoSel && no && nivelEf && <p className="text-[10px] font-bold text-slate-400">Automático: cargo que lidera a área Financeira da missão.</p>}
        {abrEf === 'regional' && !secSel && no && <p className="text-[10px] font-bold text-slate-400">Automático: Coordenador (cargo do Conselho Regional).</p>}
        {abrEf === 'regional' && no && !nivelEf && <p className="text-[10px] font-bold text-amber-500">Você não pode convidar para este cargo.</p>}
      </div>
      <div className="sm:col-span-2 lg:col-span-4 space-y-1">
        {pronto && nivelEf && no && (
          <p className="text-[11px] font-bold text-slate-500">
            Código de {abrEf === 'regional' || secSel || ecoSel ? (nivelEf.cargo?.nome || no.nome) : `${nivelEf.t} em ${no.nome}`} · {abrEf === 'local' ? (mission?.name || 'missão') : (regionals.find(r => String(r.id) === regionalEf)?.name || 'regional')}.
            {' '}Nível no PA: {ROLE_LABEL[nivelEf.role] || nivelEf.role}.
            {!nivelEf.cargo && ' Não há cargo equivalente no catálogo do Wop; o pedido segue só com o lugar e o nível.'}
          </p>
        )}
        <button type="button" onClick={() => { setGuided(false); onChange({ guided: false, ready: false, funcaoSlug: '', noId: '' }); }}
          className="text-[10px] font-bold text-brand-600 hover:underline">Modo avançado: escolher por cargo do Wop</button>
      </div>
    </>
  );
}

// Formato antigo (cargo + lugar na estrutura), mantido para casos como Responsável Regional/Local e Gestor Estratégico.
function AdvancedFields(props: {
  nos: WopNo[]; funcoes: WopFuncao[];
  missions: Array<{ id: string; name: string; regional_id?: string }>;
  regionals: Array<{ id: string; name: string }>;
  me: { role?: PaRole; mission_id?: string; regional_id?: string } | null;
  isAdmin: boolean; canAssignRole: (role: string) => boolean;
  value: CodeSelection; onChange: (v: CodeSelection) => void; onBackToGuided: () => void;
}) {
  const { nos, funcoes, missions, regionals, me, isAdmin, canAssignRole, value, onChange, onBackToGuided } = props;
  const funcaoSlug = value.funcaoSlug, noId = value.noId;
  const set = (v: { funcaoSlug: string; noId: string }) => onChange({ guided: false, ready: false, ...v });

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
  const cargoEscolhido = funcoes.find(f => f.slug === funcaoSlug);
  const nosVisiveis = nos.filter(noVisivel);
  const nosDaArea = cargoEscolhido?.area ? nosVisiveis.filter(n => !n.area || n.area === cargoEscolhido.area) : nosVisiveis;
  const nosOk = nosDaArea.length ? nosDaArea : nosVisiveis;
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
        <select className={cls} value={funcaoSlug} onChange={e => set({ funcaoSlug: e.target.value, noId })}>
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
        <select className={cls} value={noId} onChange={e => set({ funcaoSlug, noId: e.target.value })} disabled={!funcaoSlug}>
          <option value="">{funcaoSlug ? 'Escolha o lugar…' : 'Escolha um cargo primeiro'}</option>
          {nosOk.map(n => <option key={n.id} value={n.id}>{label(n)}</option>)}
        </select>
        {cargoEscolhido && (
          <p className="text-[10px] font-bold text-slate-400">Nível no PA: {ROLE_LABEL[cargoEscolhido.nivel_sugerido] || cargoEscolhido.nivel_sugerido}. O PA envia o pedido e o Wop aprova.</p>
        )}
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <button type="button" onClick={onBackToGuided} className="text-[10px] font-bold text-brand-600 hover:underline">Voltar ao modo guiado</button>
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

// Setores que o Coordenador pode usar: o dele e todos os que estão abaixo na árvore do Wop (na missão dele).
// A ligação setor do PA -> nó do Wop é pelo nome (sectors.wop_no_nome). Sem espelho ou sem ligação,
// vale só o próprio setor (comportamento anterior).
export function subordinateSectorIds(
  me: { sector_id?: string | null; mission_id?: string | null } | null,
  sectors: Array<{ id: string; wop_no_nome?: string | null; wop_superior_nome?: string | null }>,
  nos: WopNo[], pais: Array<{ child_id: string; parent_id: string }>
): Set<string> {
  const own = me?.sector_id ? String(me.sector_id) : null;
  const result = new Set<string>(own ? [own] : []);
  const mySector = sectors.find(x => String(x.id) === own);
  if (!own || !mySector?.wop_no_nome || !nos.length) return result;
  const inMission = nos.filter(n => !me?.mission_id || String(n.pa_mission_id) === String(me.mission_id));
  const ids = new Set(inMission.map(n => n.id));
  const kids = new Map<string, string[]>();
  for (const e of pais) {
    if (!ids.has(e.child_id) || !ids.has(e.parent_id)) continue;
    kids.set(e.parent_id, [...(kids.get(e.parent_id) || []), e.child_id]);
  }
  const names = new Set<string>();
  const queue = inMission.filter(n => n.nome === mySector.wop_no_nome).map(n => n.id);
  const seen = new Set<string>(queue);
  while (queue.length) {
    const id = queue.shift() as string;
    const node = inMission.find(n => n.id === id);
    if (node) names.add(node.nome);
    for (const c of kids.get(id) || []) if (!seen.has(c)) { seen.add(c); queue.push(c); }
  }
  for (const sec of sectors) {
    if (sec.wop_no_nome && names.has(sec.wop_no_nome)) result.add(String(sec.id));
    // setor sem nó próprio, mas subordinado a um nó (ex.: Eventos sob o Núcleo Apostólico)
    else if (!sec.wop_no_nome && sec.wop_superior_nome && names.has(sec.wop_superior_nome)) result.add(String(sec.id));
  }
  return result;
}
