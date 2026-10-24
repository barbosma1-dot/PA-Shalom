// "Conselho Regional" NÃO é uma missão: é um setor dentro do Conselho Regional, com autonomia em relação às
// missões e planejamento próprio, mas sem estrutura de missão (sem Vida/Aliança, residências, células etc.).
// Ele continua existindo como escopo de planejamento (metas, ações, tarefas), só não entra nas telas de missão.
// Reconhecido pelo nome ("Conselho Regional Sul", "Conselho Regional Norte"...). Mantido em um único lugar
// para que, se um dia houver uma coluna própria no banco, só esta função mude.
export const isSetorRegional = (m?: { name?: string | null } | null): boolean =>
  /^\s*conselho\s+regional\b/i.test(m?.name || '');

/** Só as missões de verdade (sem os setores do Conselho Regional). */
export const soMissoes = <T extends { name?: string | null }>(list: T[]): T[] => list.filter(m => !isSetorRegional(m));
