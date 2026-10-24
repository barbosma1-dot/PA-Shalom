// Filtros de "Tarefas" (Dashboard e aba Minhas Tarefas): mesma regra nos dois lugares.
// Cada pessoa só filtra o que está abaixo dela: membros submissos, níveis, áreas e ministérios submissos.
import React from 'react';
import type { WopNo } from './WopEstrutura';

export const ME = '__me';

export interface TaskScopeFilter { memberId: string | null; level: string | null; area: string | null; sectorId: string | null; }
export const EMPTY_TASK_SCOPE: TaskScopeFilter = { memberId: null, level: null, area: null, sectorId: null };
export const taskScopeActive = (f: TaskScopeFilter) => !!(f.memberId || f.level || f.area || f.sectorId);

export interface ScopePerson { id: string; name: string; role?: string | null; sector_id?: string | null; }
export interface ScopeSector { id: string; name: string; wop_no_nome?: string | null; wop_superior_nome?: string | null; }

// Tudo que as telas precisam saber sobre o escopo de quem está logado (montado uma vez no App).
export interface TaskScopeCtx {
  meId: string | null;
  people: ScopePerson[];          // eu + membros submissos a mim
  levels: string[];               // níveis (cargos) presentes entre os submissos
  areas: string[];                // áreas presentes entre os submissos
  sectorOptions: ScopeSector[];   // ministérios que posso escolher (os meus e os submissos)
  areaOfPerson: (p: ScopePerson) => string | null;
  sectorIdsFor: (sectorId: string) => Set<string>; // ministério escolhido + subordinados
}

export const AREA_NOME: Record<string, string> = {
  missionario: 'Missionária', apostolico: 'Apostólica', financeiro: 'Financeira', formativo: 'Formativa'
};
export const LEVEL_NOME: Record<string, string> = {
  admin: 'Administrador', regional_coordinator: 'Responsável Regional', mission_coordinator: 'Responsável Local',
  sector_coordinator: 'Coordenador', user: 'Membro'
};

// Área do setor: vem do nó do Wop ligado ao setor (ou do nó superior, para setores sem nó próprio, como Eventos).
export function areaOfSector(sector: ScopeSector | undefined | null, nos: WopNo[]): string | null {
  if (!sector) return null;
  const nome = sector.wop_no_nome || sector.wop_superior_nome;
  if (!nome) return null;
  const hit = nos.find(n => n.nome === nome && n.area);
  return hit?.area || null;
}

// Mantém só as tarefas dentro do meu escopo (eu + submissos) e aplica os filtros escolhidos.
export function filterTasksByScope<T extends { responsible_id?: string | null }>(
  tasks: T[], f: TaskScopeFilter, ctx: TaskScopeCtx
): T[] {
  const byId = new Map(ctx.people.map(p => [String(p.id), p]));
  const member = f.memberId === ME ? ctx.meId : f.memberId;
  const sectorIds = f.sectorId ? ctx.sectorIdsFor(f.sectorId) : null;
  return tasks.filter(t => {
    const p = byId.get(String(t.responsible_id));
    if (!p) return false; // fora do meu escopo
    if (member && String(p.id) !== String(member)) return false;
    if (f.level && p.role !== f.level) return false;
    if (f.area && ctx.areaOfPerson(p) !== f.area) return false;
    if (sectorIds && !(p.sector_id && sectorIds.has(String(p.sector_id)))) return false;
    return true;
  });
}

export function TaskScopeBar(props: {
  filter: TaskScopeFilter; onChange: (f: TaskScopeFilter) => void; ctx: TaskScopeCtx; showMine?: boolean;
}) {
  const { filter, onChange, ctx, showMine = true } = props;
  const mineOn = filter.memberId === ME || (!!ctx.meId && filter.memberId === ctx.meId);
  const sel = 'px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 outline-none max-w-[11rem]';
  const btn = (on: boolean) =>
    `px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${on ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`;
  const others = ctx.people.filter(p => String(p.id) !== String(ctx.meId));
  const hasOthers = showMine ? others.length > 0 : ctx.people.length > 0;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {showMine && <button type="button" className={btn(mineOn)} onClick={() => onChange({ ...filter, memberId: mineOn ? null : ME })}>Só minhas</button>}
      {hasOthers && (
        <select value={mineOn ? '' : (filter.memberId || '')} aria-label="Filtrar por membro submisso"
          onChange={e => onChange({ ...filter, memberId: e.target.value || null })} className={sel}>
          <option value="">Todos os membros</option>
          {[...ctx.people].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(p => (
            <option key={p.id} value={p.id}>{p.name}{String(p.id) === String(ctx.meId) ? ' (eu)' : ''}</option>
          ))}
        </select>
      )}
      {ctx.levels.length > 1 && (
        <select value={filter.level || ''} aria-label="Filtrar por nível" onChange={e => onChange({ ...filter, level: e.target.value || null })} className={sel}>
          <option value="">Todos os níveis</option>
          {ctx.levels.map(l => <option key={l} value={l}>{LEVEL_NOME[l] || l}</option>)}
        </select>
      )}
      {ctx.areas.length > 1 && (
        <select value={filter.area || ''} aria-label="Filtrar por área" onChange={e => onChange({ ...filter, area: e.target.value || null })} className={sel}>
          <option value="">Todas as áreas</option>
          {ctx.areas.map(a => <option key={a} value={a}>{AREA_NOME[a] || a}</option>)}
        </select>
      )}
      {ctx.sectorOptions.length > 1 && (
        <select value={filter.sectorId || ''} aria-label="Filtrar por ministério (inclui subordinados)"
          title="Mostra o ministério escolhido e os que estão abaixo dele"
          onChange={e => onChange({ ...filter, sectorId: e.target.value || null })} className={sel}>
          <option value="">Todos os ministérios</option>
          {[...ctx.sectorOptions].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      {taskScopeActive(filter) && (
        <button type="button" className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600" onClick={() => onChange(EMPTY_TASK_SCOPE)}>Limpar</button>
      )}
    </div>
  );
}
