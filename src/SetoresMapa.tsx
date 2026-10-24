// Setores no PA: formulário com área e vínculo a outros ministérios, e mapa de níveis por missão.
// O mapa lê o espelho da estrutura do Wop (wop_nos / wop_nos_pais), que é a árvore real de cada missão,
// e acrescenta os setores criados no PA (sector_parents). Mostra com ou sem usuários.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Users, AlertTriangle } from 'lucide-react';
import { Modal, ModalActions } from './kit';
import { supabase } from './lib/supabase';

export interface SetorRow { id: string; name: string; area?: string | null; wop_no_nome?: string | null; wop_superior_nome?: string | null }
interface MissaoRow { id: string; name: string; regional_id?: string }
interface UsuarioRow { id: string; name: string; role?: string; mission_id?: string | null; sector_id?: string | null }
interface NoRow { id: string; nome: string; tipo: string; area: string | null; pa_mission_id: string | null; pa_regional_id: string | null; ordem: number }
interface VinculoRow { id: string; sector_id: string; parent_sector_id: string; mission_id: string | null }

// Setores usam a área no masculino (apostolico); os nós do Wop usam o feminino (apostolica).
const AREAS: Array<{ k: string; t: string; no: string }> = [
  { k: 'missionario', t: 'Missionária', no: 'missionaria' },
  { k: 'apostolico', t: 'Apostólica', no: 'apostolica' },
  { k: 'financeiro', t: 'Financeira', no: 'financeira' },
  { k: 'formativo', t: 'Formativa', no: 'formativa' }
];
const AREA_NO_DO_SETOR = (a?: string | null) => AREAS.find(x => x.k === a)?.no || null;
const AREA_TXT = (a?: string | null) => AREAS.find(x => x.k === a || x.no === a)?.t || 'Sem área';
const TIPO_TXT: Record<string, string> = {
  area: 'Área', conselho: 'Conselho', secretaria: 'Secretaria', nucleo: 'Núcleo', celula: 'Célula',
  ministerio: 'Ministério', setor: 'Setor', casa: 'Casa'
};
const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const inputCls = 'w-full px-4 py-2 rounded-xl border border-blue-100 text-sm';
const labelCls = 'text-[10px] font-bold text-blue-400 uppercase ml-1';

// ---------------------------------------------------------------------------------------------
// Formulário Novo / Editar Setor
// ---------------------------------------------------------------------------------------------
export function SetorModal({ editing, sectors, missions, onClose, onSaved, onError }: {
  editing: SetorRow | null; sectors: SetorRow[]; missions: MissaoRow[];
  onClose: () => void; onSaved: () => void; onError: (msg: string) => void;
}) {
  const [name, setName] = useState(editing?.name || '');
  const [area, setArea] = useState(editing?.area || '');
  const [missionId, setMissionId] = useState('');          // '' = todas as missões
  const [parents, setParents] = useState<string[]>([]);
  const [busca, setBusca] = useState('');
  const [saving, setSaving] = useState(false);
  const [vinculos, setVinculos] = useState<VinculoRow[]>([]);

  useEffect(() => {
    if (!editing) return;
    supabase.from('sector_parents').select('id, sector_id, parent_sector_id, mission_id').eq('sector_id', editing.id)
      .then(({ data }) => {
        const v = (data || []) as VinculoRow[];
        setVinculos(v);
        setParents(Array.from(new Set(v.filter(x => !x.mission_id).map(x => x.parent_sector_id))));
      });
  }, [editing]);

  // Ao trocar a missão no vínculo, mostra só os superiores dessa escolha.
  useEffect(() => {
    if (!editing) return;
    setParents(Array.from(new Set(vinculos.filter(x => (x.mission_id || '') === missionId).map(x => x.parent_sector_id))));
  }, [missionId, vinculos, editing]);

  const candidatos = useMemo(() => sectors
    .filter(s => s.id !== editing?.id)
    .filter(s => !busca || norm(s.name).includes(norm(busca)))
    .sort((a, b) => (a.area || 'z').localeCompare(b.area || 'z') || a.name.localeCompare(b.name)), [sectors, editing, busca]);

  const alternar = (id: string) => setParents(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = name.trim();
    if (!nome || saving) return;
    setSaving(true);
    try {
      let id = editing?.id;
      if (editing) {
        const { error } = await supabase.from('sectors').update({ name: nome, area: area || null }).eq('id', editing.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('sectors').insert({ name: nome, area: area || null }).select('id').single();
        if (error) throw error;
        id = data.id;
      }
      // Troca só os vínculos do escopo escolhido (todas as missões ou a missão marcada).
      let del = supabase.from('sector_parents').delete().eq('sector_id', id as string);
      del = missionId ? del.eq('mission_id', missionId) : del.is('mission_id', null);
      const { error: eDel } = await del;
      if (eDel) throw eDel;
      if (parents.length) {
        const { error: eIns } = await supabase.from('sector_parents').insert(
          parents.map(p => ({ sector_id: id, parent_sector_id: p, mission_id: missionId || null })));
        if (eIns) throw eIns;
      }
      onSaved();
      onClose();
    } catch (err: any) {
      console.error('Erro ao salvar setor:', err);
      onError(err?.message ? `Não foi possível salvar o setor: ${err.message}` : 'Você não tem permissão para gerenciar setores ou ocorreu um erro de conexão.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={editing ? 'Editar Setor' : 'Novo Setor'}
      footer={<ModalActions onCancel={onClose} formId="pa-sector" confirmLabel={editing ? 'Salvar' : 'Criar'} loading={saving} />}>
      <form id="pa-sector" onSubmit={salvar} className="space-y-5">
        <div className="space-y-1">
          <label className={labelCls}>Nome do Setor</label>
          <input value={name} onChange={e => setName(e.target.value)} required className={inputCls} placeholder="Ex: Financeiro" />
        </div>
        <div className="space-y-1">
          <label className={labelCls}>Área</label>
          <select value={area} onChange={e => setArea(e.target.value)} className={inputCls}>
            <option value="">Sem área</option>
            {AREAS.map(a => <option key={a.k} value={a.k}>{a.t}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className={labelCls}>Vínculo vale para</label>
          <select value={missionId} onChange={e => setMissionId(e.target.value)} className={inputCls}>
            <option value="">Todas as missões</option>
            {missions.map(m => <option key={m.id} value={m.id}>Só em {m.name}</option>)}
          </select>
          <p className="text-[10px] font-bold text-slate-400 ml-1">Use uma missão quando o ministério se integra a outro ministério só ali.</p>
        </div>
        <div className="space-y-2">
          <label className={labelCls}>Integra-se a (ministérios superiores, opcional)</label>
          <input value={busca} onChange={e => setBusca(e.target.value)} className={inputCls} placeholder="Buscar ministério…" />
          <div className="max-h-48 overflow-y-auto rounded-xl border border-blue-100 divide-y divide-blue-50">
            {candidatos.length === 0 && <p className="p-3 text-xs font-bold text-slate-400">Nenhum setor encontrado.</p>}
            {candidatos.map(s => (
              <label key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-blue-50/40">
                <input type="checkbox" checked={parents.includes(s.id)} onChange={() => alternar(s.id)} />
                <span className="font-bold text-slate-700 flex-1 truncate">{s.name}</span>
                <span className="text-[10px] font-bold text-slate-400">{AREA_TXT(s.area)}</span>
              </label>
            ))}
          </div>
          <p className="text-[10px] font-bold text-slate-400 ml-1">{parents.length ? `${parents.length} superior(es) escolhido(s).` : 'Sem superior: o setor fica direto na área.'}</p>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Mapa de níveis por missão
// ---------------------------------------------------------------------------------------------
interface Item {
  key: string; nome: string; tipo: string; area: string | null; depth: number;
  sectorId?: string | null; proprios: UsuarioRow[]; total: number; virtual?: boolean;
  outroPai?: string; tambemSob?: string[]; filhos: Item[];
}

export function SetoresMapa({ sectors, users, missions, refreshKey }: {
  sectors: SetorRow[]; users: UsuarioRow[]; missions: MissaoRow[]; refreshKey?: number;
}) {
  const [nos, setNos] = useState<NoRow[]>([]);
  const [pais, setPais] = useState<Array<{ child_id: string; parent_id: string }>>([]);
  const [vinculos, setVinculos] = useState<VinculoRow[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [missaoId, setMissaoId] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'com' | 'sem'>('todos');
  const [mostrarUsuarios, setMostrarUsuarios] = useState(false);
  const [fechados, setFechados] = useState<Record<string, boolean>>({});

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const [n, p, v] = await Promise.all([
      supabase.from('wop_nos').select('id, nome, tipo, area, pa_mission_id, pa_regional_id, ordem').eq('ativo', true).order('ordem'),
      supabase.from('wop_nos_pais').select('child_id, parent_id').eq('ativo', true),
      supabase.from('sector_parents').select('id, sector_id, parent_sector_id, mission_id')
    ]);
    if (n.error) setErro('Não foi possível ler a estrutura do Wop: ' + n.error.message);
    setNos((n.data || []) as NoRow[]);
    setPais((p.data || []) as Array<{ child_id: string; parent_id: string }>);
    setVinculos((v.data || []) as VinculoRow[]);
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar, refreshKey, sectors]);
  useEffect(() => { if (!missaoId && missions.length) setMissaoId(missions[0].id); }, [missions, missaoId]);

  const nosById = useMemo(() => new Map(nos.map(n => [n.id, n] as const)), [nos]);
  const setorPorNome = useMemo(() => {
    const m = new Map<string, SetorRow>();
    for (const s of sectors) { if (s.wop_no_nome) m.set(norm(s.wop_no_nome), s); }
    for (const s of sectors) { if (!m.has(norm(s.name))) m.set(norm(s.name), s); }
    return m;
  }, [sectors]);

  // Para cada nó (por nome), o conjunto de superiores em cada missão: mostra onde a integração difere.
  const paisPorMissao = useMemo(() => {
    const porNome = new Map<string, Map<string, string>>();   // nome do nó -> (missão -> assinatura dos superiores)
    const sup = new Map<string, string[]>();
    for (const e of pais) {
      const c = nosById.get(e.child_id), pa = nosById.get(e.parent_id);
      if (!c || !pa || !c.pa_mission_id) continue;
      sup.set(c.id, [...(sup.get(c.id) || []), pa.nome]);
    }
    for (const n of nos) {
      if (!n.pa_mission_id) continue;
      const assinatura = (sup.get(n.id) || []).slice().sort().join(' + ') || '(direto na área)';
      const m = porNome.get(n.nome) || new Map<string, string>();
      m.set(n.pa_mission_id, assinatura);
      porNome.set(n.nome, m);
    }
    return porNome;
  }, [nos, pais, nosById]);

  const missao = missions.find(m => m.id === missaoId);
  const nosMissao = useMemo(() => nos.filter(n => n.pa_mission_id === missaoId), [nos, missaoId]);

  const arvore = useMemo(() => {
    if (!missaoId) return { raizes: [] as Item[], semLugar: [] as Item[] };
    const ids = new Set(nosMissao.map(n => n.id));
    const filhosDe = new Map<string, NoRow[]>();
    const paisDe = new Map<string, NoRow[]>();
    const temPai = new Set<string>();
    for (const e of pais) {
      if (!ids.has(e.child_id) || !ids.has(e.parent_id)) continue;
      temPai.add(e.child_id);
      filhosDe.set(e.parent_id, [...(filhosDe.get(e.parent_id) || []), nosById.get(e.child_id) as NoRow]);
      paisDe.set(e.child_id, [...(paisDe.get(e.child_id) || []), nosById.get(e.parent_id) as NoRow]);
    }
    const porOrdem = (a: NoRow, b: NoRow) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome);
    const usuariosDoSetor = (sid?: string | null) => sid ? users.filter(u => u.sector_id === sid && u.mission_id === missaoId) : [];

    // Setores só do PA (sem nó de mesmo nome nesta missão) entram pelo vínculo (sector_parents) ou pela área.
    const nomesNos = new Set(nosMissao.map(n => norm(n.nome)));
    const soPA = sectors.filter(s => !nomesNos.has(norm(s.wop_no_nome || s.name)));
    const pendentes: Item[] = [];
    const virtuaisPorNo = new Map<string, Item[]>();
    for (const s of soPA) {
      const item: Item = { key: 'pa-' + s.id, nome: s.name, tipo: 'setor-pa', area: AREA_NO_DO_SETOR(s.area), depth: 0, sectorId: s.id,
        proprios: usuariosDoSetor(s.id), total: 0, virtual: true, filhos: [] };
      const vs = vinculos.filter(v => v.sector_id === s.id && (!v.mission_id || v.mission_id === missaoId));
      // Se há vínculo específico da missão, ele vale no lugar do geral.
      const especificos = vs.filter(v => v.mission_id === missaoId);
      const usados = especificos.length ? especificos : vs;
      let colocou = false;
      for (const v of usados) {
        const pai = sectors.find(x => x.id === v.parent_sector_id);
        const no = pai && nosMissao.find(n => norm(n.nome) === norm(pai.wop_no_nome || pai.name));
        if (no) { virtuaisPorNo.set(no.id, [...(virtuaisPorNo.get(no.id) || []), item]); colocou = true; }
      }
      if (!colocou && item.area) {
        const a = nosMissao.find(n => n.tipo === 'area' && n.area === item.area);
        if (a) { virtuaisPorNo.set(a.id, [...(virtuaisPorNo.get(a.id) || []), item]); colocou = true; }
      }
      if (!colocou) pendentes.push(item);
    }

    const visita = (n: NoRow, depth: number, pilha: Set<string>): Item => {
      const setor = setorPorNome.get(norm(n.nome));
      const sid = n.tipo === 'area' || n.tipo === 'conselho' ? null : setor?.id;
      const assinaturas = paisPorMissao.get(n.nome);
      const minha = assinaturas?.get(missaoId);
      const outras = assinaturas ? Array.from(assinaturas.entries()).filter(([m, a]) => m !== missaoId && a !== minha) : [];
      const item: Item = {
        key: n.id + ':' + depth, nome: n.nome, tipo: n.tipo, area: n.area, depth, sectorId: sid,
        proprios: usuariosDoSetor(sid), total: 0, filhos: [],
        outroPai: outras.length ? outras.map(([m, a]) => `${missions.find(x => x.id === m)?.name || 'outra missão'}: ${a}`).join(' · ') : undefined
      };
      const outrosPais = (paisDe.get(n.id) || []);
      if (outrosPais.length > 1) item.tambemSob = outrosPais.map(p => p.nome);
      const npilha = new Set(pilha); npilha.add(n.id);
      for (const f of (filhosDe.get(n.id) || []).slice().sort(porOrdem)) {
        if (!npilha.has(f.id)) item.filhos.push(visita(f, depth + 1, npilha));
      }
      for (const v of virtuaisPorNo.get(n.id) || []) item.filhos.push({ ...v, depth: depth + 1, key: v.key + ':' + n.id });
      return item;
    };
    const raizes = nosMissao.filter(n => !temPai.has(n.id)).sort(porOrdem).map(n => visita(n, 0, new Set()));
    const somar = (i: Item): number => (i.total = i.proprios.length + i.filhos.reduce((s, f) => s + somar(f), 0));
    raizes.forEach(somar); pendentes.forEach(somar);
    return { raizes, semLugar: pendentes };
  }, [nosMissao, pais, nosById, sectors, vinculos, users, missaoId, setorPorNome, paisPorMissao, missions]);

  // Filtro com/sem usuários: "com" mantém ramos que têm usuário; "sem" mantém nós sem usuário próprio (e o caminho até eles).
  const aplicar = useCallback((i: Item): Item | null => {
    if (filtro === 'todos') return i;
    const filhos = i.filhos.map(aplicar).filter(Boolean) as Item[];
    if (filtro === 'com') return i.total > 0 ? { ...i, filhos } : null;
    return (i.proprios.length === 0 || filhos.length) ? { ...i, filhos } : null;
  }, [filtro]);
  const raizesVis = useMemo(() => arvore.raizes.map(aplicar).filter(Boolean) as Item[], [arvore, aplicar]);
  const semLugarVis = useMemo(() => arvore.semLugar.map(aplicar).filter(Boolean) as Item[], [arvore, aplicar]);

  const resumo = useMemo(() => {
    let nSetores = 0, comU = 0;
    const conta = (i: Item) => { if (i.tipo !== 'area' && i.tipo !== 'conselho') { nSetores++; if (i.proprios.length) comU++; } i.filhos.forEach(conta); };
    arvore.raizes.forEach(conta); arvore.semLugar.forEach(conta);
    return { nSetores, comU };
  }, [arvore]);

  const linha = (i: Item): React.ReactNode => {
    const aberto = !fechados[i.key];
    const temFilhos = i.filhos.length > 0;
    return (
      <div key={i.key}>
        <div className="flex items-start gap-2 py-1.5 pr-2 rounded-lg hover:bg-slate-50" style={{ paddingLeft: 8 + i.depth * 18 }}>
          <button type="button" className="mt-0.5 w-4 h-4 text-slate-400 shrink-0" disabled={!temFilhos}
            onClick={() => setFechados(f => ({ ...f, [i.key]: aberto }))} aria-label={aberto ? 'Recolher' : 'Expandir'}>
            {temFilhos ? (aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />) : null}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-sm ${i.tipo === 'area' || i.tipo === 'conselho' ? 'font-black text-slate-800' : 'font-bold text-slate-700'}`}>{i.nome}</span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[9px] font-black uppercase tracking-widest">
                Nível {i.depth + 1} · {i.virtual ? 'Setor do PA' : (TIPO_TXT[i.tipo] || i.tipo)}
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black ${i.proprios.length ? 'bg-emerald-50 text-emerald-600' : i.total ? 'bg-sky-50 text-sky-600' : 'bg-slate-50 text-slate-400'}`}>
                <Users className="w-3 h-3" />{i.proprios.length}{i.total !== i.proprios.length ? ` (${i.total} no ramo)` : ''}
              </span>
              {i.tambemSob && <span className="text-[9px] font-bold text-slate-400">também sob: {i.tambemSob.slice(1).join(', ') || i.tambemSob.join(', ')}</span>}
              {i.outroPai && (
                <span title={i.outroPai} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-600 text-[9px] font-black">
                  <AlertTriangle className="w-3 h-3" />integração diferente em outras missões
                </span>
              )}
            </div>
            {mostrarUsuarios && i.proprios.length > 0 && (
              <p className="text-[11px] font-bold text-slate-500 mt-0.5">{i.proprios.map(u => u.name).join(', ')}</p>
            )}
            {i.outroPai && <p className="text-[10px] font-bold text-amber-600 mt-0.5">{i.outroPai}</p>}
          </div>
        </div>
        {aberto && i.filhos.map(linha)}
      </div>
    );
  };

  return (
    <div className="space-y-4 bg-white p-5 rounded-3xl border border-slate-100">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h4 className="text-lg font-display font-black text-slate-800">Mapa de níveis dos setores</h4>
          <p className="text-[11px] font-bold text-slate-400">Estrutura de cada missão (Wop) com os setores do PA e os usuários.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={missaoId} onChange={e => setMissaoId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold">
            {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {([['todos', 'Todos'], ['com', 'Com usuários'], ['sem', 'Sem usuários']] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setFiltro(k)}
              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${filtro === k ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>{t}</button>
          ))}
          <label className="flex items-center gap-2 text-[11px] font-bold text-slate-500 cursor-pointer">
            <input type="checkbox" checked={mostrarUsuarios} onChange={e => setMostrarUsuarios(e.target.checked)} /> Mostrar nomes
          </label>
        </div>
      </div>

      {carregando && <p className="text-xs font-bold text-slate-400">Carregando…</p>}
      {erro && <p className="text-xs font-bold text-rose-500">{erro}</p>}

      {!carregando && !erro && missao && nosMissao.length === 0 && (
        <p className="text-xs font-bold text-amber-600 bg-amber-50 rounded-xl p-3">
          {missao.name} não tem estrutura do Wop no espelho (sem setores ou ministérios por enquanto). Se isso não está certo, sincronize a estrutura em Códigos de Convite.
          {arvore.semLugar.length > 0 ? ' Os setores do PA aparecem abaixo.' : ''}
        </p>
      )}

      {!carregando && !erro && missao && (nosMissao.length > 0 || arvore.semLugar.length > 0) && (
        <p className="text-[11px] font-bold text-slate-500">
          {resumo.nSetores} setor(es) em {missao.name} · {resumo.comU} com usuário · {resumo.nSetores - resumo.comU} sem usuário.
        </p>
      )}

      <div className="max-h-[32rem] overflow-y-auto">
        {raizesVis.map(linha)}
        {semLugarVis.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100">
            <p className="text-[10px] font-black uppercase text-slate-400 mb-1">Setores do PA sem lugar definido nesta missão</p>
            {semLugarVis.map(linha)}
          </div>
        )}
        {!carregando && !raizesVis.length && !semLugarVis.length && nosMissao.length > 0 && (
          <p className="text-xs font-bold text-slate-400 p-3">Nada para mostrar com este filtro.</p>
        )}
      </div>
    </div>
  );
}
