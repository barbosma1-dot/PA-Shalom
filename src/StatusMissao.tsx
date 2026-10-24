// Status da Missão (Dashboard do PA). Visível e editável só pelo Conselho Local da própria missão, pelo
// Responsável Regional da regional dela e pelo Administrador. O banco impõe isso (RLS: pa_can_manage_mission).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, Home, Image as ImageIcon, Plus, Pencil, Trash2, X, Lock, ChevronRight, ChevronDown, RefreshCw, UserMinus, UserCheck } from 'lucide-react';
import { Modal, ModalActions } from './kit';
import { supabase } from './lib/supabase';
import { soMissoes } from './lib/setorRegional';
import { triggerPessoasSync, pessoasSyncStatus, motivoEnvio, type PessoasSyncResult, type PessoasSyncStatus } from './lib/pessoasSync';

interface MissaoRow { id: string; name: string; regional_id?: string }
type Comunidade = 'vida' | 'alianca';
interface Pessoa {
  id: string; mission_id: string; community: Comunidade; name: string; sex: 'M' | 'F' | null;
  civil_status: 'solteiro' | 'casado' | 'celibatario' | 'padre' | null; situation: string | null;
  formative_level: string | null; house_id: string | null; couple_id: string | null;
  human_score: number | null; vocational_score: number | null; notes: string | null;
  // Sincronização com o Wop (nome, comunidade, nível, missão e ativo vêm e vão; o resto é só do PA)
  active: boolean; wop_member_id: string | null; wop_pending: boolean; wop_sync_error: string | null;
}
interface Casa { id: string; mission_id: string; name: string; address: string | null; score: number | null; score_note: string | null }
interface Casal { id: string; mission_id: string; community: Comunidade; children_count: number }
interface Celula { id: string; mission_id: string; name: string }
interface Fato { id: string; mission_id: string; title: string; body: string | null; event_date: string; photo_path: string | null }

// Níveis formativos iguais aos do Wop.
const NIVEIS_CV = ['D1', 'D2', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'Definitivo'];
const NIVEIS_CAL = ['P1', 'P2'];
const CIVIL: Array<{ k: NonNullable<Pessoa['civil_status']>; t: string }> = [
  { k: 'solteiro', t: 'Solteiro(a)' }, { k: 'casado', t: 'Casado(a)' }, { k: 'celibatario', t: 'Celibatário(a)' }, { k: 'padre', t: 'Padre' }
];
const SITUACOES = ['Ativo', 'Em discernimento', 'Afastado', 'Licença'];
const BUCKET = 'mission-history';

const cls = 'w-full px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold';
const lbl = 'text-[10px] font-bold text-slate-400 uppercase ml-1';
const media = (v: Array<number | null | undefined>) => {
  const n = v.filter((x): x is number => typeof x === 'number');
  return n.length ? (n.reduce((a, b) => a + b, 0) / n.length).toFixed(1).replace('.', ',') : '—';
};
const fmtData = (d: string) => { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };

async function reduzirImagem(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const esc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('imagem'))), 'image/jpeg', 0.82));
  } catch { return file; }
}

const Stat = ({ t, v, sub }: { t: string; v: React.ReactNode; sub?: string }) => (
  <div className="bg-slate-50 rounded-2xl p-3">
    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">{t}</p>
    <p className="text-xl font-display font-black text-slate-800">{v}</p>
    {sub && <p className="text-[10px] font-bold text-slate-400">{sub}</p>}
  </div>
);

function contar(pessoas: Pessoa[], casais: Casal[]) {
  const c = (f: (p: Pessoa) => boolean) => pessoas.filter(f).length;
  const idsCasais = new Set(pessoas.map(p => p.couple_id).filter(Boolean) as string[]);
  const filhos = casais.filter(x => idsCasais.has(x.id)).reduce((s, x) => s + (x.children_count || 0), 0);
  const niveis = new Map<string, number>();
  for (const p of pessoas) niveis.set(p.formative_level || 'Sem nível', (niveis.get(p.formative_level || 'Sem nível') || 0) + 1);
  return {
    total: pessoas.length, rapazes: c(p => p.sex === 'M'), mocas: c(p => p.sex === 'F'),
    casados: c(p => p.civil_status === 'casado'), solteiros: c(p => p.civil_status === 'solteiro'),
    celibatarios: c(p => p.civil_status === 'celibatario'), padres: c(p => p.civil_status === 'padre'),
    casais: idsCasais.size, filhos, niveis: Array.from(niveis.entries()),
    humano: media(pessoas.map(p => p.human_score)), vocacional: media(pessoas.map(p => p.vocational_score))
  };
}

// ---------------------------------------------------------------------------------------------
// Cartão no Dashboard: lista as missões; clicar abre o Status daquela missão.
// ---------------------------------------------------------------------------------------------
export function StatusMissaoCard({ missions, regionalId, missionId }: { missions: MissaoRow[]; regionalId: string; missionId: string }) {
  const [aberta, setAberta] = useState<string | null>(null);
  // Dobrável como os outros cartões do Dashboard; o estado fica salvo neste aparelho.
  const [colapsado, setColapsado] = useState<boolean>(() => {
    try { return localStorage.getItem('pa.statusMissao.colapsado') !== '0'; } catch { return true; }
  });
  const alternar = () => setColapsado(c => {
    const n = !c;
    try { localStorage.setItem('pa.statusMissao.colapsado', n ? '1' : '0'); } catch { /* sem armazenamento */ }
    return n;
  });
  const [resumo, setResumo] = useState<Record<string, { vida: number; alianca: number; casas: number }>>({});
  const lista = useMemo(() => soMissoes(missions)
    .filter(m => (regionalId === 'all' || m.regional_id === regionalId) && (missionId === 'all' || m.id === missionId))
    .sort((a, b) => a.name.localeCompare(b.name)), [missions, regionalId, missionId]);

  useEffect(() => {
    if (colapsado) return;
    (async () => {
      const [p, h] = await Promise.all([
        supabase.from('mission_people').select('mission_id, community, active'),
        supabase.from('mission_houses').select('mission_id')
      ]);
      const r: Record<string, { vida: number; alianca: number; casas: number }> = {};
      const get = (id: string) => (r[id] = r[id] || { vida: 0, alianca: 0, casas: 0 });
      for (const x of (p.data || []) as any[]) if (x.active !== false) get(x.mission_id)[x.community as Comunidade]++;
      for (const x of (h.data || []) as any[]) get(x.mission_id).casas++;
      setResumo(r);
    })();
  }, [aberta, colapsado]);

  const missao = missions.find(m => m.id === aberta);
  return (
    <div className="space-y-4 bg-white p-5 rounded-3xl border border-slate-100">
      <button type="button" onClick={alternar} aria-expanded={!colapsado} className="w-full flex items-center gap-2 text-left">
        <div className="p-2 bg-emerald-50 rounded-lg text-emerald-600"><Users className="w-4 h-4" /></div>
        <h3 className="font-display font-bold text-slate-900 text-sm">Status da Missão</h3>
        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-slate-400"><Lock className="w-3 h-3" />Conselho Local e acima</span>
        <ChevronDown className={`w-4 h-4 text-slate-400 ml-auto transition-transform ${colapsado ? '-rotate-90' : ''}`} />
      </button>
      {!colapsado && (<>
      <p className="text-[11px] font-bold text-slate-400">Toque numa missão para lançar e ver o histórico, os missionários, as residências e a Aliança.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {lista.map(m => {
          const r = resumo[m.id] || { vida: 0, alianca: 0, casas: 0 };
          return (
            <button key={m.id} type="button" onClick={() => setAberta(aberta === m.id ? null : m.id)}
              className={`text-left p-4 rounded-2xl border transition-all ${aberta === m.id ? 'border-brand-500 bg-brand-50/40' : 'border-slate-100 hover:bg-slate-50'}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-sm">{m.name}</span>
                <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${aberta === m.id ? 'rotate-90' : ''}`} />
              </div>
              <p className="text-[11px] font-bold text-slate-400 mt-1">{r.vida} na Vida · {r.alianca} na Aliança · {r.casas} residência(s)</p>
            </button>
          );
        })}
        {!lista.length && <p className="text-xs font-bold text-slate-400">Nenhuma missão neste filtro.</p>}
      </div>
      {missao && <StatusMissaoPanel missao={missao} onClose={() => setAberta(null)} />}
      </>)}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Painel de uma missão
// ---------------------------------------------------------------------------------------------
type Aba = 'resumo' | 'vida' | 'alianca' | 'casas' | 'historico';

export function StatusMissaoPanel({ missao, onClose }: { missao: MissaoRow; onClose: () => void }) {
  const [aba, setAba] = useState<Aba>('resumo');
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [casas, setCasas] = useState<Casa[]>([]);
  const [casais, setCasais] = useState<Casal[]>([]);
  const [celulas, setCelulas] = useState<Celula[]>([]);
  const [fatos, setFatos] = useState<Fato[]>([]);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [pessoaModal, setPessoaModal] = useState<{ p: Pessoa | null; comunidade: Comunidade } | null>(null);
  const [casaModal, setCasaModal] = useState<{ c: Casa | null } | null>(null);
  const [fatoModal, setFatoModal] = useState(false);
  const [novaCelula, setNovaCelula] = useState('');
  const [sync, setSync] = useState<{ busy: boolean; msg: string; st: PessoasSyncStatus | null }>({ busy: false, msg: '', st: null });

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const id = missao.id;
    const [p, h, c, ce, f] = await Promise.all([
      supabase.from('mission_people').select('*').eq('mission_id', id).order('name'),
      supabase.from('mission_houses').select('*').eq('mission_id', id).order('name'),
      supabase.from('mission_couples').select('*').eq('mission_id', id),
      supabase.from('mission_alianca_cells').select('*').eq('mission_id', id).order('name'),
      supabase.from('mission_history').select('*').eq('mission_id', id).order('event_date', { ascending: false })
    ]);
    const e = p.error || h.error || c.error || ce.error || f.error;
    if (e) setErro('Não foi possível carregar: ' + e.message);
    setPessoas((p.data || []) as Pessoa[]); setCasas((h.data || []) as Casa[]); setCasais((c.data || []) as Casal[]);
    setCelulas((ce.data || []) as Celula[]); setFatos((f.data || []) as Fato[]);
    const paths = ((f.data || []) as Fato[]).map(x => x.photo_path).filter(Boolean) as string[];
    if (paths.length) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
      const m: Record<string, string> = {};
      for (const x of data || []) if (x.path && x.signedUrl) m[x.path] = x.signedUrl;
      setFotos(m);
    } else setFotos({});
    setCarregando(false);
  }, [missao.id]);
  useEffect(() => { carregar(); }, [carregar]);

  // Sincroniza as pessoas com o Wop: traz o que mudou lá e envia o que foi editado aqui. O servidor limita a 1 por minuto.
  const sincronizar = useCallback(async (manual = false) => {
    setSync(s => ({ ...s, busy: true, msg: manual ? 'Sincronizando…' : s.msg }));
    const r: PessoasSyncResult = await triggerPessoasSync();
    const st = await pessoasSyncStatus();
    let msg = '';
    if (r.error === 'rede' || r.error === 'sem_sessao') msg = 'Sem conexão para sincronizar agora.';
    else if (r.configured === false) msg = 'A sincronização com o Wop ainda não está configurada.';
    else if (r.error) msg = 'Não foi possível sincronizar agora. Tente de novo em instantes.';
    else if (r.skipped === 'recent') msg = manual ? 'Já sincronizado há menos de 1 minuto.' : '';
    else if (r.skipped === 'running') msg = 'Outra sincronização está em andamento.';
    else if (r.push_error === 'chave_recusada') msg = 'O Wop recusou a chave de envio do PA. Avise o administrador.';
    else if (r.push_error) msg = 'Não foi possível enviar ao Wop agora; as edições continuam aguardando.';
    else if (r.push_configured === false) msg = 'Recebendo do Wop. O envio das edições do PA ao Wop ainda não está configurado.';
    setSync({ busy: false, msg, st });
    if ((r.changed ?? 0) > 0 || (r.push_sent ?? 0) > 0) carregar();
    return r;
  }, [carregar]);
  useEffect(() => { sincronizar(false); }, [sincronizar]);

  // Depois de salvar/desativar, tenta enviar logo; se o limite de 1 min barrar, repete uma vez após 61 s (enquanto o painel estiver aberto).
  const retryTimer = React.useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(retryTimer.current), []);
  const aposEdicao = useCallback(async () => {
    await carregar();
    const r = await sincronizar(false);
    if (r.skipped === 'recent' || r.skipped === 'running') {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = window.setTimeout(() => { sincronizar(false); }, 61000);
    }
  }, [carregar, sincronizar]);

  // Ativos primeiro; inativos (desligados no Wop ou desativados aqui) ficam no fim, apagados, e não entram nos números.
  const ordem = (a: Pessoa, b: Pessoa) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name, 'pt');
  const vida = useMemo(() => pessoas.filter(p => p.community === 'vida').sort(ordem), [pessoas]);
  const alianca = useMemo(() => pessoas.filter(p => p.community === 'alianca').sort(ordem), [pessoas]);
  const vidaAtiva = useMemo(() => vida.filter(p => p.active !== false), [vida]);
  const aliancaAtiva = useMemo(() => alianca.filter(p => p.active !== false), [alianca]);
  const cv = useMemo(() => contar(vidaAtiva, casais.filter(x => x.community === 'vida')), [vidaAtiva, casais]);
  const cal = useMemo(() => contar(aliancaAtiva, casais.filter(x => x.community === 'alianca')), [aliancaAtiva, casais]);
  const pendentes = pessoas.filter(p => p.wop_pending).length;
  const comErro = pessoas.filter(p => p.wop_sync_error).length;

  // Pessoa que vem do Wop nunca é apagada aqui (voltaria na próxima ressincronização): é desativada ou reativada, e a mudança vai ao Wop.
  const alternarAtivo = async (p: Pessoa) => {
    const ativar = p.active === false;
    if (!window.confirm(ativar ? `Reativar ${p.name}? A mudança também vai para o Wop.` : `Desativar ${p.name}? Ela some dos números e a mudança também vai para o Wop. Nada é apagado.`)) return;
    const { error } = await supabase.from('mission_people').update({
      active: ativar,
      situation: ativar ? (p.situation === 'Afastado' ? 'Ativo' : p.situation) : (!p.situation || p.situation === 'Ativo' ? 'Afastado' : p.situation)
    }).eq('id', p.id);
    if (error) { setErro(error.message); return; }
    aposEdicao();
  };
  const apagarPessoa = async (p: Pessoa) => {
    if (!window.confirm(`Remover ${p.name}?`)) return;
    const { error } = await supabase.from('mission_people').delete().eq('id', p.id);
    if (error) { setErro(error.message); return; }
    if (p.couple_id && !pessoas.some(x => x.id !== p.id && x.couple_id === p.couple_id)) await supabase.from('mission_couples').delete().eq('id', p.couple_id);
    carregar();
  };
  const apagarCasa = async (c: Casa) => {
    if (!window.confirm(`Remover a residência ${c.name}? As pessoas dela ficam sem residência.`)) return;
    const { error } = await supabase.from('mission_houses').delete().eq('id', c.id);
    if (error) setErro(error.message); else carregar();
  };
  const apagarFato = async (f: Fato) => {
    if (!window.confirm('Remover este fato do histórico?')) return;
    if (f.photo_path) await supabase.storage.from(BUCKET).remove([f.photo_path]);
    const { error } = await supabase.from('mission_history').delete().eq('id', f.id);
    if (error) setErro(error.message); else carregar();
  };
  const addCelula = async () => {
    const n = novaCelula.trim(); if (!n) return;
    const { error } = await supabase.from('mission_alianca_cells').insert({ mission_id: missao.id, name: n });
    if (error) setErro(error.message); else { setNovaCelula(''); carregar(); }
  };
  const apagarCelula = async (c: Celula) => {
    const { error } = await supabase.from('mission_alianca_cells').delete().eq('id', c.id);
    if (error) setErro(error.message); else carregar();
  };

  const porCasa = (id: string) => vidaAtiva.filter(p => p.house_id === id);
  const nomeCasa = (id: string | null) => casas.find(c => c.id === id)?.name;

  const cartaoPessoa = (p: Pessoa) => (
    <div key={p.id} className={`p-3 rounded-2xl border border-slate-100 flex items-start justify-between gap-3 ${p.active === false ? 'opacity-60' : ''}`}>
      <div className="min-w-0">
        <p className="font-bold text-slate-800 text-sm truncate">{p.name}{p.active === false && <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-slate-400">Inativo</span>}</p>
        <p className="text-[11px] font-bold text-slate-400">
          {[p.sex === 'M' ? 'Homem' : p.sex === 'F' ? 'Mulher' : null, CIVIL.find(c => c.k === p.civil_status)?.t, p.formative_level, p.situation, p.community === 'vida' ? nomeCasa(p.house_id) : null].filter(Boolean).join(' · ') || 'Sem detalhes'}
        </p>
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mt-1">
          Humano {p.human_score ?? '—'}/10 · Vocacional {p.vocational_score ?? '—'}/10
        </p>
        {p.notes && <p className="text-[11px] text-slate-500 mt-1">{p.notes}</p>}
        {p.wop_sync_error
          ? <p className="text-[10px] font-bold text-rose-500 mt-1">{motivoEnvio(p.wop_sync_error)} Edite e salve para tentar de novo.</p>
          : p.wop_pending
            ? <p className="text-[10px] font-bold text-amber-600 mt-1">Aguardando envio ao Wop</p>
            : p.wop_member_id && <p className="text-[10px] font-bold text-emerald-600 mt-1">Sincronizado com o Wop</p>}
      </div>
      <div className="flex gap-1 shrink-0">
        <button type="button" onClick={() => setPessoaModal({ p, comunidade: p.community })} className="p-2 rounded-xl bg-slate-50 text-slate-500 hover:bg-slate-100" aria-label="Editar"><Pencil className="w-4 h-4" /></button>
        {p.wop_member_id
          ? <button type="button" onClick={() => alternarAtivo(p)} className={`p-2 rounded-xl ${p.active === false ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100' : 'bg-rose-50 text-rose-500 hover:bg-rose-100'}`} aria-label={p.active === false ? 'Reativar' : 'Desativar'}>{p.active === false ? <UserCheck className="w-4 h-4" /> : <UserMinus className="w-4 h-4" />}</button>
          : <button type="button" onClick={() => apagarPessoa(p)} className="p-2 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100" aria-label="Remover"><Trash2 className="w-4 h-4" /></button>}
      </div>
    </div>
  );

  const blocoNumeros = (c: ReturnType<typeof contar>, extra?: React.ReactNode) => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Stat t="Pessoas" v={c.total} />
      <Stat t="Homens / Mulheres" v={`${c.rapazes} / ${c.mocas}`} />
      <Stat t="Casados" v={c.casados} sub={`${c.casais} casal(is)`} />
      <Stat t="Solteiros" v={c.solteiros} />
      <Stat t="Celibatários" v={c.celibatarios} />
      <Stat t="Padres" v={c.padres} />
      <Stat t="Nota humana (média)" v={c.humano} />
      <Stat t="Nota vocacional (média)" v={c.vocacional} />
      {extra}
    </div>
  );
  const listaNiveis = (c: ReturnType<typeof contar>) => (
    <div className="flex flex-wrap gap-2">
      {c.niveis.length ? c.niveis.sort((a, b) => a[0].localeCompare(b[0], 'pt', { numeric: true })).map(([n, q]) => (
        <span key={n} className="px-3 py-1 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-black">{n}: {q}</span>
      )) : <span className="text-xs font-bold text-slate-400">Nenhum nível informado.</span>}
    </div>
  );

  const abas: Array<[Aba, string]> = [['resumo', 'Resumo'], ['vida', 'Comunidade de Vida'], ['alianca', 'Comunidade de Aliança'], ['casas', 'Residências'], ['historico', 'Histórico']];

  return (
    <div className="border-t border-slate-100 pt-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-lg font-display font-black text-slate-800">Status · {missao.name}</h4>
        <button type="button" onClick={onClose} className="p-2 rounded-xl bg-slate-50 text-slate-400 hover:bg-slate-100" aria-label="Fechar"><X className="w-4 h-4" /></button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {abas.map(([k, t]) => (
          <button key={k} type="button" onClick={() => setAba(k)}
            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border whitespace-nowrap ${aba === k ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200'}`}>{t}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-slate-400">
        <button type="button" onClick={() => sincronizar(true)} disabled={sync.busy} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
          <RefreshCw className={`w-3 h-3 ${sync.busy ? 'animate-spin' : ''}`} />Sincronizar com o Wop
        </button>
        <span>{sync.st?.last_ok_at ? `Última sincronização: ${new Date(sync.st.last_ok_at).toLocaleString('pt-BR')}` : 'Ainda não sincronizado'}</span>
        {pendentes > 0 && <span className="text-amber-600">{pendentes} aguardando envio</span>}
        {comErro > 0 && <span className="text-rose-500">{comErro} com erro de envio</span>}
        {sync.msg && <span className="text-slate-500">{sync.msg}</span>}
      </div>
      {carregando && <p className="text-xs font-bold text-slate-400">Carregando…</p>}
      {erro && <p className="text-xs font-bold text-rose-500">{erro}</p>}

      {aba === 'resumo' && !carregando && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h5 className="text-[11px] font-black uppercase tracking-widest text-slate-500">Comunidade de Vida</h5>
            {blocoNumeros(cv, <>
              <Stat t="Filhos de casais" v={cv.filhos} />
              <Stat t="Residências" v={casas.length} sub={casas.length ? `${(vidaAtiva.filter(p => p.house_id).length / casas.length).toFixed(1).replace('.', ',')} pessoas por residência` : undefined} />
              <Stat t="Nota das residências (média)" v={media(casas.map(c => c.score))} />
            </>)}
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Por nível formativo</p>
            {listaNiveis(cv)}
          </section>
          <section className="space-y-3">
            <h5 className="text-[11px] font-black uppercase tracking-widest text-slate-500">Comunidade de Aliança</h5>
            {blocoNumeros(cal, <>
              <Stat t="Células da Aliança" v={celulas.length} />
              <Stat t="Filhos de casais" v={cal.filhos} />
            </>)}
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Por nível formativo</p>
            {listaNiveis(cal)}
          </section>
        </div>
      )}

      {aba === 'vida' && !carregando && (
        <div className="space-y-3">
          <button type="button" onClick={() => setPessoaModal({ p: null, comunidade: 'vida' })} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-[10px] font-black uppercase tracking-widest"><Plus className="w-4 h-4" />Novo missionário</button>
          {vida.length === 0 && <p className="text-xs font-bold text-slate-400">Nenhum missionário cadastrado nesta missão.</p>}
          {vida.map(cartaoPessoa)}
        </div>
      )}

      {aba === 'alianca' && !carregando && (
        <div className="space-y-4">
          <button type="button" onClick={() => setPessoaModal({ p: null, comunidade: 'alianca' })} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-[10px] font-black uppercase tracking-widest"><Plus className="w-4 h-4" />Novo irmão da Aliança</button>
          {alianca.length === 0 && <p className="text-xs font-bold text-slate-400">Nenhum irmão da Aliança cadastrado nesta missão.</p>}
          {alianca.map(cartaoPessoa)}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Células da Aliança ({celulas.length})</p>
            <div className="flex gap-2">
              <input value={novaCelula} onChange={e => setNovaCelula(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addCelula(); }} className={cls} placeholder="Nome da célula" />
              <button type="button" onClick={addCelula} className="px-4 rounded-xl bg-slate-800 text-white text-[10px] font-black uppercase">Adicionar</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {celulas.map(c => (
                <span key={c.id} className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-black">
                  {c.name}<button type="button" onClick={() => apagarCelula(c)} aria-label="Remover célula"><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {aba === 'casas' && !carregando && (
        <div className="space-y-3">
          <button type="button" onClick={() => setCasaModal({ c: null })} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-[10px] font-black uppercase tracking-widest"><Plus className="w-4 h-4" />Nova residência</button>
          {casas.length === 0 && <p className="text-xs font-bold text-slate-400">Nenhuma residência comunitária cadastrada.</p>}
          {casas.map(c => {
            const gente = porCasa(c.id);
            return (
              <div key={c.id} className="p-4 rounded-2xl border border-slate-100 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 text-sm flex items-center gap-2"><Home className="w-4 h-4 text-slate-400" />{c.name}</p>
                  {c.address && <p className="text-[11px] font-bold text-slate-400">{c.address}</p>}
                  <p className="text-[11px] font-bold text-slate-500 mt-1">
                    {gente.length} pessoa(s) · {gente.filter(p => p.sex === 'M').length} homem(ns) · {gente.filter(p => p.sex === 'F').length} mulher(es)
                  </p>
                  {gente.length > 0 && <p className="text-[11px] text-slate-400">{gente.map(p => p.name).join(', ')}</p>}
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mt-1">Nota da residência: {c.score ?? '—'}/10</p>
                  {c.score_note && <p className="text-[11px] text-slate-500">{c.score_note}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => setCasaModal({ c })} className="p-2 rounded-xl bg-slate-50 text-slate-500" aria-label="Editar"><Pencil className="w-4 h-4" /></button>
                  <button type="button" onClick={() => apagarCasa(c)} className="p-2 rounded-xl bg-rose-50 text-rose-500" aria-label="Remover"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
          {vidaAtiva.some(p => !p.house_id) && <p className="text-[11px] font-bold text-amber-600">{vidaAtiva.filter(p => !p.house_id).length} missionário(s) sem residência.</p>}
        </div>
      )}

      {aba === 'historico' && !carregando && (
        <div className="space-y-3">
          <button type="button" onClick={() => setFatoModal(true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-[10px] font-black uppercase tracking-widest"><ImageIcon className="w-4 h-4" />Novo fato</button>
          {fatos.length === 0 && <p className="text-xs font-bold text-slate-400">Nenhum fato registrado nesta missão.</p>}
          {fatos.map(f => (
            <div key={f.id} className="p-4 rounded-2xl border border-slate-100 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{fmtData(f.event_date)}</p>
                  <p className="font-bold text-slate-800 text-sm">{f.title}</p>
                </div>
                <button type="button" onClick={() => apagarFato(f)} className="p-2 rounded-xl bg-rose-50 text-rose-500" aria-label="Remover"><Trash2 className="w-4 h-4" /></button>
              </div>
              {f.body && <p className="text-sm text-slate-600 whitespace-pre-wrap">{f.body}</p>}
              {f.photo_path && fotos[f.photo_path] && <img src={fotos[f.photo_path]} alt={f.title} className="rounded-2xl max-h-72 w-auto object-cover" loading="lazy" />}
            </div>
          ))}
        </div>
      )}

      {pessoaModal && (
        <PessoaModal missionId={missao.id} comunidade={pessoaModal.comunidade} editing={pessoaModal.p} casas={casas} pessoas={pessoas} casais={casais}
          onClose={() => setPessoaModal(null)} onSaved={aposEdicao} onError={setErro} />
      )}
      {casaModal && <CasaModal missionId={missao.id} editing={casaModal.c} onClose={() => setCasaModal(null)} onSaved={carregar} onError={setErro} />}
      {fatoModal && <FatoModal missionId={missao.id} onClose={() => setFatoModal(false)} onSaved={carregar} onError={setErro} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Formulários
// ---------------------------------------------------------------------------------------------
const nota = (v: string): number | null => { if (v === '') return null; const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : null; };

function PessoaModal({ missionId, comunidade, editing, casas, pessoas, casais, onClose, onSaved, onError }: {
  missionId: string; comunidade: Comunidade; editing: Pessoa | null; casas: Casa[]; pessoas: Pessoa[]; casais: Casal[];
  onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const [name, setName] = useState(editing?.name || '');
  const [sex, setSex] = useState(editing?.sex || '');
  const [civil, setCivil] = useState(editing?.civil_status || '');
  const [situacao, setSituacao] = useState(editing?.situation || '');
  const [nivel, setNivel] = useState(editing?.formative_level || '');
  const [casaId, setCasaId] = useState(editing?.house_id || '');
  const [casalId, setCasalId] = useState(editing?.couple_id || '__novo');
  const [filhos, setFilhos] = useState(String(casais.find(c => c.id === editing?.couple_id)?.children_count ?? 0));
  const [humano, setHumano] = useState(editing?.human_score != null ? String(editing.human_score) : '');
  const [vocacional, setVocacional] = useState(editing?.vocational_score != null ? String(editing.vocational_score) : '');
  const [notas, setNotas] = useState(editing?.notes || '');
  const [ativo, setAtivo] = useState(editing ? editing.active !== false : true);
  const [saving, setSaving] = useState(false);
  const niveis = comunidade === 'vida' ? NIVEIS_CV : NIVEIS_CAL;
  const casaisDaComunidade = casais.filter(c => c.community === comunidade);
  const rotuloCasal = (id: string) => pessoas.filter(p => p.couple_id === id && p.id !== editing?.id).map(p => p.name).join(' e ') || 'Casal sem outro integrante';

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      let couple_id: string | null = null;
      if (civil === 'casado') {
        const n = Math.max(0, parseInt(filhos) || 0);
        if (casalId === '__novo') {
          const { data, error } = await supabase.from('mission_couples').insert({ mission_id: missionId, community: comunidade, children_count: n }).select('id').single();
          if (error) throw error; couple_id = data.id;
        } else {
          const { error } = await supabase.from('mission_couples').update({ children_count: n }).eq('id', casalId);
          if (error) throw error; couple_id = casalId;
        }
      }
      const row = {
        mission_id: missionId, community: comunidade, name: name.trim(), sex: sex || null, civil_status: civil || null,
        situation: situacao || null, formative_level: nivel || null, house_id: comunidade === 'vida' ? (casaId || null) : null,
        couple_id, human_score: nota(humano), vocational_score: nota(vocacional), notes: notas.trim() || null,
        active: ativo
        // updated_at é carimbado pelo banco quando muda nome, nível ou ativo (relógio do aparelho não entra na regra "vale a mais recente")
      };
      const { error } = editing
        ? await supabase.from('mission_people').update(row).eq('id', editing.id)
        : await supabase.from('mission_people').insert(row);
      if (error) throw error;
      onSaved(); onClose();
    } catch (err: any) { onError(err?.message || 'Não foi possível salvar.'); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title={`${editing ? 'Editar' : 'Novo'} ${comunidade === 'vida' ? 'missionário' : 'irmão da Aliança'}`}
      footer={<ModalActions onCancel={onClose} formId="pa-pessoa" confirmLabel="Salvar" loading={saving} />}>
      <form id="pa-pessoa" onSubmit={salvar} className="space-y-4">
        <div className="space-y-1"><label className={lbl}>Nome</label><input value={name} onChange={e => setName(e.target.value)} required className={cls} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><label className={lbl}>Sexo</label>
            <select value={sex} onChange={e => setSex(e.target.value as any)} className={cls}><option value="">—</option><option value="M">Homem</option><option value="F">Mulher</option></select></div>
          <div className="space-y-1"><label className={lbl}>Estado</label>
            <select value={civil} onChange={e => setCivil(e.target.value as any)} className={cls}><option value="">—</option>{CIVIL.map(c => <option key={c.k} value={c.k}>{c.t}</option>)}</select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><label className={lbl}>Situação</label>
            <select value={situacao} onChange={e => setSituacao(e.target.value)} className={cls}><option value="">—</option>{SITUACOES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
          <div className="space-y-1"><label className={lbl}>Nível formativo</label>
            <select value={nivel} onChange={e => setNivel(e.target.value)} className={cls}><option value="">—</option>{niveis.map(n => <option key={n} value={n}>{n}</option>)}</select></div>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" checked={ativo} onChange={e => {
            const v = e.target.checked; setAtivo(v);
            if (!v && (situacao === '' || situacao === 'Ativo')) setSituacao('Afastado');
            if (v && situacao === 'Afastado') setSituacao('Ativo');
          }} />
          Ativo na comunidade
        </label>
        <p className="text-[10px] font-bold text-slate-400">Nome, comunidade, nível, missão e “ativo” são sincronizados com o Wop (vale a edição mais recente). Sexo, estado, residência, casal, notas e as demais informações ficam só no PA.</p>
        {comunidade === 'vida' && (
          <div className="space-y-1"><label className={lbl}>Residência comunitária</label>
            <select value={casaId} onChange={e => setCasaId(e.target.value)} className={cls}><option value="">Sem residência</option>{casas.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        )}
        {civil === 'casado' && (
          <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50">
            <div className="space-y-1"><label className={lbl}>Casal</label>
              <select value={casalId} onChange={e => { setCasalId(e.target.value); const c = casais.find(x => x.id === e.target.value); if (c) setFilhos(String(c.children_count)); }} className={cls}>
                <option value="__novo">Novo casal</option>
                {casaisDaComunidade.map(c => <option key={c.id} value={c.id}>{rotuloCasal(c.id)}</option>)}
              </select></div>
            <div className="space-y-1"><label className={lbl}>Filhos do casal</label><input type="number" min={0} value={filhos} onChange={e => setFilhos(e.target.value)} className={cls} /></div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><label className={lbl}>Nota humana (0–10)</label><input type="number" min={0} max={10} value={humano} onChange={e => setHumano(e.target.value)} className={cls} /></div>
          <div className="space-y-1"><label className={lbl}>Nota vocacional (0–10)</label><input type="number" min={0} max={10} value={vocacional} onChange={e => setVocacional(e.target.value)} className={cls} /></div>
        </div>
        <div className="space-y-1"><label className={lbl}>Observações</label><textarea value={notas} onChange={e => setNotas(e.target.value)} rows={3} className={cls} /></div>
      </form>
    </Modal>
  );
}

function CasaModal({ missionId, editing, onClose, onSaved, onError }: {
  missionId: string; editing: Casa | null; onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const [name, setName] = useState(editing?.name || '');
  const [address, setAddress] = useState(editing?.address || '');
  const [score, setScore] = useState(editing?.score != null ? String(editing.score) : '');
  const [scoreNote, setScoreNote] = useState(editing?.score_note || '');
  const [saving, setSaving] = useState(false);
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    const row = { mission_id: missionId, name: name.trim(), address: address.trim() || null, score: nota(score), score_note: scoreNote.trim() || null, scored_at: score === '' ? null : new Date().toISOString() };
    const { error } = editing ? await supabase.from('mission_houses').update(row).eq('id', editing.id) : await supabase.from('mission_houses').insert(row);
    setSaving(false);
    if (error) { onError(error.message); return; }
    onSaved(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={editing ? 'Editar residência' : 'Nova residência comunitária'}
      footer={<ModalActions onCancel={onClose} formId="pa-casa" confirmLabel="Salvar" loading={saving} />}>
      <form id="pa-casa" onSubmit={salvar} className="space-y-4">
        <div className="space-y-1"><label className={lbl}>Nome da residência</label><input value={name} onChange={e => setName(e.target.value)} required className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Endereço (opcional)</label><input value={address} onChange={e => setAddress(e.target.value)} className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Nota da residência (0–10)</label><input type="number" min={0} max={10} value={score} onChange={e => setScore(e.target.value)} className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Observação da nota</label><textarea value={scoreNote} onChange={e => setScoreNote(e.target.value)} rows={3} className={cls} /></div>
      </form>
    </Modal>
  );
}

function FatoModal({ missionId, onClose, onSaved, onError }: { missionId: string; onClose: () => void; onSaved: () => void; onError: (m: string) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [foto, setFoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      let photo_path: string | null = null;
      if (foto) {
        const blob = await reduzirImagem(foto);
        photo_path = `${missionId}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from(BUCKET).upload(photo_path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
      }
      const { error } = await supabase.from('mission_history').insert({ mission_id: missionId, title: title.trim(), body: body.trim() || null, event_date: data, photo_path });
      if (error) { if (photo_path) await supabase.storage.from(BUCKET).remove([photo_path]); throw error; }
      onSaved(); onClose();
    } catch (err: any) { onError(err?.message || 'Não foi possível salvar o fato.'); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Novo fato do histórico"
      footer={<ModalActions onCancel={onClose} formId="pa-fato" confirmLabel="Salvar" loading={saving} />}>
      <form id="pa-fato" onSubmit={salvar} className="space-y-4">
        <div className="space-y-1"><label className={lbl}>Título</label><input value={title} onChange={e => setTitle(e.target.value)} required className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Data do fato</label><input type="date" value={data} onChange={e => setData(e.target.value)} required className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Texto</label><textarea value={body} onChange={e => setBody(e.target.value)} rows={5} className={cls} /></div>
        <div className="space-y-1"><label className={lbl}>Foto (opcional)</label>
          <input type="file" accept="image/*" onChange={e => setFoto(e.target.files?.[0] || null)} className="text-sm font-bold text-slate-500" /></div>
      </form>
    </Modal>
  );
}
