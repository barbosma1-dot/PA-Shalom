// Filtros compartilhados do Kanban (Fluxo de Trabalho) e do Acompanhamento (cronograma):
// por membro, "só minhas" e "atrasadas". Funciona para ações e atividades.
import React from 'react';

export interface FlowFilter { memberId: string | null; late: boolean; sectorId: string | null; }
export const EMPTY_FLOW_FILTER: FlowFilter = { memberId: null, late: false, sectorId: null };
export const flowFilterActive = (f: FlowFilter) => !!f.memberId || f.late || !!f.sectorId;

interface ActionLike { id: string; status?: string; due_date?: string | null; responsible_id?: string | null; sector_id?: string | null; }
interface TaskLike { action_id?: string | null; status?: string; due_date?: string | null; end_date?: string | null; responsible_id?: string | null; }

const todayStr = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const isOpen = (status?: string) => status !== 'realizado' && status !== 'cancelado';

// sectorIds: setor escolhido + subordinados (calculado fora). Atividade entra se a ação dela for de um desses setores.
export function filterFlowTasks<T extends TaskLike>(tasks: T[], f: FlowFilter, actions: ActionLike[] = [], sectorIds: Set<string> | null = null): T[] {
  if (!flowFilterActive(f)) return tasks;
  const today = todayStr();
  const okActions = f.sectorId && sectorIds
    ? new Set(actions.filter(a => sectorIds.has(String(a.sector_id))).map(a => String(a.id)))
    : null;
  return tasks.filter(t => {
    if (okActions && !okActions.has(String(t.action_id))) return false;
    if (f.memberId && String(t.responsible_id) !== String(f.memberId)) return false;
    if (f.late) {
      const due = String(t.end_date || t.due_date || '').slice(0, 10);
      if (!due || due >= today || !isOpen(t.status)) return false;
    }
    return true;
  });
}

// Uma ação entra se for do membro, ou se alguma atividade dela for do membro (mesma regra do filtro por membro).
export function filterFlowActions<A extends ActionLike, T extends TaskLike>(actions: A[], tasks: T[], f: FlowFilter, sectorIds: Set<string> | null = null): A[] {
  if (!flowFilterActive(f)) return actions;
  const today = todayStr();
  return actions.filter(a => {
    if (f.sectorId && sectorIds && !sectorIds.has(String(a.sector_id))) return false;
    if (f.memberId) {
      const mine = String(a.responsible_id) === String(f.memberId)
        || tasks.some(t => String(t.action_id) === String(a.id) && String(t.responsible_id) === String(f.memberId));
      if (!mine) return false;
    }
    if (f.late) {
      const due = String(a.due_date || '').slice(0, 10);
      if (!due || due >= today || !isOpen(a.status)) return false;
    }
    return true;
  });
}

export function FlowFilterBar(props: {
  filter: FlowFilter; onChange: (f: FlowFilter) => void;
  members: Array<{ id: string; name: string }>; meId?: string | null;
  // Setores que a pessoa pode escolher (regra dos cargos). Com menos de 2, o seletor não aparece.
  sectors?: Array<{ id: string; name: string }>;
}) {
  const { filter, onChange, members, meId, sectors = [] } = props;
  const mineOn = !!meId && filter.memberId === meId;
  const btn = (on: boolean) =>
    `px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${on ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      {meId && (
        <button type="button" className={btn(mineOn)} onClick={() => onChange({ ...filter, memberId: mineOn ? null : meId })}>Só minhas</button>
      )}
      <select
        value={filter.memberId || ''}
        onChange={e => onChange({ ...filter, memberId: e.target.value || null })}
        className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 outline-none max-w-[14rem]"
        aria-label="Filtrar por membro"
      >
        <option value="">Todos os membros</option>
        {[...members].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {sectors.length > 1 && (
        <select
          value={filter.sectorId || ''}
          onChange={e => onChange({ ...filter, sectorId: e.target.value || null })}
          className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 outline-none max-w-[14rem]"
          aria-label="Filtrar por setor (inclui subordinados)"
          title="Mostra o setor escolhido e os que estão abaixo dele na estrutura"
        >
          <option value="">Todos os setores</option>
          {[...sectors].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      )}
      <button type="button" className={btn(filter.late)} onClick={() => onChange({ ...filter, late: !filter.late })}>Atrasadas</button>
      {flowFilterActive(filter) && (
        <button type="button" className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600" onClick={() => onChange(EMPTY_FLOW_FILTER)}>Limpar</button>
      )}
    </div>
  );
}
