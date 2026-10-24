import { ThemeToggle, GoogleLogin, Modal, ModalActions, LogoMenuButton } from './kit';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  Plus, 
  Calendar, 
  Users, 
  ChevronRight, 
  CheckCircle2, 
  Circle, 
  Clock, 
  Filter,
  Bell,
  Target,
  Key,
  Briefcase,
  ChevronDown,
  CalendarDays,
  Pencil,
  DollarSign,
  Trash2,
  Search,
  Lock,
  MapPin,
  Inbox,
  User as UserIcon,
  Globe,
  Map as MapIcon,
  AlertCircle,
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  Layout,
  Columns,
  ListTodo,
  CheckSquare,
  Clipboard as ClipboardIcon,
  ExternalLink,
  X,
  Mail,
  LogOut,
  ArrowLeft,
  Settings,
  LayoutDashboard,
  PieChart as PieChartIcon,
  BarChart as BarChartIcon,
  TrendingUp,
  Terminal,
  ShieldCheck,
  ListChecks
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  Tooltip as RechartsTooltip 
} from 'recharts';
import { supabase } from './lib/supabase';
import { FlowFilterBar, EMPTY_FLOW_FILTER, filterFlowActions, filterFlowTasks, type FlowFilter } from './FlowFilters';
import { useWopEstrutura, WopCodeFields, WopStatusBadge, solicitarConviteWop, consultarStatusWop, subordinateSectorIds, EMPTY_CODE_SELECTION, type CodeSelection } from './WopEstrutura';
import { TaskScopeBar, EMPTY_TASK_SCOPE, ME as TASK_SCOPE_ME, filterTasksByScope, taskScopeActive, areaOfSector, type TaskScopeFilter, type TaskScopeCtx } from './TaskScope';
import { BrandMark, BrandLogo, PA_LOGO_ROUND } from './brand';
import { readSsoFromUrl } from './lib/ssoUrl';
import { showLocalNotification } from './lib/pwa';
import { subscribeToPush, unsubscribeFromPush } from './lib/push';
import { computeDueToday, sendDueReminders } from './lib/dueReminders';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';

// import { api } from './services/api';

const getGoogleData = (u: any) => {
  const gid = u?.identities?.find((i: any) => i.provider === 'google');
  const meta = u?.user_metadata || {};
  const idData = gid?.identity_data || {};
  return {
    hasGoogle: !!gid || u?.app_metadata?.provider === 'google',
    name: String(meta.full_name || meta.name || idData.full_name || idData.name || '').trim(),
    photo: String(meta.avatar_url || meta.picture || idData.avatar_url || idData.picture || '').trim(),
  };
};
const isPlaceholderName = (name?: string | null, email?: string | null): boolean => {
  const n = String(name || '').trim().toLowerCase();
  return !n || n === 'nome' || n === 'usuário' || n === 'usuario' || n === 'novo usuário' || n === String(email || '').split('@')[0].toLowerCase();
};

// Types
interface User { 
  id: string; 
  name: string; 
  email: string; 
  phone: string;
  role: 'admin' | 'regional_coordinator' | 'mission_coordinator' | 'sector_coordinator' | 'user'; 
  avatar_url?: string; 
  avatar?: string | null;
  mission_id?: string; 
  regional_id?: string;
  sector_id?: string;
  sector_limits?: Record<string, number>;
  is_mission_responsible?: boolean; 
  created_at?: string;
}

interface Goal { 
  id: string; 
  mission_id: string; 
  year_id: string; 
  title: string; 
  description: string; 
  base_value: string; 
  target_value: string; 
  current_value?: string;
  responsible_id: string; 
  responsible_name?: string;
  created_at?: string;
}
interface Mission { id: string; name: string; location?: string; lat?: number; lng?: number; regional_id?: string; }
interface Regional { id: string; name: string; }
interface Sector { id: string; name: string; wop_no_nome?: string | null; wop_superior_nome?: string | null; }
interface Year { id: string; year: number; }
interface TaskTemplate { id: string; title: string; description: string; }
interface ChecklistItem {
  id: string;
  task_id?: string;
  title: string;
  date: string;
  completed: boolean;
}

interface Task { 
  id: string; 
  action_id: string; 
  title: string; 
  description: string; 
  start_date: string;
  end_date: string;
  due_date: string; 
  responsible_id: string; 
  responsible_name?: string;
  status: 'realizado' | 'fazendo' | 'a realizar' | 'cancelado' | 'impedido'; 
  cost: number;
  checklist?: ChecklistItem[];
  created_at?: string;
  created_by?: string | null;
  completion_note?: string | null;
  completed_at?: string | null;
  mission_id?: string | null;
}
type TimelineStatusFilter = 'all' | 'atrasado' | 'hoje' | 'proximos' | 'impedido' | 'concluido';

interface Notification {
  id: string;
  user_id?: string;
  title?: string;
  message: string;
  read: boolean;
  created_at: string;
  type?: 'success' | 'error' | 'info' | 'warning';
  related_task_id?: string | null;
  related_action_id?: string | null;
  dedupe_key?: string | null;
}
interface Action { 
  id: string; 
  sector_id: string; 
  year_id: string; 
  goal_id: string; 
  goal_title?: string; 
  title: string; 
  description: string; 
  due_date: string; 
  responsible_id: string; 
  responsible_name?: string; 
  status: 'realizado' | 'fazendo' | 'a realizar' | 'cancelado' | 'impedido'; 
  tasks: Task[]; 
  cost: number;
  mission_id?: string;
}

interface AccessCode {
  id: string;
  code: string;
  role: 'admin' | 'regional_coordinator' | 'mission_coordinator' | 'sector_coordinator' | 'user';
  regional_id?: string;
  mission_id?: string;
  sector_id?: string;
  max_uses: number;
  current_uses: number;
  created_at: string;
  wop_funcao_slug?: string | null;
  wop_no_id?: string | null;
  wop_status?: 'nao_enviado' | 'pendente' | 'autorizado' | 'rejeitado' | 'falhou' | null;
  wop_msg?: string | null;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function SearchableSelect({ 
  options, 
  value, 
  onChange, 
  placeholder, 
  className 
}: { 
  options: { id: string, name: string }[], 
  value: string | null, 
  onChange: (id: string | null) => void, 
  placeholder: string,
  className?: string
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const filteredOptions = useMemo(() => {
    if (!options) return [];
    return options.filter(o => 
      o.name.toLowerCase().includes(search.toLowerCase())
    );
  }, [options, search]);

  const selectedOption = useMemo(() => {
    if (!options) return null;
    return options.find(o => o.id === value);
  }, [options, value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-white px-3 py-2 rounded-xl border border-blue-200 text-xs md:text-sm font-medium shadow-sm cursor-pointer flex justify-between items-center text-blue-900 h-full min-h-[38px]"
      >
        <span className={!selectedOption ? 'text-blue-400' : ''}>
          {selectedOption ? selectedOption.name : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 transition-transform flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-[110] mt-1 w-full bg-white rounded-xl shadow-xl border border-blue-100 overflow-hidden"
          >
            <div className="p-2 border-b border-blue-50">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-blue-400" />
                <input 
                  autoFocus
                  type="text"
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-blue-50 rounded-lg focus:outline-none focus:border-blue-200"
                  placeholder="Pesquisar..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto">
              <div 
                className="px-3 py-2 text-xs hover:bg-blue-50 cursor-pointer text-blue-600 font-bold"
                onClick={() => { onChange(null); setIsOpen(false); setSearch(''); }}
              >
                {placeholder}
              </div>
              {filteredOptions.map(o => (
                <div 
                  key={o.id}
                  className={`px-3 py-2 text-xs hover:bg-blue-50 cursor-pointer ${value === o.id ? 'bg-blue-50 text-blue-700 font-bold' : 'text-blue-900'}`}
                  onClick={() => { onChange(o.id); setIsOpen(false); setSearch(''); }}
                >
                  {o.name}
                </div>
              ))}
              {filteredOptions.length === 0 && (
                <div className="px-3 py-4 text-center text-xs text-blue-400">Nenhum resultado</div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const safeISODate = (dateStr: string | undefined | null) => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().replace(/-|:|\.\d\d\d/g, '');
  } catch (e) {
    return '';
  }
};

const formatDateForInput = (dateStr: string | undefined | null) => {
  if (!dateStr) return '';
  try {
    // Treat the date string as local by splitting it
    if (dateStr.includes('T')) {
      dateStr = dateStr.split('T')[0];
    }
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      // YYYY-MM-DD
      return dateStr;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    // Use toLocaleDateString with a specific locale to get YYYY-MM-DD reliably in local time
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch (e) {
    return '';
  }
};

const formatDateForDisplay = (dateStr: string | undefined | null) => {
  if (!dateStr) return 'N/A';
  try {
    // If it's just YYYY-MM-DD or contains T (ISO)
    const pureDate = dateStr.split('T')[0];
    const parts = pureDate.split('-');
    if (parts.length === 3) {
      // YYYY-MM-DD to DD/MM/YYYY
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return new Date(dateStr).toLocaleDateString('pt-BR');
  } catch (e) {
    return dateStr;
  }
};

export default function App() {
  const [selectedMissionIds, setSelectedMissionIds] = useState<string[]>([]);
  const [isMultiMission, setIsMultiMission] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [years, setYears] = useState<Year[]>([]);
  const [yearsLoaded, setYearsLoaded] = useState(false);
  const isGeneratingYearsRef = useRef(false);
  const [users, setUsers] = useState<User[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [regionals, setRegionals] = useState<Regional[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [actionsRaw, setActionsRaw] = useState<Action[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [newChecklistItemTitle, setNewChecklistItemTitle] = useState('');
  const [selectedSector, setSelectedSector] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [selectedMission, setSelectedMission] = useState<string | null>(null);
  const [globalRegionalId, setGlobalRegionalId] = useState<string | null>(null);
  const [globalMissionId, setGlobalMissionId] = useState<string | null>(null);
  const [timelineStatusFilter, setTimelineStatusFilter] = useState<TimelineStatusFilter>('all');
  const [timelineMemberId, setTimelineMemberId] = useState<string | null>(null);
  const [flowFilter, setFlowFilter] = useState<FlowFilter>(EMPTY_FLOW_FILTER);
  const [focusActionTaskId, setFocusActionTaskId] = useState<string | null>(null);
  const [globalSectorId, setGlobalSectorId] = useState<string | null>(null);
  const [actionSearch, setActionSearch] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [currentView, setCurrentView] = useState<'planning' | 'admin' | 'missions' | 'kanban' | 'timeline' | 'action-details' | 'new-goal' | 'edit-goal' | 'profile' | 'dashboard' | 'daily' | 'new-action' | 'edit-action' | 'new-mission' | 'edit-mission' | 'new-regional' | 'edit-regional'>('dashboard');
  const [lastView, setLastView] = useState<'planning' | 'kanban' | 'timeline'>('kanban');
  const [focusDailyTaskId, setFocusDailyTaskId] = useState<string | null>(null);
  const [missionsActiveTab, setMissionsActiveTab] = useState<'missions' | 'regionals'>('missions');
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [isAddingAction, setIsAddingAction] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [expandedAction, setExpandedAction] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loginPassword, setLoginPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [selectedTemplates, setSelectedTemplates] = useState<string[]>([]);
  const [isAddingTask, setIsAddingTask] = useState<string | null>(null);
  const [editingAction, setEditingAction] = useState<Action | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [modalChecklist, setModalChecklist] = useState<ChecklistItem[]>([]);
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null);
  const [modalSectorId, setModalSectorId] = useState<string | null>(null);
  const [modalResponsibleId, setModalResponsibleId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [wopPrefill, setWopPrefill] = useState<{ name: string; email: string; mission_id: string | null } | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordModalTargetUser, setPasswordModalTargetUser] = useState<User | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isAddingSector, setIsAddingSector] = useState(false);
  const [editingSector, setEditingSector] = useState<Sector | null>(null);
  const [isAddingYear, setIsAddingYear] = useState(false);
  const [isAddingRegional, setIsAddingRegional] = useState(false);
  const [isAddingMission, setIsAddingMission] = useState(false);
  const [editingYear, setEditingYear] = useState<Year | null>(null);
  const [userAvatarPreview, setUserAvatarPreview] = useState<string | null>(null);
  const [modalUserRole, setModalUserRole] = useState<User['role']>('user');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [modalMissionId, setModalMissionId] = useState<string | null>(null);
  const [modalGoalId, setModalGoalId] = useState<string | null>(null);
  const [editingMission, setEditingMission] = useState<Mission | null>(null);
  const [editingRegional, setEditingRegional] = useState<Regional | null>(null);
  const [kanbanViewType, setKanbanViewType] = useState<'actions' | 'tasks'>('actions');
  const [dashboardViewType, setDashboardViewType] = useState<'actions' | 'tasks'>('actions');
  const [accessCodes, setAccessCodes] = useState<AccessCode[]>([]);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [bootLog, setBootLog] = useState<string[]>([]);
  const addToLog = (msg: string) => {
    console.log(`[BOOT] ${msg}`);
    setBootLog(prev => [...prev.slice(-10), `${new Date().toLocaleTimeString()}: ${msg}`]);
  };
  const [timelineViewType, setTimelineViewType] = useState<'actions' | 'tasks'>('actions');
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showSqlHelp, setShowSqlHelp] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  // Resultado da inscrição deste aparelho no push (null = ainda não tentou).
  const [pushStatus, setPushStatus] = useState<{ ok: boolean; reason?: string } | null>(null);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  // O pedido de permissão só funciona a partir de um toque (o Chrome bloqueia pedidos automáticos).
  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'denied') {
      setAlertModal({
        title: 'Notificações bloqueadas',
        message: 'O navegador bloqueou as notificações deste app. No Android: Chrome > Configurações do site > Notificações > PA Shalom > Permitir. Depois volte aqui.'
      });
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === 'granted') {
      await showLocalNotification('PA Shalom', { body: 'Notificações ativadas com sucesso!', tag: 'pa-push-ativado' });
    }
  };

  const resetDatabase = async () => {
    if (!isAdmin) return;
    // Confirmação forte: apagar tudo exige digitar a frase exata.
    const typed = window.prompt('Para apagar TODOS os dados do PA, digite exatamente: APAGAR TUDO');
    if (typed !== 'APAGAR TUDO') {
      setAlertModal({ title: 'Cancelado', message: 'Frase de confirmação incorreta. Nada foi apagado.' });
      return;
    }
    
    const collectionsToClear = ['tasks', 'actions', 'goals', 'notifications', 'access_codes', 'missions', 'regionals', 'sectors'];
    
    setLoading(true);
    try {
      for (const collName of collectionsToClear) {
        const { error } = await supabase.from(collName).delete().not('id', 'is', null);
        if (error) throw error;
      }
      
      // Also clear users except the current admin
      const { error: userError } = await supabase.from('users').delete()
        .neq('email', 'barbosma1@gmail.com')
        .neq('email', userEmail || '');
      if (userError) throw userError;
      
      setAlertModal({ title: 'Sucesso', message: 'Banco de dados resetado com sucesso!' });
    } catch (error) {
      console.error("Error resetting database:", error);
      setAlertModal({ title: 'Erro', message: 'Falha ao resetar banco de dados.' });
    } finally {
      setLoading(false);
    }
  };

  const handleRegionalToMissionSync = async () => {
    if (!isAdmin) return;
    addToLog('Iniciando sincronização de regionais -> missões...');
    let updated = 0;
    try {
      for (const mission of missions) {
        if (!mission.regional_id) continue;
        const { error } = await supabase.from('users').update({ regional_id: mission.regional_id }).eq('mission_id', mission.id);
        if (!error) updated++;
      }
      setAlertModal({ title: 'Sincronização', message: `Regional vinculada aos usuários de ${updated} missões.` });
    } catch (e) {
      console.error(e);
    }
  };

  const exportToExcel = () => {
    const wb = XLSX.utils.book_new();

    // Missions
    const missionsSheet = XLSX.utils.json_to_sheet(missions.map(m => ({
      ID: m.id,
      Nome: m.name,
      Localização: m.location || '',
      Latitude: m.lat || '',
      Longitude: m.lng || ''
    })));
    XLSX.utils.book_append_sheet(wb, missionsSheet, "Missões");

    // Goals
    const goalsSheet = XLSX.utils.json_to_sheet(goals.map(g => ({
      ID: g.id,
      Título: g.title,
      Descrição: g.description,
      'Valor Base': g.base_value,
      'Valor Meta': g.target_value,
      Responsável: g.responsible_name || g.responsible_id,
      Missão: missions.find(m => m.id === g.mission_id)?.name || g.mission_id,
      Ano: years.find(y => y.id === g.year_id)?.year || g.year_id
    })));
    XLSX.utils.book_append_sheet(wb, goalsSheet, "Metas");

    // Actions
    const actionsSheet = XLSX.utils.json_to_sheet(actionsRaw.map(a => ({
      ID: a.id,
      Título: a.title,
      Descrição: a.description,
      Setor: sectors.find(s => s.id === a.sector_id)?.name || a.sector_id,
      Ano: years.find(y => y.id === a.year_id)?.year || a.year_id,
      Meta: goals.find(g => g.id === a.goal_id)?.title || a.goal_id,
      'Data Limite': a.due_date,
      Responsável: users.find(u => u.id === a.responsible_id)?.name || a.responsible_id,
      Status: a.status,
      Custo: a.cost,
      Missão: missions.find(m => m.id === a.mission_id)?.name || a.mission_id
    })));
    XLSX.utils.book_append_sheet(wb, actionsSheet, "Ações");

    // Tasks
    const tasksSheet = XLSX.utils.json_to_sheet(tasks.map(t => ({
      ID: t.id,
      Ação: actionsRaw.find(a => a.id === t.action_id)?.title || t.action_id,
      Título: t.title,
      Descrição: t.description,
      'Data Início': t.start_date,
      'Data Fim': t.end_date,
      'Data Limite': t.due_date,
      Responsável: users.find(u => u.id === t.responsible_id)?.name || t.responsible_id,
      Status: t.status,
      Custo: t.cost
    })));
    XLSX.utils.book_append_sheet(wb, tasksSheet, "Tarefas");

    // Users
    const usersSheet = XLSX.utils.json_to_sheet(users.map(u => ({
      ID: u.id,
      Nome: u.name,
      Email: u.email,
      Telefone: u.phone,
      Papel: u.role,
      Missão: missions.find(m => m.id === u.mission_id)?.name || u.mission_id,
      'Responsável Missão': u.is_mission_responsible ? 'Sim' : 'Não'
    })));
    XLSX.utils.book_append_sheet(wb, usersSheet, "Usuários");

    // Sectors
    const sectorsSheet = XLSX.utils.json_to_sheet(sectors.map(s => ({
      ID: s.id,
      Nome: s.name
    })));
    XLSX.utils.book_append_sheet(wb, sectorsSheet, "Setores");

    // Years
    const yearsSheet = XLSX.utils.json_to_sheet(years.map(y => ({
      ID: y.id,
      Ano: y.year
    })));
    XLSX.utils.book_append_sheet(wb, yearsSheet, "Anos");

    XLSX.writeFile(wb, "Plano_de_Acao_Completo.xlsx");
  };

  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      addToLog('Iniciando Boot do Sistema...');
      
      // Verificação de Chaves Placeholder
      const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder-project');
      if (isPlaceholder) {
        addToLog('⚠️ ATENÇÃO: Chaves do Supabase não configuradas ou são placeholders.');
        addToLog('Acesse Settings -> Secrets para configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.');
        setAlertModal({
          title: 'Configuração Pendente',
          message: 'As chaves do Supabase não foram encontradas. Por favor, configure as variáveis de ambiente VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no menu de segredos.'
        });
      }

      // Tokens do Redirect do Google ou do SSO do Portal Shalom: lidos SÓ do fragmento (#).
      // Token na query string (?) é ignorado e removido da URL (Tarefa 11).
      let access_token: string | null = null;
      let refresh_token: string | null = null;

      try {
        const sso = readSsoFromUrl(window.location.href);
        access_token = sso.access_token;
        refresh_token = sso.refresh_token;
        if (sso.cleanHref) {
          // Limpa a URL antes de qualquer chamada de rede, mesmo que o login falhe.
          window.history.replaceState(window.history.state, '', sso.cleanHref);
          addToLog(sso.ignoredQueryTokens
            ? '⚠️ Token na query string ignorado e removido da URL (o SSO deve enviar no fragmento #).'
            : '🧹 Parâmetros de token removidos da URL.');
        }
      } catch (e) {
        addToLog('Erro ao analisar URL de SSO.');
      }

      if (access_token && refresh_token) {
        addToLog('🔑 Token de SSO/Acesso detectado na URL. Sincronizando sessão...');
        try {
          const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
          if (!error && data.session) {
            const email = data.session.user.email?.toLowerCase().trim();
            addToLog(`✅ Sessão SSO ativa via URL: ${email}`);
            setUserEmail(email || null);
          } else {
            addToLog(`❌ Falha ao autenticar sessão SSO: ${error?.message || 'Erro desconhecido'}`);
          }
        } catch (e) {
          addToLog(`Erro de exceção na autenticação do token: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      let cached = null;
      try {
        cached = localStorage.getItem('supabase_last_email');
      } catch (e) {
        addToLog('Acesso ao localStorage bloqueado.');
      }
      
      if (cached) {
        const email = cached.toLowerCase().trim();
        addToLog(`E-mail em cache detectado: ${email}`);
        setUserEmail(email);
        setIsAuthReady(true);
        fetchAllData(); 
      }

      // Brute force primário: Em 100ms já libera a UI para evitar hangs
      setTimeout(() => {
        addToLog('Triggering primary auth ready...');
        setIsAuthReady(true);
      }, 100);

      try {
        addToLog('Consultando Supabase Session...');
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          addToLog(`Erro na sessão: ${sessionError.message}`);
          // Trata o erro de Refresh Token Not Found limpando a sessão local
          if (sessionError.message.includes('refresh_token') || sessionError.message.includes('Refresh Token')) {
            addToLog('Token de atualização inválido. Reiniciando sessão...');
            await supabase.auth.signOut();
            localStorage.removeItem('supabase_last_email');
            setUserEmail(null);
          }
        }

        if (session) {
          const email = session.user.email?.toLowerCase().trim() || null;
          addToLog(`Sessão ativa encontrada: ${email}`);
          setUserEmail(email);
          try {
            localStorage.setItem('supabase_last_email', email || '');
          } catch (e) {}
          checkUserRole(email || '', session.user.id);
          fetchAllData();
        } else {
          addToLog('Nenhuma sessão Supabase ativa.');
        }
      } catch (err) {
        addToLog(`Exceção no boot: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        addToLog('Boot finalizado.');
        setIsAuthReady(true);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('Auth State Change Event:', event);
      if (session) {
        const email = session.user.email?.toLowerCase().trim() || null;
        setUserEmail(email);
        try {
          localStorage.setItem('supabase_last_email', email || '');
        } catch (e) {}
        checkUserRole(email || '', session.user.id);
        fetchAllData();

        // SYNC PARA O OPENER SE FOR POPUP - CRITICAL FIX
        if (window.name === 'google-login' && window.opener && window.opener !== window) {
           console.log('Popup detectado: Enviando sessão para a janela principal...');
           try {
             window.opener.postMessage({ 
               type: 'SUPABASE_SESSION_SYNC', 
               session: {
                 access_token: session.access_token,
                 refresh_token: session.refresh_token
               }
             }, window.location.origin); // Só a própria origem do PA recebe a sessão
             
             // Enviar também um sinal de sucesso simples
             window.opener.postMessage({ type: 'SUPABASE_AUTH_SUCCESS' }, window.location.origin);
             
             console.log('Mensagens enviadas. Sincronização concluída.');
             // Removido o window.close() automático para permitir que o app inicie nesta aba se desejado
           } catch (err) {
             console.error('Erro ao enviar postMessage:', err);
           }
        }
      } else if (event === 'SIGNED_OUT') {
        setUserEmail(null);
        try {
          localStorage.removeItem('supabase_last_email');
        } catch (e) {}
      }
      
      // Só marca como pronto se tivermos processado o evento inicial ou tivermos dados
      setIsAuthReady(true);
    });

    boot();

    const bruteForceTimer = setTimeout(() => {
      console.log('Brute force wakeup triggered');
      if (mounted) {
        setIsAuthReady(true);
        if (userEmail) fetchAllData();
      }
    }, 4000);

    const hashHandler = () => { if (window.location.hash.includes('access_token')) boot(); };
    window.addEventListener('hashchange', hashHandler);

    const msgHandler = async (e: MessageEvent) => {
      // Sessão só é aceita da própria origem do PA (popup de login); outras origens são ignoradas
      if (e.origin !== window.location.origin) return;
      // Log para debug de comunicação entre janelas
      if (e.data?.type === 'SUPABASE_SESSION_SYNC' || e.data?.type === 'SUPABASE_AUTH_SUCCESS') {
        console.log('Mensagem recebida do popup:', e.data.type, 'Origin:', e.origin);
      }
      
      if (e.data?.type === 'SUPABASE_SESSION_SYNC' && e.data.session) {
        try {
          console.log('Configurando sessão recebida via PostMessage...');
          const { error } = await supabase.auth.setSession({
            access_token: e.data.session.access_token,
            refresh_token: e.data.session.refresh_token
          });
          if (!error) {
             console.log('Sessão configurada com sucesso!');
             boot();
          }
        } catch (err) { 
          console.error('Erro ao processar sessão do popup:', err);
          boot(); 
        }
      } else if (e.data?.type === 'SUPABASE_AUTH_SUCCESS') {
        boot();
      }
    };
    window.addEventListener('message', msgHandler);

    const onlineHandler = () => {
      setConnectionError(null);
      fetchAllData();
    };
    const offlineHandler = () => setConnectionError('Você está offline. Verifique sua conexão.');
    
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);

    const poller = setInterval(() => {
      if (!userEmail) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session) {
            const email = session.user.email?.toLowerCase().trim() || null;
            setUserEmail(email);
            setIsAuthReady(true);
            fetchAllData();
          }
        });
      }
    }, 4000);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      window.removeEventListener('hashchange', hashHandler);
      window.removeEventListener('message', msgHandler);
      window.removeEventListener('online', onlineHandler);
      window.removeEventListener('offline', offlineHandler);
      clearInterval(poller);
      clearTimeout(bruteForceTimer);
    };
  }, []);

  const checkUserRole = async (email: string, authId: string) => {
    if (!email) return;
    const normalizedEmail = email.toLowerCase().trim();
    try {
      let googleInfo = { hasGoogle: false, name: '', photo: '' };
      try {
        const { data: gu } = await supabase.auth.getUser();
        googleInfo = getGoogleData(gu?.user);
      } catch { /* sem dados do Google */ }
      const { data: userRecord, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', normalizedEmail)
        .maybeSingle();

      if (error) {
        handleDatabaseError(error, OperationType.LIST, 'users');
        return;
      }

      if (!userRecord) {
        // Perfil novo é sempre 'user' (o banco força); papéis só via código (RPC) ou admin
        {
          // New user sign up - check if already in table from handleSignUp
          // If not in table, they might have signed up via open registration
          // Let's ensure they have a profile
          const { error: insertError } = await supabase.from('users').insert({
            id: authId,
            auth_id: authId,
            name: googleInfo.name || normalizedEmail.split('@')[0],
            email: normalizedEmail,
            role: 'user',
            ...(googleInfo.photo ? { avatar: googleInfo.photo } : {}),
            created_at: new Date().toISOString()
          });
          // Not throwing error here as user might already be created by handleSignUp
        }
      } else {
        if (!userRecord.auth_id) {
          const { error: updateError } = await supabase.from('users').update({ auth_id: authId }).eq('id', userRecord.id);
          if (updateError) handleDatabaseError(updateError, OperationType.UPDATE, `users/${userRecord.id}`);
        }
        // Login Google: preenche SOMENTE o que estiver vazio (nunca sobrescreve nome/foto já definidos)
        if (googleInfo.hasGoogle) {
          const patch: Record<string, string> = {};
          if (googleInfo.photo && !String(userRecord.avatar || '').trim() && !String(userRecord.avatar_url || '').trim()) patch.avatar = googleInfo.photo;
          if (googleInfo.name && isPlaceholderName(userRecord.name, userRecord.email)) patch.name = googleInfo.name;
          if (Object.keys(patch).length) {
            const { error: gErr } = await supabase.from('users').update(patch).eq('id', userRecord.id);
            if (gErr) console.error('Não foi possível preencher perfil com dados do Google:', gErr);
          }
        }
      }

      // Código de acesso informado no cadastro sem sessão (confirmação de e-mail)
      try {
        const pendingCode = localStorage.getItem('pa_pending_access_code');
        if (pendingCode) {
          localStorage.removeItem('pa_pending_access_code');
          const { data: pendingRes } = await supabase.rpc('pa_redeem_access_code', { p_code: pendingCode });
          if (pendingRes?.success) window.location.reload();
        }
      } catch (e) {
        console.error('Erro ao aplicar código pendente:', e);
      }
    } catch (error) {
      console.error("Error checking authorization:", error);
      handleDatabaseError(error, OperationType.WRITE, 'users/check_role');
    }
  };

  useEffect(() => {
    if (editingAction) {
      setModalSectorId(editingAction.sector_id);
      setModalResponsibleId(editingAction.responsible_id);
      setModalMissionId(editingAction.mission_id || null);
      setModalGoalId(editingAction.goal_id || null);
    } else {
      setModalSectorId(null);
      setModalResponsibleId(null);
      setModalMissionId(null);
      setModalGoalId(null);
    }
  }, [editingAction]);

  useEffect(() => {
    if (editingTask) {
      setModalChecklist(editingTask.checklist || []);
    } else {
      setModalChecklist([]);
    }
  }, [editingTask]);

  useEffect(() => {
    if (!isEditingProfile) {
      setProfilePreview(null);
    }
  }, [isEditingProfile]);

  useEffect(() => {
    if (!isAddingUser && !editingUser) {
      setUserAvatarPreview(null);
    } else if (editingUser) {
      setUserAvatarPreview(editingUser.avatar || null);
    }
  }, [isAddingUser, editingUser]);

  useEffect(() => {
    if (!isAddingUser) setWopPrefill(null);
  }, [isAddingUser]);

  useEffect(() => {
    // Lógica refinada para o POPUP: Enviar a sessão completa para o pai
    const syncWithParent = async () => {
      if (window.name === 'google-login') {
        const { data: { session } } = await supabase.auth.getSession();
        if (session && window.opener) {
          console.log('Enviando sessão para janela pai...');
          window.opener.postMessage({ 
            type: 'SUPABASE_SESSION_SYNC', 
            session: {
              access_token: session.access_token,
              refresh_token: session.refresh_token
            }
          }, window.location.origin);
          
          // Fechar após um curto delay para garantir envio
          setTimeout(() => window.close(), 500);
        }
      }
    };

    if (window.name === 'google-login') {
      syncWithParent();
    }
  }, [userEmail]);
  const currentUser = useMemo(() => {
    if (!userEmail || users.length === 0) return null;
    return users.find(u => u.email?.toLowerCase().trim() === userEmail.toLowerCase().trim());
  }, [users, userEmail]);
  const wopArvore = useWopEstrutura(currentUser?.role === 'sector_coordinator' || currentView === 'new-action' || currentView === 'edit-action' || currentView === 'kanban' || currentView === 'timeline' || currentView === 'dashboard' || currentView === 'daily');
  // Setores que o Coordenador enxerga e gerencia: o dele e os subordinados na árvore do Wop (na missão dele).
  // Sem espelho sincronizado, vale só o próprio setor. O banco aplica a mesma regra (pa_sector_in_scope).
  const mySubSectorIds = useMemo(
    () => currentUser?.role === 'sector_coordinator'
      ? subordinateSectorIds(currentUser as any, sectors as any, wopArvore.nos, wopArvore.pais)
      : new Set<string>(),
    [currentUser, sectors, wopArvore.nos, wopArvore.pais]
  );
  // Filtro por setor do Kanban e do Acompanhamento: Coordenador escolhe entre o próprio setor e os subordinados (árvore do Wop);
  // Administrador, Responsável Regional e Responsável Local escolhem entre todos. Escolher um setor inclui os que estão abaixo dele.
  const flowSectorOptions = useMemo(() => {
    if (currentUser?.role === 'sector_coordinator') {
      return sectors.filter(x => mySubSectorIds.has(String(x.id)));
    }
    return sectors;
  }, [currentUser, sectors, mySubSectorIds]);
  const flowSectorIds = useMemo(() => {
    if (!flowFilter.sectorId) return null;
    const chosen = String(flowFilter.sectorId);
    const below = subordinateSectorIds({ sector_id: chosen, mission_id: currentUser?.role === 'admin' ? null : (currentUser as any)?.mission_id ?? null }, sectors as any, wopArvore.nos, wopArvore.pais);
    below.add(chosen);
    return below;
  }, [flowFilter.sectorId, currentUser, sectors, wopArvore.nos, wopArvore.pais]);

  const [confirmModal, setConfirmModal] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [alertModal, setAlertModal] = useState<{ title: string; message: string } | null>(null);
  const [googleProfile, setGoogleProfile] = useState({ hasGoogle: false, name: '', photo: '' });
  useEffect(() => {
    if (!userEmail) { setGoogleProfile({ hasGoogle: false, name: '', photo: '' }); return; }
    supabase.auth.getUser().then(({ data }) => setGoogleProfile(getGoogleData(data?.user))).catch(() => {});
  }, [userEmail]);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const lastAlertRef = useRef<{ message: string, time: number } | null>(null);

  const handleDatabaseError = useCallback((error: unknown, operationType: OperationType, path: string | null) => {
    let errorMsg = 'Erro desconhecido';
    
    if (error && typeof error === 'object') {
      if ('message' in error) errorMsg = String((error as any).message);
      else if ('error_description' in error) errorMsg = String((error as any).error_description);
      else errorMsg = JSON.stringify(error);
    } else {
      errorMsg = String(error);
    }

    // Evitar spam de alertas idênticos (especialmente Failed to fetch em paralelo)
    const now = Date.now();
    if (lastAlertRef.current && lastAlertRef.current.message === errorMsg && now - lastAlertRef.current.time < 3000) {
      console.log('Suprimindo alerta duplicado:', errorMsg);
      return;
    }
    lastAlertRef.current = { message: errorMsg, time: now };

    const isForbidden = errorMsg.includes('403') || errorMsg.toLowerCase().includes('forbidden') || errorMsg.toLowerCase().includes('insufficient permissions');
    const isFetchError = errorMsg.toLowerCase().includes('fetch') || errorMsg.toLowerCase().includes('network error') || errorMsg.toLowerCase().includes('failed to fetch');
    
    if (isForbidden && !showSqlHelp) {
      setShowSqlHelp(true);
    }

    if (isFetchError) {
      setConnectionError('Não foi possível conectar ao banco de dados. Verifique sua internet ou as chaves do Supabase.');
      // Não mostra AlertModal para erros de fetch automáticos para não travar a UI
      if (operationType === OperationType.UPDATE || operationType === OperationType.CREATE || operationType === OperationType.DELETE) {
        setAlertModal({ 
          title: 'Erro de Conexão', 
          message: `Sua alteração em "${path}" não pôde ser salva. Verifique sua conexão com a internet.` 
        });
      }
      return;
    }

    const errInfo: any = {
      error: errorMsg,
      operationType,
      path,
      hint: isForbidden ? 'Verifique as políticas de RLS e se as chaves do Supabase estão corretas.' : undefined
    }
    
    console.error('Database Error: ', JSON.stringify(errInfo));
    
    if (isForbidden) {
      setAlertModal({ 
        title: 'Acesso Negado (403)', 
        message: `O servidor recusou o acesso a ${path}. Isto geralmente significa que as Políticas de Segurança (RLS) do Supabase estão bloqueando sua conta ou as chaves da API estão incorretas.` 
      });
    } else {
      setAlertModal({ 
        title: 'Erro no Banco de Dados', 
        message: `Não foi possível realizar a operação (${operationType}) em ${path}. Erro: ${errorMsg}` 
      });
    }
  }, [showSqlHelp]);

  const isAdmin = useMemo(() => {
    if (!userEmail) return false;
    // Fonte de verdade: role no banco (RLS/triggers garantem que não é forjável)
    return currentUser?.role === 'admin';
  }, [currentUser, userEmail]);

  const isPrimaryAdmin = useMemo(() => {
    const emailLower = userEmail?.toLowerCase().trim();
    // Apenas cosmético: exige admin no banco; o e-mail sozinho não concede nada
    return isAdmin && emailLower === 'barbosma1@gmail.com';
  }, [isAdmin, userEmail]);
  
  const isCoordinator = useMemo(() => {
    return isAdmin || isPrimaryAdmin || 
      ['regional_coordinator', 'mission_coordinator', 'sector_coordinator'].includes(currentUser?.role || '');
  }, [isAdmin, isPrimaryAdmin, currentUser?.role]);

  const isRegionalCoordinator = currentUser?.role === 'regional_coordinator';
  const isMissionCoordinator = currentUser?.role === 'mission_coordinator';
  const isSectorCoordinator = currentUser?.role === 'sector_coordinator';

  const canManageRegional = (regionalId: string) => {
    if (isAdmin) return true;
    if (isRegionalCoordinator && currentUser?.regional_id === regionalId) return true;
    return false;
  };

  const canManageMission = (missionId: string) => {
    if (isAdmin) return true;
    if (isMissionCoordinator && currentUser?.mission_id === missionId) return true;
    if (isRegionalCoordinator) {
      const mission = missions.find(m => m.id === missionId);
      return mission?.regional_id === currentUser?.regional_id;
    }
    return false;
  };

  const canManageSector = (sectorId: string, missionId?: string) => {
    if (isAdmin || isPrimaryAdmin) return true;
    if (isRegionalCoordinator) {
      const mission = missions.find(m => m.id === missionId);
      if (mission?.regional_id === currentUser?.regional_id) return true;
    }
    // Sector Coordinator can manage their own sector
    const targetMissionId = missionId || currentUser?.mission_id;
    return isSectorCoordinator && mySubSectorIds.has(String(sectorId)) && currentUser?.mission_id === targetMissionId;
  };

  const canManageGoal = (goal: Goal) => {
    if (isAdmin) return true;
    if (goal.mission_id) return canManageMission(goal.mission_id);
    return false;
  };

  const canManageAction = (action: Action) => {
    if (isAdmin || isPrimaryAdmin) return true;
    
    // Setor Coordinators can manage actions in their own sector and mission
    if (isSectorCoordinator && 
        mySubSectorIds.has(String(action.sector_id)) && 
        currentUser?.mission_id === action.mission_id) {
      return true;
    }

    if (action.mission_id && canManageMission(action.mission_id)) {
      return true;
    }

    if (action.responsible_id === currentUser?.id) return true;
    return false;
  };

  const canManageTask = (task: Task, action?: Action) => {
    if (isAdmin || isPrimaryAdmin) return true;
    
    // Priority 1: User is specifically allowed via action management
    if (action) return canManageAction(action);
    
    // Priority 2: Try to find parent action if not provided to check sector authority
    const parentAction = actionsRaw.find(a => a.id === task.action_id);
    if (parentAction && canManageAction(parentAction)) return true;

    // Priority 3: User is directly responsible for the task
    if (task.responsible_id === currentUser?.id) return true;
    
    return false;
  };

  const canManageUser = (user: User) => {
    if (isAdmin || isPrimaryAdmin) return true;
    
    const currentUserRole = currentUser?.role;
    const targetUserRole = user.role;

    // Hierarchy: admin > regional_coordinator > mission_coordinator > sector_coordinator > user
    const roleOrder = {
      'admin': 4,
      'regional_coordinator': 3,
      'mission_coordinator': 2,
      'sector_coordinator': 1,
      'user': 0
    };

    const currentRoleLevel = currentUserRole ? roleOrder[currentUserRole] : -1;
    const targetRoleLevel = targetUserRole ? roleOrder[targetUserRole] : -1;

    // Can only manage users with lower role level
    if (currentRoleLevel <= targetRoleLevel) return false;

    // Mission Coordinator has "Admin-like" power over those below in their mission
    if (isRegionalCoordinator && user.regional_id === currentUser?.regional_id) return true;
    if (isMissionCoordinator && user.mission_id === currentUser?.mission_id) return true;
    if (isSectorCoordinator && user.sector_id === currentUser?.sector_id) return true;
    
    return false;
  };

  // Escopo das Tarefas (Dashboard e aba Minhas Tarefas): eu + membros submissos a mim, com níveis, áreas e ministérios deles.
  // Fica depois de canManageUser e de currentUser (regra do currentUser declarado na linha ~980).
  const taskScope = useMemo<TaskScopeCtx>(() => {
    const me = currentUser;
    const order: Record<string, number> = { admin: 4, regional_coordinator: 3, mission_coordinator: 2, sector_coordinator: 1, user: 0 };
    const myLevel = order[me?.role || ''] ?? -1;
    const inScope = (u: User) => {
      if (me && u.id === me.id) return true;
      if (canManageUser(u)) return true;
      if (me?.role === 'sector_coordinator') {
        return (order[u.role] ?? 0) < myLevel && String(u.mission_id) === String(me.mission_id) && !!u.sector_id && mySubSectorIds.has(String(u.sector_id));
      }
      return false;
    };
    const people = users.filter(inScope).map(u => ({ id: u.id, name: u.name, role: u.role, sector_id: u.sector_id || null }));
    const secById = new Map((sectors as any[]).map(x => [String(x.id), x]));
    const areaOfPerson = (p: { sector_id?: string | null }) => areaOfSector(p.sector_id ? secById.get(String(p.sector_id)) : null, wopArvore.nos);
    const levels = Array.from(new Set(people.map(p => p.role).filter(Boolean) as string[])).sort((a, b) => (order[b] ?? 0) - (order[a] ?? 0));
    const areas = Array.from(new Set(people.map(areaOfPerson).filter(Boolean) as string[]));
    const sectorIdsWithPeople = new Set(people.map(p => p.sector_id).filter(Boolean).map(String));
    const sectorOptions = (sectors as any[]).filter(x => sectorIdsWithPeople.has(String(x.id)));
    const sectorIdsFor = (id: string) => {
      const below = subordinateSectorIds({ sector_id: id, mission_id: me?.role === 'admin' ? null : (me as any)?.mission_id ?? null }, sectors as any, wopArvore.nos, wopArvore.pais);
      below.add(String(id));
      return below;
    };
    return { meId: me?.id ?? null, people, levels, areas, sectorOptions, areaOfPerson, sectorIdsFor };
  }, [users, currentUser, sectors, mySubSectorIds, wopArvore.nos, wopArvore.pais, isAdmin, isPrimaryAdmin]);

  // Tarefa 03: papéis que o usuário logado pode atribuir (estritamente abaixo do seu)
  const canAssignRole = (role: string) => {
    if (isAdmin) return true;
    const order: Record<string, number> = { admin: 4, regional_coordinator: 3, mission_coordinator: 2, sector_coordinator: 1, user: 0 };
    return (order[role] ?? 99) < (order[currentUser?.role || ''] ?? -1);
  };

  // Tarefa 03: responsável precisa ser admin, membro da missão ou coordenador da regional da missão
  const isEligibleResponsible = (u: User, missionId?: string | null) => {
    if (u.role === 'admin') return true;
    const mid = missionId || (isAdmin || isRegionalCoordinator ? null : currentUser?.mission_id || null);
    if (!mid) return true;
    if (String(u.mission_id) === String(mid)) return true;
    const reg = missions.find(m => String(m.id) === String(mid))?.regional_id;
    return !!reg && String(u.regional_id) === String(reg);
  };

  const canManageAccessCode = (code: AccessCode) => {
    if (isAdmin) return true;
    
    const currentUserRole = currentUser?.role;
    const targetRole = code.role;

    const roleOrder = {
      'admin': 4,
      'regional_coordinator': 3,
      'mission_coordinator': 2,
      'sector_coordinator': 1,
      'user': 0
    };

    const currentRoleLevel = currentUserRole ? roleOrder[currentUserRole] : -1;
    const targetRoleLevel = roleOrder[targetRole];

    // Can only generate codes for lower or equal role levels (except admin)
    if (currentRoleLevel <= targetRoleLevel) return false;

    if (isRegionalCoordinator && code.regional_id === currentUser?.regional_id) return true;
    if (isMissionCoordinator && code.mission_id === currentUser?.mission_id) return true;
    if (isSectorCoordinator && code.sector_id === currentUser?.sector_id && code.mission_id === currentUser?.mission_id) return true;
    return false;
  };
  
  const isAuthorizedUser = useMemo(() => {
    if (!userEmail) return false;
    const email = userEmail.toLowerCase().trim();
    
    // Se temos o e-mail mas o banco ainda está carregando, 
    // assumimos que é autorizado por enquanto para não travar na tela de login
    if (userEmail && users.length === 0) return true;
    
    return isAdmin || !!currentUser;
  }, [isAdmin, currentUser, userEmail, users.length]);

  // Log de Debug do estado atual
  useEffect(() => {
    if (isAuthReady) {
      console.log('ESTADO DO APP:', {
        userEmail,
        isAuthReady,
        isAdmin,
        isAuthorizedUser,
        currentUser: !!currentUser,
        usersCount: users.length
      });
    }
  }, [isAuthReady, userEmail, isAdmin, isAuthorizedUser, currentUser, users]);

  useEffect(() => {
    if (currentUser && !isAdmin && currentUser.mission_id && !selectedMission) {
      setSelectedMission(currentUser.mission_id);
    }
  }, [currentUser, isAdmin, selectedMission]);

  useEffect(() => {
    if (years.length > 0 && !selectedYear) {
      const currentYear = new Date().getFullYear();
      const currentYearDoc = years.find(y => y.year === currentYear);
      if (currentYearDoc) {
        setSelectedYear(currentYearDoc.id);
      } else {
        setSelectedYear(years[0].id);
      }
    }
  }, [years, selectedYear]);

  // Auto-generate years only if collection is empty
  useEffect(() => {
    if (!isAuthReady || !isAdmin || !yearsLoaded || isGeneratingYearsRef.current || years.length > 0) return;

    const currentYear = new Date().getFullYear();
    const requiredYears = [currentYear, currentYear + 1, currentYear + 2, currentYear + 3];
    
    isGeneratingYearsRef.current = true;
    const addMissingYears = async () => {
      for (const year of requiredYears) {
        try {
          await supabase.from('years').insert({ year: year });
        } catch (error) {
          console.error("Error adding missing year:", error);
        }
      }
      setTimeout(() => {
        isGeneratingYearsRef.current = false;
      }, 2000);
    };
    addMissingYears();
  }, [isAuthReady, isAdmin, years, yearsLoaded]);

  const isFetchingRef = useRef(false);
  const fetchAllData = useCallback(async () => {
    if (isFetchingRef.current) return;
    
    // Verifica se há internet
    if (!navigator.onLine) {
      setConnectionError('Você parece estar offline. Verifique sua conexão.');
      return;
    }
    
    // Não tenta buscar se for placeholder para evitar Failed to fetch spam
    const isPlaceholder = !import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL.includes('placeholder-project');
    if (isPlaceholder) return;

    isFetchingRef.current = true;
    console.log('Iniciando busca de dados (Incremental)...');
    
    // Função auxiliar para carregar e definir o estado imediatamente com suporte a retry
    const loadTable = async (table: string, setter: (data: any) => void, process?: (data: any) => any, queryModifier?: (q: any) => any, retryCount = 0) => {
      try {
        let query = supabase.from(table).select('*');
        if (queryModifier) query = queryModifier(query);
        const { data, error } = await query;
        if (error) throw error;
        if (data) {
          setter(process ? process(data) : data);
          setConnectionError(null); // Limpa erro se conseguiu carregar
        }
      } catch (e: any) {
        const errorMsg = e.message || String(e);
        const isNetworkError = errorMsg.toLowerCase().includes('fetch') || errorMsg.toLowerCase().includes('network') || errorMsg.toLowerCase().includes('failed to fetch');
        
        // Tenta novamente progressivamente se for erro de rede
        if (isNetworkError && retryCount < 2) {
          const delay = (retryCount + 1) * 2000;
          console.log(`Tentando carregar tabela ${table} novamente em ${delay/1000}s...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          return loadTable(table, setter, process, queryModifier, retryCount + 1);
        }

        console.warn(`Erro ao carregar tabela ${table}:`, e);
        if (isNetworkError) {
          setConnectionError('Alguns dados não puderam ser carregados devido a um erro de conexão.');
        } else {
          handleDatabaseError(e, OperationType.LIST, table);
        }
      }
    };

    try {
      // Obter ID do usuário para notificações paralelas
      let userId = null;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        userId = session?.user?.id;
      } catch (e) {
        console.warn('Erro ao obter sessão em fetchAllData:', e);
      }

      // Carregar todas as tabelas em paralelo com atualizações de estado INDIVIDUAIS
      // Isso faz com que a UI seja preenchida conforme os dados chegam
      await Promise.all([
        loadTable('sectors', setSectors),
        loadTable('years', (data) => { setYears(data); setYearsLoaded(true); }, undefined, (q) => q.order('year', { ascending: true })),
        loadTable('missions', setMissions),
        loadTable('regionals', setRegionals),
        loadTable('users', setUsers),
        loadTable('goals', setGoals),
        loadTable('actions', setActionsRaw),
        loadTable('tasks', (data) => setTasks(data.map((t: any) => {
          let checklist: any[] = [];
          try {
            const rawChecklist = t.checklist;
            if (typeof rawChecklist === 'string') {
              try {
                const parsed = JSON.parse(rawChecklist);
                checklist = Array.isArray(parsed) ? parsed : [];
              } catch {
                checklist = [];
              }
            } else if (Array.isArray(rawChecklist)) {
              checklist = rawChecklist;
            }
          } catch (e) { 
            console.error('Error parsing checklist for task', t.id, e);
            checklist = []; 
          }
          return { ...t, checklist };
        }))),
        userId ? loadTable('notifications', 
          (data) => setNotifications(data.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())),
          (data) => data.filter((n: any) => n.user_id === userId)
        ) : Promise.resolve(),
        loadTable('task_templates', setTemplates),
        loadTable('access_codes', setAccessCodes)
      ]);
      console.log('Sincronização incremental concluída.');
    } catch (err) {
      console.error('Erro global na sincronização:', err);
    } finally {
      isFetchingRef.current = false;
    }
  }, [userEmail]);

  useEffect(() => {
    fetchAllData();

    const channel = supabase.channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        fetchAllData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchAllData]);

  // Link direto vindo da notificação do aparelho: /?task=ID abre a tarefa, /?action=ID abre a ação.
  const [pendingDeepLink, setPendingDeepLink] = useState<{ type: 'task' | 'action'; id: string } | null>(() => {
    if (typeof window === 'undefined') return null;
    const q = new URLSearchParams(window.location.search);
    const task = q.get('task');
    const action = q.get('action');
    if (task) return { type: 'task', id: task };
    if (action) return { type: 'action', id: action };
    return null;
  });

  useEffect(() => {
    if (!pendingDeepLink) return;
    // Tira o parâmetro do endereço para um recarregamento não repetir a navegação.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, [pendingDeepLink]);

  useEffect(() => {
    if (!pendingDeepLink || !currentUser) return;
    if (pendingDeepLink.type === 'task') {
      const task = tasks.find(t => t.id === pendingDeepLink.id);
      if (!task) return; // os dados ainda estão carregando
      if (task.action_id) {
        setSelectedActionId(task.action_id);
        setFocusActionTaskId(task.id);
        setCurrentView('action-details');
      } else {
        setFocusDailyTaskId(task.id);
        setCurrentView('daily');
      }
    } else {
      const action = actionsRaw.find(a => a.id === pendingDeepLink.id);
      if (!action) return;
      setSelectedActionId(action.id);
      setCurrentView('action-details');
    }
    setPendingDeepLink(null);
  }, [pendingDeepLink, currentUser, tasks, actionsRaw]);

  // Push: relê a permissão (ela pode mudar nas configurações) e inscreve este aparelho quando concedida.
  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    const sync = () => setNotificationPermission(Notification.permission);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  useEffect(() => {
    if (notificationPermission !== 'granted' || !currentUser?.id) return;
    let cancelled = false;
    subscribeToPush(currentUser.id).then((r) => {
      if (!cancelled) setPushStatus(r.ok ? { ok: true } : { ok: false, reason: r.reason });
    });
    return () => { cancelled = true; };
  }, [notificationPermission, currentUser?.id]);

  // Tarefa 15: lembretes de prazo do dia (tarefas, ações e checklist do próprio usuário).
  // Idempotente: a chave do dia evita repetição entre aparelhos e entre execuções.
  const dueRef = useRef({ tasks, actionsRaw, notifications, pushOk: false });
  dueRef.current = { tasks, actionsRaw, notifications, pushOk: !!pushStatus?.ok };
  const dueSentRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) return;
    let cancelled = false;
    const run = async () => {
      const d = dueRef.current;
      const items = computeDueToday({ userId: uid, tasks: d.tasks, actions: d.actionsRaw });
      if (!items.length) return;
      const known = new Set<string>(dueSentRef.current);
      d.notifications.forEach((n) => n.dedupe_key && known.add(n.dedupe_key));
      const created = await sendDueReminders(uid, items, known, !d.pushOk);
      items.forEach((i) => dueSentRef.current.add(i.key));
      if (!cancelled && created.length) {
        setNotifications((prev) => [...created, ...prev.filter((p) => !created.some((c: any) => c.id === p.id))]);
      }
    };
    const first = setTimeout(run, 3000);
    const every = setInterval(run, 30 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [currentUser?.id, tasks, actionsRaw]);

  const actions = useMemo(() => {
    return actionsRaw.map(action => ({
      ...action,
      tasks: tasks.filter(t => t.action_id === action.id),
      cost: tasks.filter(t => t.action_id === action.id).reduce((sum, t) => sum + (t.cost || 0), 0)
    }));
  }, [actionsRaw, tasks]);

  const filteredGoals = useMemo(() => {
    let baseGoals = goals;
    
    // Role-based scoping (Subordination and direct linkage)
    if (!isAdmin) {
      baseGoals = baseGoals.filter(g => {
        // Direct link to goal
        if (g.responsible_id === currentUser?.id) return true;
        
        // Link via actions (responsible or task responsible)
        const hasLinkedAction = actions.some(a => 
          a.goal_id === g.id && (
            a.responsible_id === currentUser?.id || 
            tasks.some(t => t.action_id === a.id && t.responsible_id === currentUser?.id)
          )
        );
        if (hasLinkedAction) return true;

        // Hierarchical link
        if (currentUser?.role === 'regional_coordinator') {
          const mission = missions.find(m => m.id === g.mission_id);
          return mission?.regional_id === currentUser?.regional_id;
        }

        if (currentUser?.role === 'mission_coordinator') {
          return g.mission_id === currentUser?.mission_id;
        }

        if (currentUser?.role === 'sector_coordinator') {
          // Sector coordinators see goals of their mission
          return g.mission_id === currentUser?.mission_id;
        }

        return false;
      });
    }

    const missionToMatch = globalMissionId || selectedMission;
    const regionalToMatch = globalRegionalId;

    return baseGoals.filter(g => {
      const gMission = missions.find(m => m.id === g.mission_id);
      const matchMission = !missionToMatch || String(g.mission_id) === String(missionToMatch);
      const matchRegional = !regionalToMatch || (gMission && String(gMission.regional_id) === String(regionalToMatch));
      const matchYear = !selectedYear || String(g.year_id) === String(selectedYear);
      return matchMission && matchRegional && matchYear;
    });
  }, [goals, selectedMission, selectedYear, globalMissionId, globalRegionalId, isAdmin, isRegionalCoordinator, isMissionCoordinator, isSectorCoordinator, currentUser, missions, mySubSectorIds]);
  
  const dashboardData = useMemo(() => {
    let dActions = actions;
    let dGoals = goals;
    let dMissions = missions;
    let dRegionals = regionals;

    if (!isAdmin) {
      // Helper check for subordinates/linkage
      const canViewAction = (a: Action) => {
        if (a.responsible_id === currentUser?.id) return true;
        if (tasks.some(t => t.action_id === a.id && t.responsible_id === currentUser?.id)) return true;
        
        if (currentUser?.role === 'regional_coordinator') {
          const m = missions.find(mi => mi.id === a.mission_id);
          return m?.regional_id === currentUser?.regional_id;
        }
        if (currentUser?.role === 'mission_coordinator') return a.mission_id === currentUser?.mission_id;
        if (currentUser?.role === 'sector_coordinator') return a.mission_id === currentUser?.mission_id && mySubSectorIds.has(String(a.sector_id));
        return false;
      };

      const canViewGoal = (g: Goal) => {
        if (g.responsible_id === currentUser?.id) return true;
        
        // Link via actions (responsible or task responsible)
        const hasLinkedAction = actions.some(a => a.goal_id === g.id && canViewAction(a));
        if (hasLinkedAction) return true;

        if (currentUser?.role === 'regional_coordinator') {
          const m = missions.find(mi => mi.id === g.mission_id);
          return m?.regional_id === currentUser?.regional_id;
        }
        if (currentUser?.role === 'mission_coordinator') return g.mission_id === currentUser?.mission_id;
        if (currentUser?.role === 'sector_coordinator') return g.mission_id === currentUser?.mission_id;
        return false;
      };

      if (currentUser?.role === 'regional_coordinator') {
        dRegionals = regionals.filter(r => r.id === currentUser?.regional_id);
        dMissions = missions.filter(m => m.regional_id === currentUser?.regional_id);
        dGoals = goals.filter(canViewGoal);
        dActions = actions.filter(canViewAction);
      } else if (currentUser?.role === 'mission_coordinator') {
        dRegionals = regionals.filter(r => {
          const mission = missions.find(m => m.id === currentUser?.mission_id);
          return mission && r.id === mission.regional_id;
        });
        dMissions = missions.filter(m => m.id === currentUser?.mission_id);
        dGoals = goals.filter(canViewGoal);
        dActions = actions.filter(canViewAction);
      } else if (currentUser?.role === 'sector_coordinator') {
        dRegionals = regionals.filter(r => {
          const mission = missions.find(m => m.id === currentUser?.mission_id);
          return mission && r.id === mission.regional_id;
        });
        dMissions = missions.filter(m => m.id === currentUser?.mission_id);
        dGoals = goals.filter(canViewGoal);
        dActions = actions.filter(canViewAction);
      } else {
        // Normal user
        dRegionals = regionals.filter(r => {
          const mission = missions.find(m => m.id === currentUser?.mission_id);
          return mission && r.id === mission.regional_id;
        });
        dMissions = missions.filter(m => m.id === currentUser?.mission_id);
        dGoals = goals.filter(canViewGoal);
        dActions = actions.filter(canViewAction);
      }
    }

    return { actions: dActions, goals: dGoals, missions: dMissions, regionals: dRegionals };
  }, [actions, goals, missions, regionals, tasks, isAdmin, currentUser, mySubSectorIds]);

  const dashboardTasks = useMemo(() => {
    const actionIds = dashboardData.actions.map(a => a.id);
    return tasks.filter(t => actionIds.includes(t.action_id));
  }, [tasks, dashboardData.actions]);

  const manageableMissions = useMemo(() => missions.filter(m => canManageMission(m.id)), [missions, canManageMission]);
  const manageableRegionals = useMemo(() => regionals.filter(r => canManageRegional(r.id)), [regionals, canManageRegional]);

  const filteredSectors = useMemo(() => sectors, [sectors]);

  const filteredActions = useMemo(() => {
    let baseActions = actions;

    // Role-based scoping (Subordination and direct linkage)
    if (!isAdmin) {
      baseActions = baseActions.filter(a => {
        // Direct link to action or via tasks
        if (a.responsible_id === currentUser?.id) return true;
        if (tasks.some(t => t.action_id === a.id && t.responsible_id === currentUser?.id)) return true;
        
        // Hierarchical link
        if (currentUser?.role === 'regional_coordinator') {
          const mission = missions.find(m => m.id === a.mission_id);
          return mission?.regional_id === currentUser?.regional_id;
        }

        if (currentUser?.role === 'mission_coordinator') {
          return a.mission_id === currentUser?.mission_id;
        }

        if (currentUser?.role === 'sector_coordinator') {
          return a.mission_id === currentUser?.mission_id && mySubSectorIds.has(String(a.sector_id));
        }

        return false;
      });
    }

    return baseActions.filter(a => {
      const missionToMatch = globalMissionId || selectedMission;
      const sectorToMatch = globalSectorId || selectedSector;
      const regionalToMatch = globalRegionalId;
      
      const matchMission = !missionToMatch || String(a.mission_id) === String(missionToMatch);
      const mission = missions.find(m => m.id === a.mission_id);
      const matchRegional = !regionalToMatch || (mission && String(mission.regional_id) === String(regionalToMatch));
      const matchGoal = !selectedGoal || String(a.goal_id) === String(selectedGoal);
      const matchSector = !sectorToMatch || String(a.sector_id) === String(sectorToMatch);
      const matchYear = !selectedYear || String(a.year_id) === String(selectedYear);
      const matchSearch = !actionSearch || 
        (a.title || '').toLowerCase().includes(actionSearch.toLowerCase()) || 
        (a.description || '').toLowerCase().includes(actionSearch.toLowerCase());
      return matchMission && matchRegional && matchGoal && matchSector && matchYear && matchSearch;
    });
  }, [actions, selectedMission, selectedGoal, selectedSector, selectedYear, actionSearch, globalMissionId, globalSectorId, globalRegionalId, isAdmin, isRegionalCoordinator, isMissionCoordinator, isSectorCoordinator, currentUser, missions, mySubSectorIds]);

  useEffect(() => {
    if (selectedMission && selectedGoal) {
      const goal = goals.find(g => g.id === selectedGoal);
      if (goal && goal.mission_id !== selectedMission) {
        setSelectedGoal(null);
      }
    }
  }, [selectedMission, goals]);

  useEffect(() => {
    if (selectedGoal && selectedSector) {
      const hasAction = actions.some(a => a.goal_id === selectedGoal && a.sector_id === selectedSector);
      if (!hasAction && actions.length > 0) {
        // Only reset if there are actions but none match. 
        // If there are no actions at all, we might be in a fresh state.
        // setSelectedSector(null); 
      }
    }
  }, [selectedGoal, actions]);

  const handleRegisterWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userEmail) return;

    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Sessão expirada. Faça login novamente.');

      const { data: rpcData, error: rpcError } = await supabase.rpc('pa_redeem_access_code', {
        p_code: accessCodeInput.toUpperCase().trim()
      });
      if (rpcError) throw rpcError;
      if (!rpcData?.success) {
        setAlertModal({ title: 'Código Inválido', message: rpcData?.message || 'Este código de acesso não existe ou expirou.' });
        return;
      }

      setAccessCodeInput('');
      setAlertModal({ title: 'Sucesso', message: 'Cadastro concluído com sucesso!' });
      window.location.reload();
    } catch (error: any) {
      setAlertModal({ title: 'Erro no Cadastro', message: error.message || 'Falha ao processar código' });
    } finally {
      setLoading(false);
    }
  };

  const handleApplyAccessCodeForExistingUser = async () => {
    if (!accessCodeInput.trim()) {
      setAlertModal({ title: 'Atenção', message: 'Por favor, insira um código de acesso.' });
      return;
    }
    
    if (!currentUser) {
      setAlertModal({ title: 'Erro', message: 'Você precisa estar logado para usar um código.' });
      return;
    }

    setLoading(true);
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('pa_redeem_access_code', {
        p_code: accessCodeInput.toUpperCase().trim()
      });
      if (rpcError) throw rpcError;
      if (!rpcData?.success) {
        setAlertModal({ title: 'Código Inválido', message: rpcData?.message || 'Código de acesso inválido ou expirado.' });
        return;
      }

      setAccessCodeInput('');
      setAlertModal({ 
        title: 'Código Ativado!', 
        message: `Seu acesso foi atualizado para: ${
          rpcData.role === 'admin' ? 'Administrador' : 
          rpcData.role === 'regional_coordinator' ? 'Responsável Regional' :
          rpcData.role === 'mission_coordinator' ? 'Responsável Local' :
          rpcData.role === 'sector_coordinator' ? 'Coordenador' : 'Membro'
        }.` 
      });
      
      // Force refresh data
      fetchAllData();
    } catch (error: any) {
      setAlertModal({ title: 'Erro ao Aplicar Código', message: error.message || 'Ocorreu um erro' });
    } finally {
      setLoading(false);
    }
  };

  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [registerName, setRegisterName] = useState('');

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const emailNormalized = loginEmail.toLowerCase().trim();
      const accessCode = accessCodeInput.toUpperCase().trim();

      // 1. Auth Sign Up (papel/escopo nunca vêm do cliente)
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: emailNormalized,
        password: loginPassword,
        options: {
          data: {
            full_name: registerName
          }
        }
      });

      if (signUpError) throw signUpError;
      if (!data.user) throw new Error('Falha ao criar usuário. Tente outro e-mail.');

      let codeMessage = '';
      if (data.session) {
        // 2. Perfil (o banco força role='user' e escopo vazio)
        const { error: profileError } = await supabase.from('users').insert({
          id: data.user.id,
          auth_id: data.user.id,
          name: registerName || emailNormalized.split('@')[0],
          email: emailNormalized
        });

        if (profileError) {
          if ((profileError as any).code === '23505') {
            // Perfil pré-cadastrado por um admin: apenas vincula ao login
            await supabase.from('users').update({ auth_id: data.user.id }).eq('email', emailNormalized);
          } else {
            console.error('Erro ao criar perfil:', profileError);
            handleDatabaseError(profileError, OperationType.CREATE, 'users');
            return;
          }
        }

        // 3. Código de acesso: validado e aplicado somente pelo banco (RPC)
        if (accessCode) {
          const { data: rpcData, error: rpcError } = await supabase.rpc('pa_redeem_access_code', { p_code: accessCode });
          if (rpcError || !rpcData?.success) {
            codeMessage = ' Porém o código de acesso não foi aplicado: ' + (rpcData?.message || 'tente novamente em "Meu Perfil".');
          }
        }
      } else if (accessCode) {
        // Sem sessão (e-mail ainda não confirmado): o código é aplicado no 1º login
        try { localStorage.setItem('pa_pending_access_code', accessCode); } catch {}
      }

      setAlertModal({ 
        title: 'Sucesso!', 
        message: 'Conta criada com sucesso. Agora você pode entrar no sistema.' + codeMessage
      });
      setIsSignUpMode(false);
    } catch (error: any) {
      setAlertModal({ title: 'Erro no Cadastro', message: error.message || 'Erro ao criar conta.' });
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      });
      if (error) {
        if (error.message.includes('Invalid login credentials')) {
          throw new Error('E-mail ou senha incorretos. Se este é seu primeiro acesso, use a aba "Cadastrar".');
        }
        throw error;
      }
      
      setLoginPassword('');
      setAccessCodeInput('');
    } catch (error: any) {
      setAlertModal({ title: 'Erro de Login', message: error.message || 'Erro ao fazer login' });
    } finally {
      setLoading(false);
    }
  };

  const [showOAuthHelp, setShowOAuthHelp] = useState(false);

  const getSupabaseProjectId = () => {
    const url = import.meta.env.VITE_SUPABASE_URL || '';
    const match = url.match(/https:\/\/([^.]+)\.supabase/);
    return match ? match[1] : '[ID-DO-SEU-PROJETO]';
  };

  const handleGoogleLogin = async () => {
    addToLog('Iniciando login com Google...');
    setLoading(true);

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const isInIframe = window.self !== window.top;
    
    // No celular ou Iframes, popups são instáveis e bloqueiam cookies. 
    // Usamos redirecionamento direto para garantir que o Supabase receba o token.
    if (isMobile || isInIframe) {
      if (isMobile) addToLog('📱 Celular detectado...');
      if (isInIframe) addToLog('🔲 Ambiente Iframe detectado...');
      addToLog('Usando redirecionamento direto para estabilidade...');
      
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.href, // Mantém a URL exata para o redirect
        }
      });
      if (error) {
        setLoading(false);
        setAlertModal({ title: 'Erro no Redirect', message: error.message });
      }
      return;
    }

    // Janela popup configurada para o centro da tela (DESKTOP FORA DE IFRAME)
    const width = 600;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    
    const popup = window.open('', 'google-login', `width=${width},height=${height},left=${left},top=${top}`);
    
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      console.warn('Popup bloqueado pelo navegador');
      setLoading(false);
      setAlertModal({ 
        title: 'Popup Bloqueado', 
        message: 'O seu navegador bloqueou a janela de login. Por favor, permita popups para este site ou clique novamente para tentar outro método.' 
      });
      return;
    }

    popup.document.write(`
      <div style="font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; background: #f8fafc; color: #475569; text-align: center; padding: 20px;">
        <div style="width: 48px; height: 48px; border: 4px solid #e2e8f0; border-top-color: #2563eb; border-radius: 50%; animation: spin 1s linear infinite;"></div>
        <h2 style="margin-top: 24px; color: #1e293b;">Conectando com Google</h2>
        <p style="color: #64748b; font-size: 14px;">Por favor, complete o login na janela que se abriu...</p>
        <style>@keyframes spin { to { transform: rotate(360deg); } }</style>
      </div>
    `);

    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          skipBrowserRedirect: true
        }
      });

      if (error) {
        console.error('Supabase OAuth Error:', error);
        if (popup) popup.close();
        setLoading(false);
        throw error;
      }

      if (data?.url) {
        popup.location.href = data.url;

        // Monitorar a sessão a cada 500ms enquanto o popup estiver aberto (MAIS RÁPIDO)
        const checkSessionInterval = setInterval(async () => {
          const { data: { session } } = await supabase.auth.getSession();
          
          if (session) {
            console.log('Sessão detectada! Finalizando login...');
            clearInterval(checkSessionInterval);
            if (popup) popup.close();
            window.focus();
            
            const email = session.user.email?.toLowerCase().trim() || null;
            setUserEmail(email);
            await checkUserRole(email || '', session.user.id);
            await fetchAllData(); 
            setIsAuthReady(true); 
            setLoading(false);
            
            setTimeout(() => window.scrollTo(0, 0), 100);
          }

          if (!popup || popup.closed) {
            console.log('Popup fechado ou bloqueado.');
            clearInterval(checkSessionInterval);
            setLoading(false);
          }
        }, 500);

      } else {
        if (popup) popup.close();
        setLoading(false);
      }
    } catch (error: any) {
      console.error('Google Login Error:', error);
      if (popup) popup.close();
      setAlertModal({ 
        title: 'Erro no Google Login', 
        message: 'Falha ao iniciar login: ' + (error.message || 'Erro de conexão')
      });
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await unsubscribeFromPush();
      await supabase.auth.signOut();
    } catch (error: any) {
      setAlertModal({ title: 'Erro', message: 'Erro ao sair' });
    }
  };

  const updateActionStatus = async (id: string, nextStatus: Action['status']) => {
    console.log(`Atualizando ação ${id} para o status: ${nextStatus}`);
    
    // Atualização otimista para feedback instantâneo na UI
    setActionsRaw(prev => {
      const updated = prev.map(a => a.id === id ? { ...a, status: nextStatus } : a);
      return updated;
    });
    
    try {
      const { error } = await supabase
        .from('actions')
        .update({ status: nextStatus })
        .eq('id', id);

      if (error) {
        console.error('Erro ao atualizar status no Supabase:', error);
        fetchAllData(); // Reverte para o estado do banco em caso de erro
        throw error;
      }
      
      // Notificar o usuário ou logar sucesso (opcional)
    } catch (err) {
      handleDatabaseError(err, OperationType.UPDATE, `actions/${id}`);
      fetchAllData(); 
    }
  };

  const updateTaskStatus = async (id: string, nextStatus: string) => {
    try {
      const { error } = await supabase.from('tasks').update({ status: nextStatus }).eq('id', id);
      if (error) throw error;
      fetchAllData();
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, `tasks/${id}`);
      setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Erro ao atualizar status da tarefa' });
    }
  };

  const toggleActionStatus = async (id: string, currentStatus: string) => {
    const statuses: Action['status'][] = ['a realizar', 'impedido', 'fazendo', 'realizado', 'cancelado'];
    let currentIndex = statuses.indexOf(currentStatus as any);
    if (currentIndex === -1) currentIndex = 0;
    const nextStatus = statuses[(currentIndex + 1) % statuses.length];
    
    await updateActionStatus(id, nextStatus);
  };

  const deleteAction = (id: string) => {
    setConfirmModal({
      title: 'Excluir Ação',
      message: 'Tem certeza que deseja excluir esta ação?',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('actions').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir ação' });
          handleDatabaseError(error, OperationType.DELETE, `actions/${id}`);
        }
      }
    });
  };

  const deleteTask = (id: string) => {
    setConfirmModal({
      title: 'Excluir Atividade',
      message: 'Tem certeza que deseja excluir esta atividade?',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('tasks').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir atividade' });
          handleDatabaseError(error, OperationType.DELETE, `tasks/${id}`);
        }
      }
    });
  };

  const [isAddingToCalendar, setIsAddingToCalendar] = useState(false);

  const addToGoogleCalendar = async (title: string, description: string, dueDate: string) => {
    // Usando safeISODate para evitar crashes se o dueDate for inválido
    const start = safeISODate(dueDate);
    const end = safeISODate(dueDate);
    
    if (!start || !end) {
      setAlertModal({ title: 'Atenção', message: 'Data inválida para o calendário.' });
      return;
    }

    const url = `https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&details=${encodeURIComponent(description || '')}&dates=${start}/${end}`;
    window.open(url, '_blank');
  };

  const toggleTaskStatus = async (id: string, currentStatus: string) => {
    const statuses: Task['status'][] = ['a realizar', 'impedido', 'fazendo', 'realizado', 'cancelado'];
    let currentIndex = statuses.indexOf(currentStatus as any);
    if (currentIndex === -1) currentIndex = 0;
    const nextStatus = statuses[(currentIndex + 1) % statuses.length];

    try {
      const { error } = await supabase.from('tasks').update({ status: nextStatus }).eq('id', id);
      if (error) throw error;
    } catch (err) {
      handleDatabaseError(err, OperationType.UPDATE, `tasks/${id}`);
    }
  };

  // Leva ao item que o aviso indica: tarefa (da rotina ou de uma ação), ação ou a página do assunto.
  const openNotification = (n: Notification) => {
    if (!n.read) markNotificationRead(n.id);
    setShowNotifications(false);
    if (n.related_task_id) {
      const t = tasks.find(x => x.id === n.related_task_id);
      if (t?.action_id) {
        setSelectedActionId(t.action_id);
        setFocusActionTaskId(t.id);
        setLastView('timeline');
        setCurrentView('action-details');
      } else {
        setFocusDailyTaskId(n.related_task_id);
        setCurrentView('daily');
      }
      return;
    }
    if (n.related_action_id) {
      setSelectedActionId(n.related_action_id);
      setFocusActionTaskId(null);
      setCurrentView('action-details');
      return;
    }
    // Avisos antigos foram gravados sem vínculo: acha o item pelo título entre aspas na mensagem.
    const quoted = (n.message || '').match(/"([^"]+)"/);
    const wanted = (quoted?.[1] || '').trim().toLowerCase();
    if (wanted) {
      const mineFirst = <T extends { responsible_id?: string }>(list: T[]) =>
        list.find(x => x.responsible_id === currentUser?.id) || list[0];
      const askedAction = (n.message || '').toLowerCase().includes('ação');
      const taskHit = mineFirst(tasks.filter(x => (x.title || '').trim().toLowerCase() === wanted));
      const actionHit = mineFirst(actionsRaw.filter(x => (x.title || '').trim().toLowerCase() === wanted));
      const openTask = () => {
        if (!taskHit) return false;
        if (taskHit.action_id) {
          setSelectedActionId(taskHit.action_id);
          setFocusActionTaskId(taskHit.id);
          setLastView('timeline');
          setCurrentView('action-details');
        } else {
          setFocusDailyTaskId(taskHit.id);
          setCurrentView('daily');
        }
        return true;
      };
      const openAction = () => {
        if (!actionHit) return false;
        setSelectedActionId(actionHit.id);
        setFocusActionTaskId(null);
        setCurrentView('action-details');
        return true;
      };
      if (askedAction ? (openAction() || openTask()) : (openTask() || openAction())) return;
    }
    const text = `${n.title || ''} ${n.message || ''}`.toLowerCase();
    if (text.includes('meta')) { setCurrentView('planning'); return; }
    if (text.includes('missão') || text.includes('missao')) { setCurrentView('missions'); return; }
    setAlertModal({ title: 'Item não encontrado', message: 'Este aviso não aponta para um item que ainda exista (ele pode ter sido excluído ou você não tem acesso).' });
  };

  const markNotificationRead = async (id: string) => {
    try {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
      if (error) throw error;
    } catch (err) {
      handleDatabaseError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const markAllNotificationsRead = async () => {
    if (!userEmail) return;
    try {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('read', false);
      if (error) throw error;
    } catch (err) {
      handleDatabaseError(err, OperationType.UPDATE, 'notifications');
    }
  };

  const handleAddGoal = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const title = formData.get('title') as string;
    const year_id = formData.get('year_id') ? String(formData.get('year_id')) : null;

    let targetMissions: string[] = [];
    if (isMultiMission) {
      targetMissions = selectedMissionIds;
    } else {
      const singleId = formData.get('mission_id') ? String(formData.get('mission_id')) : (currentUser?.mission_id ? String(currentUser.mission_id) : null);
      if (singleId) targetMissions = [singleId];
    }

    if (!title || targetMissions.length === 0 || !year_id) {
      setAlertModal({
        title: 'Campos Obrigatórios',
        message: 'Por favor, preencha o título, selecione ao menos uma missão e o ano da meta.'
      });
      setLoading(false);
      return;
    }

    const responsible_id = formData.get('responsible_id') ? String(formData.get('responsible_id')) : null;
    const responsible_name = responsible_id ? users.find(u => u.id === responsible_id)?.name || null : null;
    const description = formData.get('description') as string;
    const base_value = formData.get('base_value') as string;
    const target_value = formData.get('target_value') as string;
    const current_value = formData.get('current_value') as string || '0';

    try {
      const inserts = targetMissions.map(m_id => {
        return supabase.from('goals').insert({
          title,
          description,
          base_value,
          target_value,
          current_value,
          responsible_id,
          responsible_name,
          mission_id: m_id,
          year_id
        });
      });

      const results = await Promise.all(inserts);
      const errors = results.filter(r => r.error).map(r => r.error);
      
      if (errors.length > 0) {
        throw errors[0];
      }

      setIsMultiMission(false);
      setSelectedMissionIds([]);
      setCurrentView('planning');
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, 'goals');
    } finally {
      setLoading(false);
    }
  };

  const handleEditGoal = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingGoal || loading) return;
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const mission_id = formData.get('mission_id') ? String(formData.get('mission_id')) : (editingGoal.mission_id || currentUser?.mission_id || null);
    
    const responsible_id = formData.get('responsible_id') ? String(formData.get('responsible_id')) : null;
    const responsible_name = responsible_id ? users.find(u => u.id === responsible_id)?.name || null : null;
    
    const data = {
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      base_value: formData.get('base_value') as string,
      target_value: formData.get('target_value') as string,
      current_value: formData.get('current_value') as string || '0',
      responsible_id,
      responsible_name,
      mission_id,
      year_id: formData.get('year_id') ? String(formData.get('year_id')) : null
    };

    if (!data.title || !data.mission_id || !data.year_id) {
      setAlertModal({
        title: 'Campos Obrigatórios',
        message: 'Por favor, preencha o título, a missão e o ano da meta.'
      });
      setLoading(false);
      return;
    }

    try {
      // Switch view immediately for better UX
      setCurrentView('planning');
      
      const { error } = await supabase.from('goals').update(data).eq('id', editingGoal.id);
      if (error) throw error;
      setEditingGoal(null);
    } catch (error) {
      // If error, we might want to go back to edit-goal so the user can try again
      setCurrentView('edit-goal');
      handleDatabaseError(error, OperationType.UPDATE, `goals/${editingGoal.id}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAddAction = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const mission_id = (formData.get('mission_id') as string) || 
                       (modalMissionId ? String(modalMissionId) : null) ||
                       (globalMissionId ? String(globalMissionId) : null) ||
                       (currentUser?.mission_id ? String(currentUser.mission_id) : null);
    
    const responsible_id = formData.get('responsible_id') ? String(formData.get('responsible_id')) : 
                           (modalResponsibleId ? String(modalResponsibleId) : null);
    const responsible_name = responsible_id ? users.find(u => u.id === responsible_id)?.name || null : null;
    
    const sector_id = (formData.get('sector_id') as string) || (modalSectorId ? String(modalSectorId) : null);
    const year_id = formData.get('year_id') ? String(formData.get('year_id')) : (selectedYear || null);

    const data = {
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      goal_id: formData.get('goal_id') && formData.get('goal_id') !== '' ? String(formData.get('goal_id')) : null,
      due_date: formData.get('due_date') as string,
      sector_id,
      year_id,
      responsible_id,
      status: 'a realizar' as const,
      mission_id,
      cost: Number(formData.get('cost') || 0)
    };

    // Check sector limits
    if (data.responsible_id && data.sector_id) {
      const responsibleUser = users.find(u => u.id === data.responsible_id);
      if (responsibleUser && responsibleUser.sector_limits && responsibleUser.sector_limits[data.sector_id] !== undefined) {
        const limit = responsibleUser.sector_limits[data.sector_id];
        const currentSectorCost = actionsRaw
          .filter(a => a.responsible_id === data.responsible_id && a.sector_id === data.sector_id)
          .reduce((sum, a) => sum + (a.cost || 0), 0);
        
        if (currentSectorCost + data.cost > limit) {
          setAlertModal({
            title: 'Limite Excedido',
            message: `O responsável selecionado possui um limite de R$ ${limit.toFixed(2)} para este setor. O custo total atual é R$ ${currentSectorCost.toFixed(2)}. Esta ação de R$ ${data.cost.toFixed(2)} excederia o limite.`
          });
          setLoading(false);
          return;
        }
      }
    }

    console.log("handleAddAction data:", data);

    if (!data.title || !data.mission_id || !data.year_id || !data.sector_id || !data.responsible_id || !data.due_date || data.responsible_id === '' || data.sector_id === '' || data.mission_id === '') {
      console.log("Frontend validation failed:", data);
      setAlertModal({
        title: 'Campos Obrigatórios',
        message: 'Por favor, preencha todos os campos obrigatórios da ação (Título, Missão, Setor, Ano, Responsável e Prazo).'
      });
      setLoading(false);
      return;
    }

    try {
      const { data: actionResult, error: actionError } = await supabase.from('actions').insert(data).select().single();
      if (actionError) throw actionError;
      
      for (const templateId of selectedTemplates) {
        const template = templates.find(t => t.id === templateId);
        if (template) {
          const { error: taskError } = await supabase.from('tasks').insert({
            action_id: actionResult.id,
            title: template.title,
            description: template.description,
            status: 'a realizar',
            responsible_id: data.responsible_id,
            due_date: data.due_date,
            start_date: new Date(data.due_date) < new Date() ? data.due_date : new Date().toISOString(),
            end_date: data.due_date,
            cost: 0,
            mission_id: data.mission_id
          });
          if (taskError) console.error("Error seeding task from template:", taskError);
        }
      }

      if (data.responsible_id) {
        const { error: notifError } = await supabase.from('notifications').insert({
          user_id: data.responsible_id,
          message: `Você foi designado como responsável pela nova ação: "${data.title}".`,
          related_action_id: actionResult.id,
          read: false,
          created_at: new Date().toISOString()
        });
        if (notifError) console.error("Error creating notification:", notifError);
      }
      
      // Manual refresh after successful write to ensure UI is up-to-date
      await fetchAllData();
      
      setAlertModal({ title: 'Sucesso', message: `Ação "${data.title}" criada com sucesso!` });
      setCurrentView('planning');
      setSelectedTemplates([]);
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, 'actions');
    } finally {
      setLoading(false);
    }
  };

  const handleEditAction = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingAction || loading) return;
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const mission_id = formData.get('mission_id') ? String(formData.get('mission_id')) : (editingAction.mission_id || null);

    const responsible_id = formData.get('responsible_id') ? String(formData.get('responsible_id')) : null;
    const responsible_name = responsible_id ? users.find(u => u.id === responsible_id)?.name || null : null;

    const data = {
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      goal_id: formData.get('goal_id') ? String(formData.get('goal_id')) : null,
      due_date: formData.get('due_date') as string,
      sector_id: formData.get('sector_id') as string,
      year_id: formData.get('year_id') as string,
      responsible_id,
      status: formData.get('status') as Action['status'],
      mission_id,
      cost: Number(formData.get('cost') || 0)
    };

    // Check sector limits
    if (data.responsible_id && data.sector_id) {
      const responsibleUser = users.find(u => u.id === data.responsible_id);
      if (responsibleUser && responsibleUser.sector_limits && responsibleUser.sector_limits[data.sector_id] !== undefined) {
        const limit = responsibleUser.sector_limits[data.sector_id];
        const currentSectorCost = actionsRaw
          .filter(a => a.responsible_id === data.responsible_id && a.sector_id === data.sector_id && a.id !== editingAction.id)
          .reduce((sum, a) => sum + (a.cost || 0), 0);
        
        if (currentSectorCost + data.cost > limit) {
          setAlertModal({
            title: 'Limite Excedido',
            message: `O responsável selecionado possui um limite de R$ ${limit.toFixed(2)} para este setor. O custo total atual é R$ ${currentSectorCost.toFixed(2)}. Esta alteração para R$ ${data.cost.toFixed(2)} excederia o limite.`
          });
          setLoading(false);
          return;
        }
      }
    }

    console.log("handleEditAction data:", data);

    if (!data.title || !data.mission_id || !data.year_id || !data.sector_id || !data.responsible_id || !data.due_date) {
      console.log("Frontend validation failed in handleEditAction:", data);
      setAlertModal({
        title: 'Campos Obrigatórios',
        message: 'Por favor, preencha todos os campos obrigatórios da ação (Título, Setor, Ano, Responsável e Prazo).'
      });
      setLoading(false);
      return;
    }

    try {
      const { error } = await supabase.from('actions').update(data).eq('id', editingAction.id);
      if (error) throw error;
      
      if (data.responsible_id && data.responsible_id !== editingAction.responsible_id) {
        const { error: notifError } = await supabase.from('notifications').insert({
          user_id: data.responsible_id,
          message: `Você foi designado como responsável pela ação: "${data.title}".`,
          related_action_id: editingAction.id,
          read: false,
          created_at: new Date().toISOString()
        });
        if (notifError) console.error("Error creating notification:", notifError);
      }

      setEditingAction(null);
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, `actions/${editingAction.id}`);
      setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Erro ao editar ação' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddCustomTask = async (e: React.FormEvent<HTMLFormElement>, actionId: string) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      action_id: actionId,
      title: formData.get('title') as string,
      description: formData.get('description') as string || '',
      start_date: formData.get('start_date') as string,
      end_date: formData.get('end_date') as string,
      due_date: formData.get('end_date') as string,
      responsible_id: formData.get('responsible_id') as string || null,
      cost: Number(formData.get('cost')) || 0,
      status: 'a realizar',
      checklist: JSON.stringify(modalChecklist)
    };

    if (data.start_date && data.end_date && data.end_date < data.start_date) {
      setAlertModal({ title: 'Datas inválidas', message: 'A data final da atividade não pode ser anterior à data inicial.' });
      return;
    }

    try {
      const { error } = await supabase.from('tasks').insert(data);
      if (error) throw error;
      
      if (data.responsible_id) {
        const { error: notifError } = await supabase.from('notifications').insert({
          user_id: data.responsible_id,
          message: `Você foi designado como responsável pela nova atividade: "${data.title}".`,
          related_action_id: actionId,
          read: false,
          created_at: new Date().toISOString()
        });
        if (notifError) console.error("Error creating notification:", notifError);
      }

      setIsAddingTask(null);
      setModalChecklist([]);
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, 'tasks');
      setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Erro ao criar atividade' });
    }
  };

  const handleEditTask = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingTask) return;
    const formData = new FormData(e.currentTarget);
    const data = {
      title: formData.get('title') as string,
      description: formData.get('description') as string || '',
      start_date: formData.get('start_date') as string,
      end_date: formData.get('end_date') as string,
      due_date: formData.get('end_date') as string,
      responsible_id: formData.get('responsible_id') as string || null,
      status: formData.get('status') as string,
      cost: Number(formData.get('cost')) || 0,
      checklist: JSON.stringify(modalChecklist)
    };

    if (data.start_date && data.end_date && data.end_date < data.start_date) {
      setAlertModal({ title: 'Datas inválidas', message: 'A data final da atividade não pode ser anterior à data inicial.' });
      return;
    }

    try {
      const { error } = await supabase.from('tasks').update(data).eq('id', editingTask.id);
      if (error) throw error;
      
      if (data.responsible_id && data.responsible_id !== editingTask.responsible_id) {
        await supabase.from('notifications').insert({
          user_id: data.responsible_id,
          message: `Você foi designado como responsável pela atividade: "${data.title}".`,
          related_task_id: editingTask.id,
          read: false,
          created_at: new Date().toISOString()
        });
      }

      setEditingTask(null);
      setModalChecklist([]);
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, `tasks/${editingTask.id}`);
      setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Erro ao editar atividade' });
    }
  };

  const [selectedLocation, setSelectedLocation] = useState<{ lat: number, lng: number, address: string } | null>(null);

  const handleAddMission = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = formData.get('name') as string;
    const regional_id = formData.get('regional_id') as string || null;
    const location = selectedLocation?.address || formData.get('location') as string;
    if (!name) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setAlertModal({ title: 'Sessão Expirada', message: 'Sua sessão expirou. Por favor, faça login novamente.' });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('missions').insert({ 
        name, 
        location,
        regional_id,
        lat: selectedLocation?.lat || null,
        lng: selectedLocation?.lng || null
      });
      if (error) throw error;
      setSelectedLocation(null);
      setCurrentView('missions');
      setNotifications(prev => [{
        id: Math.random().toString(36).substr(2, 9),
        user_id: currentUser?.id || 'system',
        title: 'Sucesso',
        message: `Missão "${name}" cadastrada com sucesso!`,
        created_at: new Date().toISOString(),
        read: false,
        type: 'success'
      }, ...prev]);
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, 'missions');
    } finally {
      setLoading(false);
    }
  };

  const handleEditMission = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingMission) return;
    const formData = new FormData(e.currentTarget);
    const name = formData.get('name') as string;
    const regional_id = formData.get('regional_id') as string || null;
    const location = selectedLocation?.address || formData.get('location') as string;
    if (!name) return;

    try {
      const { error } = await supabase.from('missions').update({ 
        name, 
        location,
        regional_id,
        lat: selectedLocation?.lat || editingMission.lat || null,
        lng: selectedLocation?.lng || editingMission.lng || null
      }).eq('id', editingMission.id);
      if (error) throw error;
      setEditingMission(null);
      setSelectedLocation(null);
      setCurrentView('missions');
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, `missions/${editingMission.id}`);
    }
  };

  const handleAddRegional = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = formData.get('name') as string;
    if (!name) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setAlertModal({ title: 'Sessão Expirada', message: 'Sua sessão expirou. Por favor, faça login novamente.' });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('regionals').insert({ name });
      if (error) throw error;
      setCurrentView('missions');
      setNotifications(prev => [{
        id: Math.random().toString(36).substr(2, 9),
        user_id: currentUser?.id || 'system',
        title: 'Sucesso',
        message: `Regional "${name}" cadastrada com sucesso!`,
        created_at: new Date().toISOString(),
        read: false,
        type: 'success'
      }, ...prev]);
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, 'regionals');
    } finally {
      setLoading(false);
    }
  };

  const handleEditRegional = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingRegional) return;
    const formData = new FormData(e.currentTarget);
    const name = formData.get('name') as string;
    if (!name) return;
    try {
      const { error } = await supabase.from('regionals').update({ name }).eq('id', editingRegional.id);
      if (error) throw error;
      setEditingRegional(null);
      setCurrentView('missions');
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, `regionals/${editingRegional.id}`);
    }
  };

  const seedExampleData = async () => {
    if (!isAdmin) return;
    setConfirmModal({
      title: 'Gerar Dados de Exemplo',
      message: 'Isso irá adicionar missões, regionais, metas e ações de exemplo ao sistema. Deseja continuar?',
      onConfirm: async () => {
        try {
          // Create Regionals
          const { data: reg1 } = await supabase.from('regionals').insert({ name: 'Regional Sul' }).select().single();
          const { data: reg2 } = await supabase.from('regionals').insert({ name: 'Regional Norte' }).select().single();
          const { data: reg3 } = await supabase.from('regionals').insert({ name: 'Regional Nordeste' }).select().single();
          
          if (!reg1 || !reg2 || !reg3) throw new Error("Failed to create regionals");

          // Create Missions
          const { data: mis1 } = await supabase.from('missions').insert({ name: 'Missão Curitiba', regional_id: reg1.id, location: 'Curitiba, PR' }).select().single();
          const { data: mis2 } = await supabase.from('missions').insert({ name: 'Missão Manaus', regional_id: reg2.id, location: 'Manaus, AM' }).select().single();
          const { data: mis3 } = await supabase.from('missions').insert({ name: 'Missão Fortaleza', regional_id: reg3.id, location: 'Fortaleza, CE' }).select().single();
          
          if (!mis1 || !mis2 || !mis3) throw new Error("Failed to create missions");

          // Create or find Year
          let yearId;
          const existingYear = years.find(y => y.year === 2026);
          if (existingYear) {
            yearId = existingYear.id;
          } else {
            const { data: yearData } = await supabase.from('years').insert({ year: 2026 }).select().single();
            yearId = yearData?.id;
          }
          
          // Create or find Sector
          let sectorId;
          const existingSector = sectors.find(s => s.name === 'Difusão');
          if (existingSector) {
            sectorId = existingSector.id;
          } else {
            const { data: sectorData } = await supabase.from('sectors').insert({ name: 'Difusão' }).select().single();
            sectorId = sectorData?.id;
          }
          
          // Create Goals
          const { data: goal1 } = await supabase.from('goals').insert({ 
            title: 'Expansão Missionária 2026', 
            description: 'Aumentar o número de grupos de oração em 20%',
            base_value: '50',
            target_value: '60',
            mission_id: mis1.id,
            year_id: yearId,
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin'
          }).select().single();

          const { data: goal2 } = await supabase.from('goals').insert({ 
            title: 'Evangelização Digital', 
            description: 'Alcançar 100k seguidores nas redes sociais',
            base_value: '70k',
            target_value: '100k',
            mission_id: mis3.id,
            year_id: yearId,
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin'
          }).select().single();

          if (!goal1 || !goal2) throw new Error("Failed to create goals");
          
          // Create Actions
          const { data: act1 } = await supabase.from('actions').insert({
            title: 'Seminário de Vida no Espírito Santo',
            description: 'Realização do SVES para jovens da região central.',
            status: 'fazendo',
            due_date: '2026-06-15',
            goal_id: goal1.id,
            mission_id: mis1.id,
            sector_id: sectorId,
            year_id: yearId,
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin',
            cost: 1500.00
          }).select().single();

          const { data: act2 } = await supabase.from('actions').insert({
            title: 'Campanha de Marketing Digital',
            description: 'Anúncios para o Congresso das Famílias.',
            status: 'a realizar',
            due_date: '2026-05-20',
            goal_id: goal2.id,
            mission_id: mis3.id,
            sector_id: sectorId,
            year_id: yearId,
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin',
            cost: 2500.00
          }).select().single();

          if (!act1 || !act2) throw new Error("Failed to create actions");

          // Create Tasks for Action 1
          await supabase.from('tasks').insert({
            action_id: act1.id,
            title: 'Reserva de Local',
            description: 'Reservar o auditório paroquial.',
            start_date: '2026-04-10',
            end_date: '2026-04-15',
            due_date: '2026-04-15',
            status: 'realizado',
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin',
            cost: 200.00,
            checklist: JSON.stringify([{ id: '1', title: 'Ligar para o pároco', completed: true, date: '2026-04-10' }])
          });

          await supabase.from('tasks').insert({
            action_id: act1.id,
            title: 'Divulgação nas Missas',
            description: 'Falar ao final das missas de domingo.',
            start_date: '2026-05-01',
            end_date: '2026-05-30',
            due_date: '2026-05-30',
            status: 'fazendo',
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin',
            cost: 0,
            checklist: JSON.stringify([
              { id: '2', title: 'Preparar aviso', completed: true, date: '2026-05-01' },
              { id: '3', title: 'Escalar jovens', completed: false, date: '2026-05-05' }
            ])
          });

          // Create Tasks for Action 2
          await supabase.from('tasks').insert({
            action_id: act2.id,
            title: 'Criação de Artes',
            description: 'Design dos banners e posts.',
            start_date: '2026-04-20',
            end_date: '2026-04-30',
            due_date: '2026-04-30',
            status: 'fazendo',
            responsible_id: currentUser?.id || null,
            responsible_name: currentUser?.name || 'Admin',
            cost: 500.00,
            checklist: JSON.stringify([{ id: '4', title: 'Briefing com agência', completed: true, date: '2026-04-20' }])
          });
          
          // Reset filters to show new data
          setSelectedMission(null);
          setSelectedGoal(null);
          setSelectedSector(null);
          setSelectedYear(yearId);
          
          setAlertModal({ title: 'Sucesso', message: 'Dados de exemplo gerados com sucesso! Os filtros foram resetados para exibir os novos dados.' });
        } catch (error) {
          handleDatabaseError(error, OperationType.CREATE, 'seed_data');
        }
      }
    });
  };

  const deleteUser = (id: string) => {
    setConfirmModal({
      title: 'Excluir Usuário',
      message: 'Tem certeza que deseja excluir este usuário?',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('users').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir usuário' });
          handleDatabaseError(error, OperationType.DELETE, `users/${id}`);
        }
      }
    });
  };

  const deleteMission = (id: string) => {
    setConfirmModal({
      title: 'Excluir Missão',
      message: 'Tem certeza que deseja excluir esta missão? Isso pode afetar usuários e metas vinculados.',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('missions').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir missão' });
          handleDatabaseError(error, OperationType.DELETE, `missions/${id}`);
        }
      }
    });
  };

  const deleteRegional = (id: string) => {
    setConfirmModal({
      title: 'Excluir Regional',
      message: 'Tem certeza que deseja excluir esta regional? Isso pode afetar missões vinculadas.',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('regionals').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir regional' });
          handleDatabaseError(error, OperationType.DELETE, `regionals/${id}`);
        }
      }
    });
  };

  const deleteSector = (id: string) => {
    setConfirmModal({
      title: 'Excluir Setor',
      message: 'Tem certeza que deseja excluir este setor? Isso pode afetar ações vinculadas.',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('sectors').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir setor' });
          handleDatabaseError(error, OperationType.DELETE, `sectors/${id}`);
        }
      }
    });
  };

  const deleteYear = (id: string) => {
    setConfirmModal({
      title: 'Excluir Ano',
      message: 'Tem certeza que deseja excluir este ano? Isso pode afetar metas vinculadas.',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('years').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir ano' });
          handleDatabaseError(error, OperationType.DELETE, `years/${id}`);
        }
      }
    });
  };

  const generateAccessCode = async (
    role: User['role'], 
    regionalId: string | null,
    missionId: string | null, 
    sectorId: string | null,
    maxUses: number
  ) => {
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    const newCode = {
      code,
      role,
      regional_id: regionalId,
      mission_id: missionId,
      sector_id: sectorId,
      max_uses: maxUses,
      current_uses: 0,
      created_at: new Date().toISOString()
    };

    try {
      const { error } = await supabase.from('access_codes').insert(newCode);
      if (error) throw error;
      setAlertModal({ title: 'Sucesso', message: `Código ${code} gerado com sucesso!` });
    } catch (error) {
      console.error('Error in generateAccessCode:', error);
      setAlertModal({ 
        title: 'Erro', 
        message: 'Falha ao gerar código de acesso. Verifique suas permissões.' 
      });
      handleDatabaseError(error, OperationType.CREATE, 'access_codes');
      throw error;
    }
  };

  const deleteAccessCode = (id: string) => {
    setConfirmModal({
      title: 'Excluir Código',
      message: 'Tem certeza que deseja excluir este código de acesso?',
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('access_codes').delete().eq('id', id);
          if (error) throw error;
          setAlertModal({ title: 'Sucesso', message: 'Código excluído com sucesso!' });
        } catch (error) {
          console.error('Error deleting access code:', error);
          setAlertModal({ title: 'Erro', message: 'Falha ao excluir código.' });
          handleDatabaseError(error, OperationType.DELETE, `access_codes/${id}`);
        }
      }
    });
  };

  // Renderização robusta de inicialização
  if (showSqlHelp) {
    return (
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-6 overflow-y-auto">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white rounded-[2.5rem] shadow-2xl max-w-2xl w-full p-8 md:p-12 relative"
        >
          <button onClick={() => setShowSqlHelp(false)} className="absolute top-6 right-6 p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-400" />
          </button>
          
          <div className="mb-8">
            <div className="w-12 h-12 bg-rose-100 rounded-2xl flex items-center justify-center mb-6">
              <Database className="w-6 h-6 text-rose-600" />
            </div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight mb-4">Resolvendo o Erro 403</h2>
            <div className="space-y-4 text-slate-600 font-medium text-sm leading-relaxed">
              <p>O erro <span className="text-rose-600 font-bold">403 (Forbidden)</span> no Supabase acontece por dois motivos principais:</p>
              <ol className="list-decimal list-inside space-y-2 ml-2">
                <li><span className="font-bold">Database Vazio:</span> As tabelas ainda não foram criadas no seu projeto.</li>
                <li><span className="font-bold">RLS Ativo:</span> O Supabase bloqueia o acesso por segurança até que você defina uma "Política de Acesso" (Policy).</li>
              </ol>
              
              <div className="bg-brand-50 p-6 rounded-3xl border border-brand-100 mt-6">
                <h4 className="text-brand-900 font-bold mb-3 flex items-center gap-2">
                  <Terminal className="w-4 h-4" />
                  Como Corrigir em 1 Minuto:
                </h4>
                <ul className="space-y-3 text-brand-800 text-xs">
                  <li>1. Abra o seu <a href={`https://supabase.com/dashboard/project/${getSupabaseProjectId()}/sql`} target="_blank" rel="noopener noreferrer" className="font-bold underline decoration-brand-300">Editor SQL do Supabase</a>.</li>
                  <li>2. Clique em <b>"New Query"</b>.</li>
                  <li>3. Abra o arquivo <span className="bg-white px-1.5 py-0.5 rounded border border-brand-200 font-mono">SUPABASE_SETUP.sql</span> que criei na raiz deste projeto.</li>
                  <li>4. Copie todo o conteúdo e cole no Editor SQL do Supabase.</li>
                  <li>5. Clique em <b>"Run"</b>.</li>
                </ul>
              </div>
              
              <p className="mt-6 text-[10px] text-slate-400 font-bold uppercase italic tracking-widest">
                Isso criará as tabelas e liberará o acesso para usuários autenticados.
              </p>
            </div>
          </div>
          
          <button 
            onClick={() => { setShowSqlHelp(false); window.location.reload(); }}
            className="w-full bg-brand-600 text-white py-4 rounded-2xl font-black shadow-lg hover:bg-brand-700 transition-all"
          >
            JÁ EXECUTEI O SQL, RECARREGAR APP
          </button>
        </motion.div>
      </div>
    );
  }

  if (window.name === 'google-login' && !userEmail) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
        <div className="bg-white p-10 rounded-[3rem] shadow-2xl space-y-8 border border-slate-100 max-w-sm w-full">
          <div className="w-16 h-16 border-4 border-slate-100 border-t-brand-600 rounded-full animate-spin mx-auto"></div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">Login Autorizado!</h2>
            <p className="text-slate-400 text-sm font-bold uppercase tracking-widest">Sincronizando com o app...</p>
          </div>
          
          <div className="pt-4 border-t border-slate-50">
            <button 
              onClick={() => {
                supabase.auth.getSession().then(({ data: { session } }) => {
                   if (session) {
                     const email = session.user.email?.toLowerCase().trim() || null;
                     setUserEmail(email);
                     setIsAuthReady(true);
                     fetchAllData();
                     
                     if (window.opener) {
                       window.opener.postMessage({ 
                         type: 'SUPABASE_SESSION_SYNC', 
                         session: { access_token: session.access_token, refresh_token: session.refresh_token } 
                       }, window.location.origin);
                       window.opener.postMessage({ type: 'SUPABASE_AUTH_SUCCESS' }, window.location.origin);
                     }
                   }
                });
              }}
              className="w-full bg-brand-600 text-white py-4 rounded-2xl font-black shadow-lg hover:bg-brand-700 transition-all active:scale-95"
            >
              INICIAR APP NESTA ABA
            </button>
            <p className="mt-4 text-[10px] text-slate-300 font-bold uppercase">Ou volte para a aba principal</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthReady && !userEmail) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-8">
        <div className="bg-white p-12 rounded-[3.5rem] shadow-2xl flex flex-col items-center border border-slate-100 max-w-sm w-full">
          <div className="w-16 h-16 border-4 border-slate-100 border-t-brand-600 rounded-full animate-spin"></div>
          <div className="mt-8 text-center space-y-3">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">Iniciando Sistema</h2>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest animate-pulse">Sincronizando PA Shalom...</p>
          </div>
          
          <div className="mt-12 w-full space-y-4">
            <button 
              onClick={() => setIsAuthReady(true)}
              className="w-full bg-brand-600 text-white py-4 rounded-2xl font-black shadow-lg hover:bg-brand-700 transition-all active:scale-95"
            >
              ENTRAR IMEDIATAMENTE
            </button>
            
            <button 
              onClick={() => {
                localStorage.clear();
                supabase.auth.signOut();
                window.location.reload();
              }}
              className="w-full bg-slate-100 text-slate-500 py-3 rounded-2xl font-bold hover:bg-slate-200 transition-all text-xs"
            >
              LIMPAR CACHE E REINICIAR (RECURSO DE SEGURANÇA)
            </button>

            <button 
              onClick={() => setShowDiagnostics(!showDiagnostics)}
              className="w-full text-slate-400 text-[10px] font-bold uppercase tracking-widest hover:text-brand-600 transition-colors"
            >
              {showDiagnostics ? 'Ocultar Diagnóstico' : 'Ver Diagnóstico de Conexão'}
            </button>

            {showDiagnostics && (
              <div className="p-4 bg-slate-900 rounded-2xl border border-slate-800 text-left font-mono text-[10px]">
                <p className="text-slate-500 mb-2 font-sans font-bold">Diagnóstico de Sistema:</p>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">URL Supabase:</span>
                    <span className={(import.meta.env.VITE_SUPABASE_URL || '').includes('placeholder') ? 'text-rose-500' : 'text-emerald-500'}>
                      {(import.meta.env.VITE_SUPABASE_URL || '').includes('placeholder') ? 'INDISPONÍVEL' : 'CONFIGURADO'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Chave Anon:</span>
                    <span className={(import.meta.env.VITE_SUPABASE_ANON_KEY || '').includes('placeholder') ? 'text-rose-500' : 'text-emerald-500'}>
                      {(import.meta.env.VITE_SUPABASE_ANON_KEY || '').includes('placeholder') ? 'INDISPONÍVEL' : 'CONFIGURADO'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Sessão Auth:</span>
                    <span className={userEmail ? 'text-emerald-500' : 'text-amber-500'}>
                      {userEmail ? 'AUTENTICADO' : 'ANÔNIMO'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Iframe:</span>
                    <span className="text-slate-300">{window.self !== window.top ? 'SIM' : 'NÃO'}</span>
                  </div>
                  {(import.meta.env.VITE_SUPABASE_URL || '').includes('placeholder') && (
                    <div className="mt-2 p-2 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-400 font-sans">
                      Erro: Você precisa configurar VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nos segredos do projeto.
                    </div>
                  )}
                </div>
              </div>
            )}
            
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
               <p className="text-[10px] font-black uppercase text-slate-300 mb-2">Logs de Inicialização:</p>
               <div className="space-y-1">
                 {bootLog.map((log, i) => (
                   <p key={i} className="text-[9px] font-mono text-slate-400 break-words">{log}</p>
                 ))}
               </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!userEmail || !isAuthorizedUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-[40rem] h-[40rem] bg-brand-100/30 rounded-full blur-[10rem] -mr-40 -mt-40 animate-pulse" />
        <div className="absolute bottom-0 left-0 w-[40rem] h-[40rem] bg-brand-100/30 rounded-full blur-[10rem] -ml-40 -mb-40 animate-pulse" />
        
        <motion.div 
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="bg-white/80 backdrop-blur-2xl p-10 md:p-12 rounded-[3rem] shadow-2xl w-full max-w-md border border-white relative z-10"
        >
          <div className="flex justify-center mb-6">
            <BrandLogo size={176} />
          </div>
          
          <div className="text-center mb-10">
            <h1 className="sr-only">PA Shalom</h1>
            <p className="text-slate-500 font-medium">Planejamento Estratégico 2026</p>
          </div>

          <div className="flex gap-4 p-1 bg-slate-100 rounded-2xl mb-8">
            <button 
              type="button"
              onClick={() => setIsSignUpMode(false)}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${!isSignUpMode ? 'bg-white shadow-sm text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Entrar
            </button>
            <button 
              type="button"
              onClick={() => setIsSignUpMode(true)}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${isSignUpMode ? 'bg-white shadow-sm text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Cadastrar
            </button>
          </div>

              {userEmail && !isAuthorizedUser ? (
                <div className="space-y-6">
                  <div className="bg-amber-50 p-6 rounded-3xl border border-amber-100 mb-6 text-center">
                    <div className="w-12 h-12 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                      <Lock className="w-6 h-6 text-amber-600" />
                    </div>
                    <h3 className="text-amber-900 font-bold mb-2">Aguardando Autorização</h3>
                    <p className="text-amber-700/80 text-xs font-medium leading-relaxed">
                      Sua conta (<span className="font-bold">{userEmail}</span>) ainda não foi autorizada por um administrador.<br/><br/>
                      Por favor, informe seu código de acesso abaixo para liberar seu painel agora mesmo.
                    </p>
                  </div>

                  <form onSubmit={handleRegisterWithCode} className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Código de Resgate / Autorização</label>
                      <div className="relative">
                        <input 
                          type="text" 
                          required
                          value={accessCodeInput}
                          onChange={(e) => setAccessCodeInput(e.target.value)}
                          className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-brand-500 outline-none transition-all font-medium text-slate-700 uppercase" 
                          placeholder="EX: ADMIN123" 
                        />
                        <Database className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                      </div>
                    </div>
                    
                    <button 
                      disabled={loading}
                      className="w-full bg-brand-600 text-white py-4 rounded-2xl font-bold hover:bg-brand-700 transition-all shadow-xl shadow-brand-100 disabled:opacity-50"
                    >
                      {loading ? 'Validando...' : 'Liberar meu Acesso'}
                    </button>
                  </form>

                  <div className="pt-6 border-t border-slate-100 flex flex-col gap-3">
                    <button 
                      type="button"
                      onClick={() => fetchAllData()}
                      className="text-brand-600 text-[10px] font-bold uppercase tracking-widest hover:underline"
                    >
                      🔄 Tentar Recarregar Dados Manualmente
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        supabase.auth.signOut();
                        setUserEmail(null);
                        localStorage.removeItem('supabase_last_email');
                      }} 
                      className="text-slate-400 text-[10px] font-bold uppercase tracking-widest hover:text-slate-600 transition-colors"
                    >
                      🚪 Sair e entrar com outra conta
                    </button>
                  </div>
                </div>
              ) : (
            <>
              <form onSubmit={isSignUpMode ? handleSignUp : handleLogin} className="space-y-5">
                {isSignUpMode && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Nome Completo</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        required 
                        value={registerName}
                        onChange={(e) => setRegisterName(e.target.value)}
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-brand-500 outline-none transition-all font-medium text-slate-700" 
                        placeholder="Nome Sobrenome" 
                      />
                      <UserIcon className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">E-mail Corporativo</label>
                  <div className="relative">
                    <input 
                      type="email" 
                      required 
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-brand-500 outline-none transition-all font-medium text-slate-700" 
                      placeholder="seuemail@gmail.com" 
                    />
                    <Mail className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Senha de Acesso</label>
                  <div className="relative">
                    <input 
                      type="password" 
                      required 
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-brand-500 outline-none transition-all font-medium text-slate-700" 
                      placeholder="••••••••" 
                    />
                    <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                  </div>
                </div>

                {isSignUpMode && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Código de Convite (Opcional)</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        value={accessCodeInput}
                        onChange={(e) => setAccessCodeInput(e.target.value)}
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-brand-500 outline-none transition-all font-medium text-slate-700 uppercase" 
                        placeholder="EX: CODE123" 
                      />
                      <Database className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                    </div>
                  </div>
                )}

                <button 
                  disabled={loading}
                  className="w-full bg-brand-600 text-white py-4 rounded-2xl font-bold hover:bg-brand-700 transition-all shadow-xl shadow-brand-100 mt-2 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? 'Processando...' : (isSignUpMode ? 'Criar Minha Conta' : 'Entrar no Sistema')}
                </button>
              </form>

              <div className="relative flex py-3 items-center">
                <div className="flex-grow border-t border-slate-100"></div>
                <span className="flex-shrink mx-4 text-slate-400 text-[10px] font-bold uppercase tracking-wider">ou</span>
                <div className="flex-grow border-t border-slate-100"></div>
              </div>

              <GoogleLogin onClick={handleGoogleLogin} disabled={loading} label={isSignUpMode ? 'Cadastrar com Google' : 'Entrar com Google'} />
            </>
          )}

          <button 
            type="button"
            onClick={() => setShowOAuthHelp(true)}
            className="mt-6 w-full text-slate-400 text-[10px] font-bold uppercase tracking-widest hover:text-brand-600 transition-colors flex items-center justify-center gap-2"
          >
            <Settings className="w-3 h-3" />
            Configurar Google (Ajuda)
          </button>

          <p className="mt-10 text-center text-slate-400 text-xs font-medium">
            Problemas com acesso? <a href="#" className="text-brand-600 font-bold hover:underline">Fale com o Admin</a>
          </p>
        </motion.div>

        {/* Alertas e Ajuda Globais (Duplicados para visibilidade no login) */}
        <AnimatePresence>
          {alertModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-blue-900/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-white p-6 rounded-3xl w-full max-w-sm space-y-4 shadow-2xl border border-blue-100"
              >
                <div className="text-center space-y-2">
                  <h3 className="text-xl font-black text-blue-900">{alertModal.title}</h3>
                  <p className="text-sm text-blue-600 font-medium leading-relaxed">{alertModal.message}</p>
                </div>
                <button 
                  onClick={() => setAlertModal(null)}
                  className="w-full bg-blue-600 text-white py-3 rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all"
                >
                  Entendido
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showOAuthHelp && (
            <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto">
              {/* O conteúdo do modal é o mesmo que o original no final do arquivo */}
              <motion.div 
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 50 }}
                className="bg-white p-8 rounded-[2.5rem] w-full max-w-2xl shadow-2xl relative my-8"
              >
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-3">
                    <div className="bg-brand-50 p-3 rounded-2xl text-brand-600">
                      <Settings className="w-6 h-6" />
                    </div>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Ajuda OAuth Google</h2>
                  </div>
                  <button onClick={() => setShowOAuthHelp(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400"><X className="w-6 h-6" /></button>
                </div>
                <div className="space-y-6">
                   <p className="text-sm font-medium text-slate-600">Siga os passos no Google Cloud para habilitar o login:</p>
                   {/* Versão simplificada aqui por brevidade */}
                   <div className="bg-slate-50 p-6 rounded-3xl space-y-4 border border-slate-100">
                      <h4 className="font-bold text-brand-600 uppercase text-xs">Passo Crítico: API do Google</h4>
                      <p className="text-xs text-slate-500 font-medium leading-relaxed">Verifique se você configurou as URIs de callback corretamente no Google Cloud Console e se o aplicativo está em modo "Publicado".</p>
                   </div>
                   <button onClick={() => setShowOAuthHelp(false)} className="w-full py-4 bg-brand-600 text-white rounded-2xl font-bold">Fechar Ajuda</button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-blue-50/20 text-blue-900 font-sans flex overflow-hidden">
          {/* Sidebar Desktop */}
          <motion.aside 
            initial={false}
            animate={{ width: isSidebarCollapsed ? 100 : 280 }}
            className="hidden lg:flex flex-col bg-brand-950 border-r border-brand-900 shadow-2xl shadow-brand-950/40 z-50 relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-brand-400/10 rounded-full blur-3xl -mr-16 -mt-16" />
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-brand-400/10 rounded-full blur-3xl -ml-16 -mb-16" />
        
        <div className={`p-8 mb-4 relative z-10 ${isSidebarCollapsed ? 'flex justify-center' : ''}`}>
          {isSidebarCollapsed ? (
            <LogoMenuButton src={PA_LOGO_ROUND} alt="PA Shalom" label="Expandir menu" expanded={false} onClick={() => setIsSidebarCollapsed(false)} />
          ) : (
            <div className="flex items-center gap-3">
              <LogoMenuButton src={PA_LOGO_ROUND} alt="PA Shalom" label="Recolher menu" expanded={true} onClick={() => setIsSidebarCollapsed(true)} />
              <div>
                <h1 className="text-xl font-display font-black text-white tracking-tight leading-none">PA SHALOM</h1>
                <p className="text-[9px] text-brand-300 font-bold uppercase tracking-widest mt-1">Planejamento Estratégico</p>
              </div>
            </div>
          )}
        </div>

          <nav className="flex-1 px-4 space-y-1.5 relative z-10 overflow-y-auto custom-scrollbar">
            <SidebarLink 
              icon={<LayoutDashboard className="w-5 h-5" />} 
              label="Dashboard" 
              active={currentView === 'dashboard'} 
              collapsed={isSidebarCollapsed}
              onClick={() => setCurrentView('dashboard')}
            />
            <SidebarLink 
              icon={<Columns className="w-5 h-5" />} 
              label="Quadro Kanban" 
              active={currentView === 'kanban'} 
              collapsed={isSidebarCollapsed}
              onClick={() => { setCurrentView('kanban'); setLastView('kanban'); }}
            />
            <SidebarLink 
              icon={<ListChecks className="w-5 h-5" />} 
              label="Minhas Tarefas" 
              active={currentView === 'daily'} 
              collapsed={isSidebarCollapsed}
              onClick={() => setCurrentView('daily')}
            />
            <SidebarLink 
              icon={<Layout className="w-5 h-5" />} 
              label="Planejamento" 
              active={currentView === 'planning'} 
              collapsed={isSidebarCollapsed}
              onClick={() => { setCurrentView('planning'); setLastView('planning'); }}
            />
            <SidebarLink 
              icon={<Calendar className="w-5 h-5" />} 
              label="Cronograma" 
              active={currentView === 'timeline'} 
              collapsed={isSidebarCollapsed}
              onClick={() => { setTimelineStatusFilter('all'); setTimelineMemberId(null); setCurrentView('timeline'); setLastView('timeline'); }}
            />
            {(isAdmin || isPrimaryAdmin || currentUser?.role === 'regional_coordinator') && (
              <SidebarLink 
                icon={<MapPin className="w-5 h-5" />} 
                label="Missões" 
                active={currentView === 'missions'} 
                collapsed={isSidebarCollapsed}
                onClick={() => setCurrentView('missions')}
              />
            )}
            {(isAdmin || isPrimaryAdmin || currentUser?.role === 'regional_coordinator' || currentUser?.role === 'mission_coordinator') && (
              <SidebarLink 
                icon={<Settings className="w-5 h-5" />} 
                label="Administração" 
                active={currentView === 'admin'} 
                collapsed={isSidebarCollapsed}
                onClick={() => setCurrentView('admin')}
              />
            )}
            <SidebarLink 
              icon={<UserIcon className="w-5 h-5" />} 
              label="Meu Perfil" 
              active={currentView === 'profile'} 
              collapsed={isSidebarCollapsed}
              onClick={() => setCurrentView('profile')}
            />
          </nav>

        <div className="p-6 border-t border-white/10 space-y-3 relative z-10">
          {isPrimaryAdmin && (
            <button 
              onClick={() => {
                if (window.confirm('ATENÇÃO: Isso apagará TODAS as informações do banco de dados (missões, metas, ações, tarefas, etc). Esta ação é irreversível. Deseja continuar?')) {
                  resetDatabase();
                }
              }}
              className={`w-full flex items-center gap-3 p-3 rounded-2xl text-sm font-bold text-rose-300 hover:bg-white/10 transition-all active:scale-95 ${isSidebarCollapsed ? 'justify-center' : ''}`}
              title="Limpar Sistema"
            >
              <Trash2 className="w-5 h-5" />
              {!isSidebarCollapsed && <span>Limpar Sistema</span>}
            </button>
          )}
          <button 
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="w-full flex items-center justify-center p-3 rounded-2xl text-brand-300 hover:bg-white/10 hover:text-white transition-all active:scale-95 group"
            title={isSidebarCollapsed ? "Expandir Menu" : "Recolher Menu"}
          >
            {isSidebarCollapsed ? <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" /> : <div className="flex items-center gap-2"><ArrowLeft className="w-4 h-4" /> <span className="text-xs font-bold">Recolher Menu</span></div>}
          </button>
          {isSidebarCollapsed ? <ThemeToggle variant="cycle" onDark /> : <ThemeToggle compact onDark />}
          <button 
            onClick={handleLogout}
            className={`w-full flex items-center gap-3 p-3 rounded-2xl text-sm font-bold text-rose-300 hover:bg-white/10 transition-all active:scale-95 ${isSidebarCollapsed ? 'justify-center' : ''}`}
          >
            <LogOut className="w-5 h-5" />
            {!isSidebarCollapsed && <span>Sair do Sistema</span>}
          </button>
        </div>
      </motion.aside>

      {/* Sidebar Mobile */}
      <AnimatePresence>
        {isSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-brand-950/60 backdrop-blur-sm z-[60] lg:hidden"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed left-0 top-0 bottom-0 w-72 bg-brand-950 shadow-2xl z-[70] p-6 flex flex-col lg:hidden"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <BrandMark size={40} />
                  <div>
                    <h1 className="text-xl font-black text-white tracking-tighter leading-none">PA SHALOM</h1>
                    <p className="text-[9px] text-brand-300 font-bold uppercase tracking-widest mt-1">Planejamento Estratégico</p>
                  </div>
                </div>
                <button onClick={() => setIsSidebarOpen(false)} className="p-2 hover:bg-white/10 rounded-xl text-brand-300">
                  <X className="w-6 h-6" />
                </button>
              </div>

          <nav className="space-y-2 flex-1">
            <SidebarLink 
              icon={<LayoutDashboard className="w-5 h-5" />} 
              label="Dashboard" 
              active={currentView === 'dashboard'} 
              onClick={() => { setCurrentView('dashboard'); setIsSidebarOpen(false); }}
            />
            <SidebarLink 
              icon={<Columns className="w-5 h-5" />} 
              label="Kanban" 
              active={currentView === 'kanban'} 
              onClick={() => { setCurrentView('kanban'); setLastView('kanban'); setIsSidebarOpen(false); }}
            />
            <SidebarLink 
              icon={<ListChecks className="w-5 h-5" />} 
              label="Minhas Tarefas" 
              active={currentView === 'daily'} 
              onClick={() => { setCurrentView('daily'); setIsSidebarOpen(false); }}
            />
            <SidebarLink 
              icon={<Layout className="w-5 h-5" />} 
              label="Planejamento" 
              active={currentView === 'planning'} 
              onClick={() => { setCurrentView('planning'); setLastView('planning'); setIsSidebarOpen(false); }}
            />
            <SidebarLink 
              icon={<Calendar className="w-5 h-5" />} 
              label="Acompanhamento" 
              active={currentView === 'timeline'} 
              onClick={() => { setTimelineStatusFilter('all'); setTimelineMemberId(null); setCurrentView('timeline'); setLastView('timeline'); setIsSidebarOpen(false); }}
            />
            <SidebarLink 
              icon={<UserIcon className="w-5 h-5" />} 
              label="Meu Perfil" 
              active={currentView === 'profile'} 
              onClick={() => { setCurrentView('profile'); setIsSidebarOpen(false); }}
            />
            {(isAdmin || isPrimaryAdmin || currentUser?.role === 'regional_coordinator') && (
              <SidebarLink 
                icon={<MapPin className="w-5 h-5" />} 
                label="Missões" 
                active={currentView === 'missions'} 
                onClick={() => { setCurrentView('missions'); setIsSidebarOpen(false); }}
              />
            )}
            {(isAdmin || isPrimaryAdmin || currentUser?.role === 'regional_coordinator' || currentUser?.role === 'mission_coordinator') && (
              <SidebarLink 
                icon={<Settings className="w-5 h-5" />} 
                label="Administração" 
                active={currentView === 'admin'} 
                onClick={() => { setCurrentView('admin'); setIsSidebarOpen(false); }}
              />
            )}
          </nav>

              <div className="pt-6 border-t border-white/10">
                <button 
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold text-rose-300 hover:bg-white/10 transition-all"
                >
                  <Lock className="w-5 h-5" />
                  Sair
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-100 flex-shrink-0 z-40 sticky top-0">
          <div className="max-w-7xl mx-auto px-4 md:px-8 h-20 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="lg:hidden">
                <LogoMenuButton src={PA_LOGO_ROUND} alt="PA Shalom" onClick={() => setIsSidebarOpen(true)} expanded={isSidebarOpen} />
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight">
                    {currentView === 'kanban' ? 'Quadro Kanban' : 
                     currentView === 'daily' ? 'Minhas Tarefas' : 
                     currentView === 'planning' ? 'Planejamento Estratégico' : 
                     currentView === 'timeline' ? 'Cronograma de Ações' : 
                     currentView === 'missions' ? 'Gestão de Missões' : 
                     currentView === 'admin' ? 'Painel Administrativo' : 
                     currentView === 'action-details' ? 'Detalhes da Ação' : 
                     currentView === 'profile' ? 'Meu Perfil' : 
                     currentView === 'new-mission' ? 'Nova Missão' :
                     currentView === 'edit-mission' ? 'Editar Missão' :
                     currentView === 'new-regional' ? 'Nova Regional' :
                     currentView === 'edit-regional' ? 'Editar Regional' :
                     currentView === 'new-goal' ? 'Nova Meta' :
                     currentView === 'edit-goal' ? 'Editar Meta' :
                     currentView === 'new-action' ? 'Nova Ação' :
                     currentView === 'edit-action' ? 'Editar Ação' :
                     'Dashboard'}
                  </h2>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-0.5 hidden md:block">
                    {formatDateForDisplay(new Date().toISOString())}
                  </p>
                </div>
              </div>
            </div>

            {/* Desktop Tabs Navigation */}
            <div className="hidden lg:flex items-center bg-slate-100/50 p-1.5 rounded-2xl border border-slate-200/60 ml-8">
              <button 
                onClick={() => setCurrentView('dashboard')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${currentView === 'dashboard' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <LayoutDashboard className="w-4 h-4" />
                Dashboard
              </button>
              <button 
                onClick={() => setCurrentView('kanban')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${currentView === 'kanban' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <Columns className="w-4 h-4" />
                Kanban
              </button>
              <button 
                onClick={() => setCurrentView('planning')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${currentView === 'planning' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <Layout className="w-4 h-4" />
                Planejamento
              </button>
            </div>
            
            <div className="flex items-center gap-3 md:gap-6">
              <button 
                onClick={exportToExcel}
                className="hidden md:flex items-center gap-2 bg-emerald-50 text-emerald-700 px-4 py-2 rounded-xl text-xs font-bold border border-emerald-100 hover:bg-emerald-100 transition-all active:scale-95 shadow-sm"
                title="Exportar para Excel"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Exportar</span>
              </button>

              <div className="relative">
                <button 
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="p-3 bg-slate-50 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-2xl transition-all relative active:scale-95 group"
                >
                  <Bell className="w-6 h-6" />
                  {notifications.filter(n => !n.read).length > 0 && (
                    <span className="absolute top-2.5 right-2.5 w-3 h-3 bg-rose-500 rounded-full border-2 border-white shadow-sm animate-pulse" />
                  )}
                </button>
                
                <AnimatePresence>
                  {showNotifications && (
                    <>
                      <div className="fixed inset-0 z-[90]" onClick={() => setShowNotifications(false)} />
                      <motion.div 
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 mt-3 w-72 sm:w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-[100] origin-top-right"
                      >
                        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                          <h4 className="font-display font-bold text-sm text-slate-900">Notificações</h4>
                          <button onClick={() => setShowNotifications(false)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
                        </div>
                        {typeof Notification !== 'undefined' && (
                          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-800">Notificações no aparelho</p>
                              <p className="text-[11px] text-slate-500 leading-snug">
                                {notificationPermission === 'granted'
                                  ? (pushStatus === null
                                      ? 'Ativando...'
                                      : pushStatus.ok
                                        ? 'Ativadas neste aparelho.'
                                        : `Permitidas, mas este aparelho não foi inscrito: ${pushStatus.reason}`)
                                  : notificationPermission === 'denied'
                                    ? 'Bloqueadas. Libere nas configurações do navegador.'
                                    : 'Receba os avisos mesmo com o app fechado.'}
                              </p>
                            </div>
                            {notificationPermission !== 'granted' && (
                              <button
                                onClick={requestNotificationPermission}
                                className="shrink-0 px-3 py-2 bg-brand-600 text-white text-[10px] font-bold uppercase tracking-wider rounded-xl hover:bg-brand-700 transition-colors"
                              >
                                Ativar no Dispositivo
                              </button>
                            )}
                          </div>
                        )}
                        <div className="max-h-96 overflow-y-auto custom-scrollbar">
                          {notifications.length === 0 ? (
                            <div className="p-8 text-center text-slate-400 text-sm font-medium">Nenhuma notificação</div>
                          ) : (
                            notifications.map(n => (
                              <div 
                                key={n.id} 
                                onClick={() => openNotification(n)}
                                className={`p-4 border-b border-slate-50 cursor-pointer transition-all hover:bg-slate-50 ${n.read ? 'opacity-60' : 'bg-brand-50/30'}`}
                              >
                                <p className="text-sm text-slate-800 mb-1 font-medium leading-snug">{n.message}</p>
                                <span className="text-[10px] text-slate-400 font-bold">{new Date(n.created_at).toLocaleString('pt-BR')}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>

              <div 
                onClick={() => setCurrentView('profile')}
                className="w-8 h-8 md:w-10 md:h-10 bg-blue-100 rounded-full flex items-center justify-center text-blue-700 font-bold text-xs cursor-pointer hover:bg-blue-200 transition-colors border-2 border-white shadow-sm overflow-hidden"
              >
                {currentUser?.avatar ? (
                  <img src={currentUser.avatar} alt={currentUser.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  (currentUser?.name || userEmail || 'U').substring(0, 2).toUpperCase()
                )}
              </div>
            </div>
          </div>
        </header>

        {connectionError && (
          <div className="bg-amber-50 border-b border-amber-100 px-4 py-2 flex items-center justify-center gap-3 animate-in fade-in slide-in-from-top-2 duration-300 z-30">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <p className="text-xs font-medium text-amber-800">{connectionError}</p>
            <button 
              onClick={() => fetchAllData()} 
              className="px-2 py-1 bg-white border border-amber-200 rounded-lg text-[10px] font-bold text-amber-900 hover:bg-amber-100 transition-colors shadow-sm"
            >
              Recarregar
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-blue-50/10 p-4 md:p-8">
          <div className="max-w-7xl w-full min-w-0 mx-auto">
            {currentView === 'daily' && (
              <DailyTasksView
                tasks={tasks}
                users={users}
                currentUser={currentUser}
                isAdmin={isAdmin || isPrimaryAdmin}
                canManageUser={canManageUser}
                onRefresh={fetchAllData}
                focusTaskId={focusDailyTaskId}
                taskScope={taskScope}
              />
            )}

            {currentView === 'kanban' && (
              <>
              <FlowFilterBar filter={flowFilter} onChange={setFlowFilter} members={users.map(u => ({ id: u.id, name: u.name }))} meId={currentUser?.id} sectors={flowSectorOptions} />
              <KanbanView 
                actions={filterFlowActions(filteredActions, dashboardTasks, flowFilter, flowSectorIds)} 
                tasks={filterFlowTasks(dashboardTasks, flowFilter, actions, flowSectorIds)}
                currentUser={currentUser} 
                isAdmin={isAdmin} 
                onActionClick={(id) => { setSelectedActionId(id); setCurrentView('action-details'); }}
                onTaskClick={(task) => { 
                  setSelectedActionId(task.action_id);
                  setCurrentView('action-details');
                }}
                sectors={sectors}
                missions={missions}
                onToggleActionStatus={updateActionStatus}
                onToggleTaskStatus={updateTaskStatus}
                globalMissionId={globalMissionId}
                setGlobalMissionId={setGlobalMissionId}
                globalSectorId={globalSectorId}
                setGlobalSectorId={setGlobalSectorId}
                globalRegionalId={globalRegionalId}
                setGlobalRegionalId={setGlobalRegionalId}
                regionals={regionals}
                searchTerm={actionSearch}
                setSearchTerm={setActionSearch}
                viewType={kanbanViewType}
                setViewType={setKanbanViewType}
              />
              </>
            )}

            {currentView === 'timeline' && (
              <>
              {timelineMemberId && (
                <div className="mb-4 flex items-center justify-between gap-3 bg-brand-50 border border-brand-100 rounded-2xl px-4 py-3">
                  <span className="text-sm font-bold text-brand-700 truncate">Filtrado por membro: {users.find(u => u.id === timelineMemberId)?.name || '—'}</span>
                  <button type="button" onClick={() => setTimelineMemberId(null)} className="shrink-0 px-3 py-1.5 bg-white text-brand-600 rounded-lg text-[10px] font-black uppercase tracking-widest border border-brand-100">Limpar filtro</button>
                </div>
              )}
              <FlowFilterBar filter={flowFilter} onChange={setFlowFilter} members={users.map(u => ({ id: u.id, name: u.name }))} meId={currentUser?.id} sectors={flowSectorOptions} />
              <TimelineView 
                actions={filterFlowActions(timelineMemberId ? actions.filter(a => a.responsible_id === timelineMemberId || tasks.some(t => t.action_id === a.id && t.responsible_id === timelineMemberId)) : actions, tasks, flowFilter, flowSectorIds)}
                tasks={filterFlowTasks(timelineMemberId ? tasks.filter(t => t.responsible_id === timelineMemberId) : tasks, flowFilter, actions, flowSectorIds)}
                viewType={timelineViewType}
                setViewType={setTimelineViewType}
                onActionClick={(id) => { 
                  setSelectedActionId(id);
                  setCurrentView('action-details');
                }}
                onTaskClick={(task) => {
                  setSelectedActionId(task.action_id);
                  setCurrentView('action-details');
                }}
                missions={missions}
                sectors={sectors}
                globalMissionId={globalMissionId}
                setGlobalMissionId={setGlobalMissionId}
                globalSectorId={globalSectorId}
                setGlobalSectorId={setGlobalSectorId}
                globalRegionalId={globalRegionalId}
                setGlobalRegionalId={setGlobalRegionalId}
                regionals={regionals}
                isAdmin={isAdmin}
                currentUser={currentUser}
                statusFilter={timelineStatusFilter}
                setStatusFilter={setTimelineStatusFilter}
                mySubSectorIds={mySubSectorIds}
                onOpenDailyTask={(id) => { setFocusDailyTaskId(id); setCurrentView('daily'); }}
              />
              </>
            )}

            {currentView === 'action-details' && (
              <ActionDetailsView 
                action={selectedActionId ? {
                  ...actions.find(a => a.id === selectedActionId)!,
                  tasks: tasks.filter(t => t.action_id === selectedActionId)
                } : undefined} 
                onBack={() => { setFocusActionTaskId(null); setCurrentView(lastView); }}
                isAdmin={isAdmin}
                currentUser={currentUser}
                onToggleTaskStatus={toggleTaskStatus}
                onEditTask={(task) => { 
                  setModalMissionId(actions.find(a => a.id === selectedActionId)?.mission_id || null); 
                  setEditingTask(task);
                  setModalChecklist(Array.isArray(task.checklist) ? [...task.checklist] : []);
                }}
                onDeleteTask={deleteTask}
                onAddTask={() => { setModalMissionId(actions.find(a => a.id === selectedActionId)?.mission_id || null); setIsAddingTask(selectedActionId!); setModalChecklist([]); }}
                onEditAction={(action) => { setEditingAction(action); setCurrentView('edit-action'); }}
                onToggleActionStatus={toggleActionStatus}
                onAddToCalendar={addToGoogleCalendar}
                isAddingToCalendar={isAddingToCalendar}
                canManageAction={canManageAction}
                canManageTask={canManageTask}
                handleDatabaseError={handleDatabaseError}
                missions={missions}
                focusTaskId={focusActionTaskId}
              />
            )}

            {currentView === 'missions' && (
              <MissionsView 
                missions={missions}
                regionals={regionals}
                activeTab={missionsActiveTab}
                onTabChange={setMissionsActiveTab}
                onAddMission={() => setCurrentView('new-mission')}
                onEditMission={(m) => { setEditingMission(m); setCurrentView('edit-mission'); }}
                onDeleteMission={deleteMission}
                onAddRegional={() => setCurrentView('new-regional')}
                onEditRegional={(r) => { setEditingRegional(r); setCurrentView('edit-regional'); }}
                onDeleteRegional={deleteRegional}
                onMissionSelect={(id) => { 
                  setGlobalMissionId(id); 
                  setGlobalRegionalId(null);
                  setCurrentView('planning'); 
                }}
                onRegionalSelect={(id) => { 
                  setGlobalRegionalId(id); 
                  setGlobalMissionId(null);
                  setCurrentView('planning'); 
                }}
                isAdmin={isAdmin}
                currentUser={currentUser}
              />
            )}

            {currentView === 'admin' && (isAdmin || isPrimaryAdmin || isRegionalCoordinator || isMissionCoordinator) && (
              <AdminView 
                users={users.filter(u => canManageUser(u))} 
                missions={missions.filter(m => canManageMission(m.id))}
                regionals={regionals.filter(r => isAdmin || isPrimaryAdmin || (isRegionalCoordinator && r.id === currentUser?.regional_id))}
                actions={actions.filter(a => canManageAction(a))}
                sectors={sectors}
                years={years}
                accessCodes={accessCodes}
                onAddUser={() => setIsAddingUser(true)} 
                onCreateFromWop={(m) => {
                  setWopPrefill({ name: m.name, email: m.email, mission_id: m.pa_mission_id });
                  setModalUserRole('user');
                  setIsAddingUser(true);
                }}
                onEditUser={(user) => {
                  setEditingUser(user);
                  setModalUserRole(user.role || 'user');
                }}
                onDeleteUser={(id) => {
                  setConfirmModal({
                    title: 'Excluir Usuário',
                    message: 'Tem certeza que deseja excluir este usuário? Esta ação removerá o acesso permanentemente e permitirá recriar o usuário com o mesmo e-mail.',
                    onConfirm: async () => {
                      try {
                        const { data: { session } } = await supabase.auth.getSession();
                        const response = await fetch(`/api/admin/users/${id}`, {
                          method: 'DELETE',
                          headers: {
                            'Authorization': `Bearer ${session?.access_token}`
                          }
                        });
                        
                        if (!response.ok) {
                          const errData = await response.json();
                          throw new Error(errData.error || 'Erro ao excluir usuário via API');
                        }
                        
                        setAlertModal({ title: 'Sucesso', message: 'Usuário excluído com sucesso!' });
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Falha ao excluir usuário' });
                        handleDatabaseError(error, OperationType.DELETE, `users/${id}`);
                      }
                    }
                  });
                }}
                onChangePassword={(user) => {
                  setPasswordModalTargetUser(user);
                  setIsChangingPassword(true);
                  setNewPasswordValue("");
                }}
                onAddSector={() => setIsAddingSector(true)}
                onEditSector={(sector) => setEditingSector(sector)}
                onDeleteSector={(id) => {
                  setConfirmModal({
                    title: 'Excluir Setor',
                    message: 'Tem certeza que deseja excluir este setor? Isso pode afetar ações vinculadas.',
                    onConfirm: async () => {
                      try {
                        const { error } = await supabase.from('sectors').delete().eq('id', id);
                        if (error) throw error;
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: 'Falha ao excluir setor' });
                        handleDatabaseError(error, OperationType.DELETE, `sectors/${id}`);
                      }
                    }
                  });
                }}
                onAddYear={() => setIsAddingYear(true)}
                onEditYear={(year) => setEditingYear(year)}
                onDeleteYear={(id) => {
                  setConfirmModal({
                    title: 'Excluir Ano',
                    message: 'Tem certeza que deseja excluir este ano? Isso pode afetar metas vinculadas.',
                    onConfirm: async () => {
                      try {
                        const { error } = await supabase.from('years').delete().eq('id', id);
                        if (error) throw error;
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: 'Falha ao excluir ano' });
                        handleDatabaseError(error, OperationType.DELETE, `years/${id}`);
                      }
                    }
                  });
                }}
                onAddRegional={() => setIsAddingRegional(true)}
                onEditRegional={setEditingRegional}
                onDeleteRegional={(id) => {
                  setConfirmModal({
                    title: 'Excluir Regional',
                    message: 'Tem certeza que deseja excluir esta regional?',
                    onConfirm: async () => {
                      try {
                        const { error } = await supabase.from('regionals').delete().eq('id', id);
                        if (error) throw error;
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: 'Falha ao excluir regional' });
                      }
                    }
                  });
                }}
                onAddMission={() => setIsAddingMission(true)}
                onEditMission={setEditingMission}
                onDeleteMission={(id) => {
                  setConfirmModal({
                    title: 'Excluir Missão',
                    message: 'Tem certeza que deseja excluir esta missão?',
                    onConfirm: async () => {
                      try {
                        const { error } = await supabase.from('missions').delete().eq('id', id);
                        if (error) throw error;
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: 'Falha ao excluir missão' });
                      }
                    }
                  });
                }}
                onGenerateCode={async (role, regionalId, missionId, sectorId, maxUses, wop) => {
                  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                  let code = '';
                  for (let i = 0; i < 6; i++) {
                    code += characters.charAt(Math.floor(Math.random() * characters.length));
                  }
                  try {
                    const { error } = await supabase.from('access_codes').insert({
                      code, role, regional_id: regionalId, mission_id: missionId, sector_id: sectorId, max_uses: maxUses
                    });
                    if (error) throw error;
                    if (!wop) {
                      setAlertModal({ title: 'Sucesso', message: `Código ${code} gerado!` });
                      return;
                    }
                    // Pede ao Wop a autorização do cargo na estrutura. O código já existe no PA; se o envio falhar, dá para reenviar.
                    const { data: created } = await supabase.from('access_codes').select('id').eq('code', code).maybeSingle();
                    if (!created?.id) {
                      setAlertModal({ title: 'Código gerado', message: `Código ${code} gerado, mas não foi possível enviá-lo ao Wop agora. Use "Reenviar ao Wop" na lista.` });
                      return;
                    }
                    const r = await solicitarConviteWop(created.id, wop.estruturaId, wop.slug);
                    setAlertModal(r.ok
                      ? { title: 'Sucesso', message: `Código ${code} gerado e enviado ao Wop. Ele só vale para o cargo depois que o Wop autorizar.` }
                      : { title: 'Código gerado', message: `Código ${code} gerado, mas o Wop não recebeu o pedido: ${r.body?.error || 'erro desconhecido'}. Use "Reenviar ao Wop" na lista.` });
                    const { data: fresh } = await supabase.from('access_codes').select('*');
                    if (fresh) setAccessCodes(fresh as any);
                  } catch (error) {
                    setAlertModal({ title: 'Erro', message: 'Falha ao gerar código' });
                  }
                }}
                onCodesRefreshed={(c) => setAccessCodes(c)}
                onDeleteCode={async (id) => {
                  try {
                    const { error } = await supabase.from('access_codes').delete().eq('id', id);
                    if (error) throw error;
                  } catch (error) {
                    setAlertModal({ title: 'Erro', message: 'Falha ao excluir código' });
                  }
                }}
                handleDatabaseError={handleDatabaseError}
                onResetDatabase={resetDatabase}
                onCleanupDuplicates={handleRegionalToMissionSync}
                isPrimaryAdmin={isPrimaryAdmin}
                isAdmin={isAdmin}
                currentUser={currentUser}
              />
            )}

            {currentView === 'admin' && !isAdmin && !isRegionalCoordinator && !isMissionCoordinator && (
              <div className="flex flex-col items-center justify-center py-20 text-blue-400">
                <Lock className="w-12 h-12 mb-4 opacity-20" />
                <p className="font-bold">Acesso restrito a administradores.</p>
                <button onClick={() => setCurrentView('planning')} className="mt-4 text-blue-600 font-bold hover:underline">Voltar para Planejamento</button>
              </div>
            )}

            {currentView === 'dashboard' && (
          <DashboardView 
            actions={dashboardData.actions}
            tasks={dashboardTasks}
            goals={dashboardData.goals}
            missions={dashboardData.missions}
            regionals={regionals}
            onEditGoal={(goal) => { setEditingGoal(goal); setCurrentView('edit-goal'); }}
            isAdmin={isAdmin}
            isPrimaryAdmin={isPrimaryAdmin}
            currentUser={currentUser}
            viewType={dashboardViewType}
            setViewType={setDashboardViewType}
            allTasks={tasks}
            users={users}
            years={years}
            taskScope={taskScope}
            onOpenDailyTask={(id) => { setFocusDailyTaskId(id); setCurrentView('daily'); }}
            onOpenAction={(id) => { setSelectedActionId(id); setFocusActionTaskId(null); setCurrentView('action-details'); }}
            onOpenTimeline={(f, sc) => {
              setTimelineViewType('tasks');
              setTimelineStatusFilter(f);
              setGlobalRegionalId(sc.regionalId === 'all' ? null : sc.regionalId);
              setGlobalMissionId(sc.missionId === 'all' ? null : sc.missionId);
              setGlobalSectorId(null);
              setTimelineMemberId(null);
              setLastView('timeline');
              setCurrentView('timeline');
            }}
            onOpenMember={(id) => {
              setTimelineViewType('tasks');
              setTimelineStatusFilter('all');
              setGlobalRegionalId(null);
              setGlobalMissionId(null);
              setGlobalSectorId(null);
              setTimelineMemberId(id);
              setLastView('timeline');
              setCurrentView('timeline');
            }}
          />
        )}
        {currentView === 'planning' && (
              <PlanningView 
                selectedGoal={selectedGoal}
                goals={filteredGoals}
                isAdmin={isAdmin}
                currentUser={currentUser}
                onEditGoal={(goal) => {
                  setEditingGoal(goal);
                  setCurrentView('edit-goal');
                }}
                onDeleteGoal={(id) => {
                  setConfirmModal({
                    title: 'Excluir Meta',
                    message: 'Tem certeza que deseja excluir esta meta?',
                    onConfirm: async () => {
                      try {
                        const { error } = await supabase.from('goals').delete().eq('id', id);
                        if (error) throw error;
                        setSelectedGoal(null);
                      } catch (error) {
                        setAlertModal({ title: 'Erro', message: 'Falha ao excluir meta' });
                        handleDatabaseError(error, OperationType.DELETE, `goals/${id}`);
                      }
                    }
                  });
                }}
                actionSearch={actionSearch}
                setActionSearch={setActionSearch}
                selectedMission={selectedMission}
                setSelectedMission={setSelectedMission}
                setSelectedGoal={setSelectedGoal}
                selectedSector={selectedSector}
                setSelectedSector={setSelectedSector}
                selectedYear={selectedYear}
                setSelectedYear={setSelectedYear}
                missions={manageableMissions.length > 0 && !isAdmin ? manageableMissions : missions}
                filteredGoals={filteredGoals}
                filteredSectors={filteredSectors}
                years={years}
                onAddGoal={() => {
                  setModalMissionId(selectedMission || (isAdmin ? null : currentUser?.mission_id) || null);
                  setCurrentView('new-goal');
                }}
                onAddAction={() => {
                  setModalSectorId(isSectorCoordinator ? (currentUser?.sector_id || null) : (selectedSector || null));
                  setModalResponsibleId(null);
                  const missionId = (selectedMission && selectedMission !== 'all') ? selectedMission : (isAdmin || isPrimaryAdmin ? null : currentUser?.mission_id);
                  setModalMissionId(missionId || null);
                  setModalGoalId(selectedGoal || null);
                  setCurrentView('new-action');
                }}
                filteredActions={filteredActions}
                onActionClick={(id) => { setSelectedActionId(id); setCurrentView('action-details'); }}
                toggleActionStatus={toggleActionStatus}
                onEditAction={setEditingAction}
                onDeleteAction={deleteAction}
                expandedAction={expandedAction}
                setExpandedAction={setExpandedAction}
                onAddTask={(id) => { setModalMissionId(null); setIsAddingTask(id); setModalChecklist([]); }}
                onEditTask={(task) => {
                  setEditingTask(task);
                  setModalChecklist(Array.isArray(task.checklist) ? [...task.checklist] : []);
                }}
                onDeleteTask={deleteTask}
                toggleTaskStatus={toggleTaskStatus}
                setModalMissionId={setModalMissionId}
                setModalSectorId={setModalSectorId}
                setModalGoalId={setModalGoalId}
                canManageMission={canManageMission}
                canManageGoal={canManageGoal}
                canManageSector={canManageSector}
                canManageAction={canManageAction}
                canManageTask={canManageTask}
                globalMissionId={globalMissionId}
                setGlobalMissionId={setGlobalMissionId}
                globalSectorId={globalSectorId}
                setGlobalSectorId={setGlobalSectorId}
                globalRegionalId={globalRegionalId}
                setGlobalRegionalId={setGlobalRegionalId}
                regionals={manageableRegionals.length > 0 && !isAdmin ? manageableRegionals : regionals}
              />
            )}

            {currentView === 'new-goal' && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900">Nova Meta Estratégica</h2>
                      <p className="text-slate-500 text-sm font-medium">Preencha os dados para criar uma nova meta.</p>
                    </div>
                    <button onClick={() => setCurrentView('planning')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>

                  <form onSubmit={handleAddGoal} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Título da Meta</label>
                      <input name="title" required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: Aumentar engajamento missionário" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Descrição Detalhada</label>
                      <textarea name="description" rows={4} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all resize-none" placeholder="Descreva o objetivo e impacto desta meta..." />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Valor Base (Atual)</label>
                        <input name="base_value" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: 50%" />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Progresso Atual (Frequência/Número)</label>
                        <input name="current_value" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: 55" />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Valor Alvo (KPI)</label>
                      <input name="target_value" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: 100%" />
                    </div>

                    {(isAdmin || isRegionalCoordinator || isMissionCoordinator) && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between ml-1">
                          <label className="text-xs font-black uppercase tracking-widest text-slate-400">Missão / Cidade</label>
                          <label className="flex items-center gap-2 cursor-pointer group">
                            <div className={`w-10 h-5 rounded-full transition-all relative ${isMultiMission ? 'bg-brand-500' : 'bg-slate-200'}`}>
                              <input 
                                type="checkbox" 
                                className="hidden" 
                                checked={isMultiMission}
                                onChange={(e) => setIsMultiMission(e.target.checked)}
                              />
                              <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${isMultiMission ? 'right-1' : 'left-1'}`}  />
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 group-hover:text-brand-600 transition-colors">Várias Missões</span>
                          </label>
                        </div>

                        {!isMultiMission ? (
                          <div className="relative group">
                            <select 
                              name="mission_id" 
                              value={modalMissionId || globalMissionId || selectedMission || currentUser?.mission_id || ''} 
                              onChange={(e) => setModalMissionId(e.target.value || null)}
                              required={!isMultiMission}
                              className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer"
                            >
                              <option value="">Selecione a missão</option>
                              {missions
                                .filter(m => isAdmin || (isRegionalCoordinator && m.regional_id === currentUser?.regional_id) || (isMissionCoordinator && m.id === currentUser?.mission_id))
                                .sort((a,b) => a.name.localeCompare(b.name))
                                .map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </select>
                            <ChevronDown className="absolute right-6 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none group-hover:text-brand-500 transition-colors" />
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-4 bg-slate-50 rounded-2xl border border-slate-100">
                              {missions
                                .filter(m => isAdmin || (isRegionalCoordinator && m.regional_id === currentUser?.regional_id) || (isMissionCoordinator && m.id === currentUser?.mission_id))
                                .sort((a,b) => a.name.localeCompare(b.name))
                                .map(m => (
                                <label key={m.id} className="flex items-center gap-3 p-3 bg-white rounded-xl border border-transparent hover:border-brand-100 transition-all cursor-pointer group">
                                  <input 
                                    type="checkbox" 
                                    className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                                    checked={selectedMissionIds.includes(m.id)}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedMissionIds([...selectedMissionIds, m.id]);
                                      } else {
                                        setSelectedMissionIds(selectedMissionIds.filter(id => id !== m.id));
                                      }
                                    }}
                                  />
                                  <span className="text-xs font-bold text-slate-600 group-hover:text-brand-600 transition-colors uppercase tracking-tight">{m.name}</span>
                                </label>
                              ))}
                            </div>
                            <div className="flex gap-4">
                              <button 
                                type="button"
                                onClick={() => {
                                  const allIds = missions.map(m => m.id);
                                  setSelectedMissionIds(allIds);
                                }}
                                className="text-[10px] font-black uppercase tracking-widest text-brand-600 hover:text-brand-700 transition-colors"
                              >
                                Selecionar Todas
                              </button>
                              <button 
                                type="button"
                                onClick={() => setSelectedMissionIds([])}
                                className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-rose-500 transition-colors ml-auto"
                              >
                                Limpar Seleção
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {regionals.map(reg => (
                                <button 
                                  key={reg.id}
                                  type="button"
                                  onClick={() => {
                                    const regMissionIds = missions.filter(m => m.regional_id === reg.id).map(m => m.id);
                                    setSelectedMissionIds(Array.from(new Set([...selectedMissionIds, ...regMissionIds])));
                                  }}
                                  className="px-3 py-1.5 bg-brand-50 text-brand-600 rounded-lg text-[9px] font-bold uppercase tracking-wider hover:bg-brand-100 transition-colors border border-brand-100/50"
                                >
                                  + {reg.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Responsável</label>
                        <select name="responsible_id" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione o responsável</option>
                          {users.filter(u => isEligibleResponsible(u, modalMissionId || globalMissionId)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Ano do Planejamento</label>
                        <select name="year_id" defaultValue={selectedYear || ''} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione o ano</option>
                          {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Criar Meta'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('planning')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'new-action' && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Nova Ação Estratégica</h2>
                      <p className="text-slate-500 text-sm font-medium">Preencha os dados para criar uma nova ação.</p>
                    </div>
                    <button onClick={() => setCurrentView('planning')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>

                  <form onSubmit={handleAddAction} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Título da Ação</label>
                      <input name="title" required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: Campanha de Evangelização 2024" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Descrição</label>
                      <textarea name="description" rows={4} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all resize-none" placeholder="Descreva os objetivos e detalhes desta ação..." />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Setor</label>
                        <SearchableSelect 
                          options={sectors
                            .filter(s => !isSectorCoordinator || subordinateSectorIds(currentUser as any, sectors as any, wopArvore.nos, wopArvore.pais).has(String(s.id)))
                            .map(s => ({ id: String(s.id), name: s.name }))
                          } 
                          value={modalSectorId ? String(modalSectorId) : null} 
                          onChange={setModalSectorId} 
                          placeholder="Selecione o Setor"
                        />
                        <input type="hidden" name="sector_id" value={modalSectorId || ''} required />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Ano</label>
                        <select name="year_id" defaultValue={selectedYear || ''} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione o ano</option>
                          {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Prazo Final</label>
                        <input name="due_date" type="date" required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all" />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Custo Estimado (R$)</label>
                        <input name="cost" type="number" step="0.01" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="0.00" />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Responsável</label>
                        <SearchableSelect 
                          options={users
                            .filter(u => {
                              if (isAdmin) return isEligibleResponsible(u, modalMissionId || globalMissionId);
                              if (isSectorCoordinator) return String(u.mission_id) === String(currentUser?.mission_id) && mySubSectorIds.has(String(u.sector_id));
                              return isEligibleResponsible(u, modalMissionId || globalMissionId);
                            })
                            .map(u => ({ id: String(u.id), name: u.name }))
                          }
                          value={modalResponsibleId ? String(modalResponsibleId) : null}
                          onChange={setModalResponsibleId}
                          placeholder="Selecione o Responsável"
                        />
                        <input type="hidden" name="responsible_id" value={modalResponsibleId || ''} required />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Vincular a Meta</label>
                      <select 
                        name="goal_id" 
                        value={modalGoalId || ''} 
                        onChange={(e) => {
                          const val = e.target.value || null;
                          setModalGoalId(val);
                          if (val) {
                            const goal = goals.find(g => g.id === val);
                            if (goal?.mission_id) setModalMissionId(goal.mission_id);
                          }
                        }}
                        className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer"
                      >
                        <option value="">Nenhuma meta</option>
                        {goals.filter(g => isAdmin || !(modalMissionId || globalMissionId) || g.mission_id === (modalMissionId || globalMissionId)).map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
                      </select>
                    </div>

                    {!isAdmin && !isRegionalCoordinator && (
                      <input type="hidden" name="mission_id" value={modalMissionId || globalMissionId || currentUser?.mission_id || ''} />
                    )}

                    {(isAdmin || isRegionalCoordinator) && (
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Missão / Cidade</label>
                        <select 
                          name="mission_id" 
                          value={modalMissionId || globalMissionId || selectedMission || currentUser?.mission_id || ''} 
                          onChange={(e) => setModalMissionId(e.target.value || null)}
                          required 
                          className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer"
                        >
                          <option value="">Selecione a missão</option>
                          {missions.filter(m => isAdmin || String(m.regional_id) === String(currentUser?.regional_id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Modelos de Atividades</label>
                      <div className="flex flex-wrap gap-2">
                        {templates.map(t => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setSelectedTemplates(prev => prev.includes(t.id) ? prev.filter(id => id !== t.id) : [...prev, t.id])}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                              selectedTemplates.includes(t.id) 
                                ? 'bg-brand-600 text-white shadow-lg shadow-brand-200' 
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-100'
                            }`}
                          >
                            {t.title}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Criar Ação'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('planning')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'edit-goal' && editingGoal && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900">Editar Meta Estratégica</h2>
                      <p className="text-slate-500 text-sm font-medium">Atualize os dados da meta.</p>
                    </div>
                    <button onClick={() => setCurrentView('planning')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>

                  <form onSubmit={handleEditGoal} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Título da Meta</label>
                      <input name="title" defaultValue={editingGoal.title} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: Aumentar engajamento missionário" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Descrição Detalhada</label>
                      <textarea name="description" defaultValue={editingGoal.description} rows={4} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all resize-none" placeholder="Descreva o objetivo e impacto desta meta..." />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Valor Base (Atual)</label>
                        <input name="base_value" defaultValue={editingGoal.base_value} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: 50%" />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Progresso Atual (Número)</label>
                        <input name="current_value" defaultValue={editingGoal.current_value || '0'} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all text-brand-600 font-mono" />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Valor Alvo (KPI)</label>
                      <input name="target_value" defaultValue={editingGoal.target_value} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: 100%" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Responsável</label>
                        <select name="responsible_id" defaultValue={editingGoal.responsible_id || ''} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione o responsável</option>
                          {users.filter(u => isEligibleResponsible(u, modalMissionId)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Ano do Planejamento</label>
                        <select name="year_id" defaultValue={editingGoal.year_id || ''} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione o ano</option>
                          {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
                        </select>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="space-y-2">
                        <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Missão / Cidade</label>
                        <select name="mission_id" defaultValue={editingGoal.mission_id || ''} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                          <option value="">Selecione a missão</option>
                          {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </div>
                    )}

                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Salvar Alterações'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('planning')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'profile' && (
              <ProfileView 
                currentUser={currentUser} 
                userEmail={userEmail}
                missions={missions}
                accessCodeInput={accessCodeInput}
                setAccessCodeInput={setAccessCodeInput}
                onApplyAccessCode={handleApplyAccessCodeForExistingUser}
                onExportToExcel={exportToExcel}
                onEditProfile={() => {
                  setProfilePreview(currentUser?.avatar_url || currentUser?.avatar || null);
                  setIsEditingProfile(true);
                }}
                loading={loading}
              />
            )}

            {currentView === 'new-mission' && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Nova Missão</h2>
                      <p className="text-slate-500 text-sm font-medium">Cadastre uma nova missão ou cidade no sistema.</p>
                    </div>
                    <button onClick={() => setCurrentView('missions')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>
                  <form onSubmit={handleAddMission} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Nome da Missão / Cidade</label>
                      <input name="name" required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: Missão São Paulo" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Localização</label>
                      <input name="location" className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Endereço ou descrição do local" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Regional Vinculada</label>
                      <select 
                        name="regional_id" 
                        required 
                        defaultValue={isRegionalCoordinator ? currentUser?.regional_id : ""}
                        className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer"
                      >
                        {!isRegionalCoordinator && <option value="">Nenhuma regional</option>}
                        {regionals
                          .filter(r => isAdmin || (isRegionalCoordinator && r.id === currentUser?.regional_id))
                          .map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Criar Missão'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('missions')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'edit-mission' && editingMission && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Editar Missão</h2>
                      <p className="text-slate-500 text-sm font-medium">Atualize os dados da missão.</p>
                    </div>
                    <button onClick={() => setCurrentView('missions')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>
                  <form onSubmit={handleEditMission} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Nome da Missão / Cidade</label>
                      <input name="name" defaultValue={editingMission.name} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Localização</label>
                      <input name="location" defaultValue={editingMission.location} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Regional Vinculada</label>
                      <select name="regional_id" defaultValue={editingMission.regional_id || ''} className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-brand-500/20 transition-all appearance-none cursor-pointer">
                        <option value="">Nenhuma regional</option>
                        {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Salvar Alterações'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('missions')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'new-regional' && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Nova Regional</h2>
                      <p className="text-slate-500 text-sm font-medium">Cadastre uma nova regional administrativa.</p>
                    </div>
                    <button onClick={() => setCurrentView('missions')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>
                  <form onSubmit={handleAddRegional} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Nome da Regional</label>
                      <input name="name" required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" placeholder="Ex: Regional Norte" />
                    </div>
                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Criar Regional'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('missions')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {currentView === 'edit-regional' && editingRegional && (
              <div className="max-w-2xl mx-auto py-8">
                <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Editar Regional</h2>
                      <p className="text-slate-500 text-sm font-medium">Atualize o nome da regional.</p>
                    </div>
                    <button onClick={() => setCurrentView('missions')} className="p-3 bg-slate-50 text-slate-400 hover:text-rose-500 rounded-2xl transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>
                  <form onSubmit={handleEditRegional} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Nome da Regional</label>
                      <input name="name" defaultValue={editingRegional.name} required className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 outline-none transition-all" />
                    </div>
                    <div className="flex gap-4 pt-4">
                      <button type="submit" disabled={loading} className="flex-1 bg-brand-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-brand-700 transition-all shadow-lg shadow-brand-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                        {loading ? 'Salvando...' : 'Salvar Alterações'}
                      </button>
                      <button type="button" onClick={() => setCurrentView('missions')} className="px-8 py-4 bg-slate-50 text-slate-500 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-100 transition-all active:scale-[0.98]">
                        Cancelar
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      {editingAction && (
        <Modal
          open
          onClose={() => setEditingAction(null)}
          title="Editar Ação"
          size="lg"
          footer={<ModalActions onCancel={() => setEditingAction(null)} formId="pa-edit-action" confirmLabel="Salvar Alterações" loading={loading} />}
        >
          <form id="pa-edit-action" onSubmit={handleEditAction} className="space-y-5">
            <p className="text-sm text-slate-500 font-medium -mt-1">Atualize as informações da ação estratégica.</p>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Título da Ação</label>
                  <input name="title" defaultValue={editingAction.title} required className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 placeholder:text-slate-300" placeholder="Ex: Campanha de Evangelização 2024" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Descrição</label>
                  <textarea name="description" defaultValue={editingAction.description} className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 placeholder:text-slate-300 min-h-[100px]" placeholder="Descreva os detalhes desta ação..." />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Setor</label>
                    <SearchableSelect 
                      options={sectors
                        .filter(s => !isSectorCoordinator || subordinateSectorIds(currentUser as any, sectors as any, wopArvore.nos, wopArvore.pais).has(String(s.id)))
                        .map(s => ({ id: s.id, name: s.name }))
                      } 
                      value={modalSectorId} 
                      onChange={setModalSectorId} 
                      placeholder="Selecione o Setor"
                    />
                    <input type="hidden" name="sector_id" value={modalSectorId || ''} required />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Ano</label>
                    <select name="year_id" defaultValue={editingAction.year_id} className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 bg-white">
                      <option value="">Selecione...</option>
                      {years.map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Prazo Final</label>
                    <input name="due_date" type="date" defaultValue={editingAction.due_date} required className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Custo (R$)</label>
                    <input name="cost" type="number" step="0.01" defaultValue={editingAction.cost} className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 placeholder:text-slate-300" placeholder="0.00" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Responsável</label>
                    <SearchableSelect 
                      options={users
                        .filter(u => {
                          if (isAdmin) return isEligibleResponsible(u, modalMissionId);
                          if (isSectorCoordinator) return String(u.mission_id) === String(currentUser?.mission_id) && mySubSectorIds.has(String(u.sector_id));
                          return isEligibleResponsible(u, modalMissionId);
                        })
                        .map(u => ({ id: u.id, name: u.name }))
                      }
                      value={modalResponsibleId}
                      onChange={setModalResponsibleId}
                      placeholder="Selecione o Responsável"
                    />
                    <input type="hidden" name="responsible_id" value={modalResponsibleId || ''} required />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Vincular a Meta</label>
                    <select 
                      name="goal_id" 
                      value={modalGoalId || ''} 
                      onChange={(e) => {
                        const val = e.target.value || null;
                        setModalGoalId(val);
                        if (val) {
                          const goal = goals.find(g => g.id === val);
                          if (goal?.mission_id) setModalMissionId(goal.mission_id);
                        }
                      }}
                      className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 bg-white"
                    >
                      <option value="">Nenhuma meta</option>
                      {goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Status</label>
                    <select name="status" defaultValue={editingAction.status} className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 bg-white">
                      <option value="a realizar">A realizar</option>
                      <option value="impedido">Impedido</option>
                      <option value="fazendo">Fazendo</option>
                      <option value="realizado">Realizado</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </div>
                </div>

                {isAdmin ? (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">Missão / Cidade</label>
                    <select 
                      name="mission_id" 
                      value={modalMissionId || ''} 
                      onChange={(e) => setModalMissionId(e.target.value || null)}
                      required 
                      className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all font-medium text-slate-900 bg-white"
                    >
                      <option value="">Selecione...</option>
                      {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                ) : (
                  <input type="hidden" name="mission_id" value={editingAction.mission_id || currentUser?.mission_id || ''} />
                )}
              </div>
          </form>
        </Modal>
      )}

      {isAddingTask !== null && (
        <Modal
          open
          onClose={() => setIsAddingTask(null)}
          title="Nova Atividade"
          size="lg"
          footer={<ModalActions onCancel={() => setIsAddingTask(null)} formId="pa-add-task" confirmLabel="Criar Atividade" loading={loading} />}
        >
          <form id="pa-add-task" onSubmit={(e) => handleAddCustomTask(e, isAddingTask)} className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Título da Atividade</label>
                <input name="title" required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-4 focus:ring-brand-500/10 focus:border-brand-500 outline-none transition-all text-base font-bold text-slate-700 placeholder:text-slate-300" placeholder="O que precisa ser feito?" />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Cronograma (Início & Fim)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative group">
                    <input name="start_date" type="date" required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 outline-none focus:bg-white focus:border-brand-500 transition-all cursor-pointer" />
                  </div>
                  <div className="relative group">
                    <input name="end_date" type="date" required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 outline-none focus:bg-white focus:border-brand-500 transition-all cursor-pointer" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Responsável</label>
                  <select name="responsible_id" className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 outline-none focus:bg-white focus:border-brand-500 transition-all appearance-none">
                    <option value="">Selecione um responsável...</option>
                    {users.filter(u => {
                      if (isAdmin) return isEligibleResponsible(u, modalMissionId);
                      if (isSectorCoordinator) return u.mission_id === currentUser?.mission_id && mySubSectorIds.has(String(u.sector_id));
                      return isEligibleResponsible(u, modalMissionId);
                    }).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Custo Estimado (R$)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">R$</span>
                    <input name="cost" type="number" step="0.01" className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 outline-none focus:bg-white focus:border-brand-500 transition-all" placeholder="0,00" />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Checklist de Subtarefas</label>
                  <span className="text-[10px] font-bold text-slate-400">{modalChecklist.length} itens</span>
                </div>
                
                <div className="space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                  {modalChecklist.map((item, idx) => (
                    <div key={item.id} className="flex items-start gap-3 group/check bg-slate-50/50 p-3 rounded-2xl border border-slate-100">
                      <button 
                        type="button"
                        onClick={() => {
                          const newChecklist = [...modalChecklist];
                          newChecklist[idx].completed = !newChecklist[idx].completed;
                          setModalChecklist(newChecklist);
                        }}
                        className={`mt-1 transition-all ${item.completed ? 'text-brand-500' : 'text-slate-300'}`}
                      >
                        {item.completed ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
                      </button>
                      
                      <div className="flex-1 space-y-2">
                        <input 
                          value={item.title} 
                          onChange={(e) => {
                            const newChecklist = [...modalChecklist];
                            newChecklist[idx].title = e.target.value;
                            setModalChecklist(newChecklist);
                          }}
                          className="w-full px-0 py-0 text-sm font-bold text-slate-700 bg-transparent border-none focus:ring-0 outline-none transition-all placeholder:text-slate-300" 
                          placeholder="Título do item..." 
                        />
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5 px-2 py-1 bg-white rounded-lg border border-slate-200 shadow-sm">
                            <Calendar className="w-3 h-3 text-brand-500" />
                            <input 
                              type="date"
                              value={item.date ? (item.date.includes('T') ? item.date.split('T')[0] : item.date) : ''}
                              onChange={(e) => {
                                const newChecklist = [...modalChecklist];
                                newChecklist[idx].date = e.target.value;
                                setModalChecklist(newChecklist);
                              }}
                              className="bg-transparent text-[10px] font-black text-slate-600 outline-none border-none p-0 focus:ring-0"
                            />
                          </div>
                        </div>
                      </div>
                      
                      <button onClick={() => setModalChecklist(modalChecklist.filter((_, i) => i !== idx))} type="button" className="p-2 text-slate-300 hover:text-rose-500 transition-all">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {modalChecklist.length === 0 && (
                    <div className="text-center py-6 border-2 border-dashed border-slate-100 rounded-3xl text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/30">
                      Nenhum item no checklist ainda
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <div className="relative flex-1">
                    <Plus className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                    <input 
                      type="text"
                      placeholder="Adicionar novo item..."
                      value={newChecklistItemTitle}
                      onChange={(e) => setNewChecklistItemTitle(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 text-sm font-bold rounded-xl border border-slate-200 bg-white focus:border-brand-500 outline-none transition-all placeholder:text-slate-300 shadow-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (newChecklistItemTitle.trim()) {
                            setModalChecklist(prev => [...prev, {
                              id: Math.random().toString(36).substr(2, 9),
                              title: newChecklistItemTitle.trim(),
                              completed: false,
                              date: new Date().toLocaleDateString('en-CA')
                            }]);
                            setNewChecklistItemTitle('');
                          }
                        }
                      }}
                    />
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      if (newChecklistItemTitle.trim()) {
                        setModalChecklist(prev => [...prev, {
                          id: Math.random().toString(36).substr(2, 9),
                          title: newChecklistItemTitle.trim(),
                          completed: false,
                          date: new Date().toLocaleDateString('en-CA')
                        }]);
                        setNewChecklistItemTitle('');
                      }
                    }}
                    className="p-3 bg-brand-600 text-white rounded-xl shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all flex items-center justify-center"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>
          </form>
        </Modal>
      )}

      {editingTask && (
        <Modal
          open
          onClose={() => setEditingTask(null)}
          title="Editar Atividade"
          size="lg"
          footer={<ModalActions onCancel={() => setEditingTask(null)} formId="pa-edit-task" confirmLabel="Salvar Alterações" loading={loading} />}
        >
          <form id="pa-edit-task" onSubmit={handleEditTask} className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Título da Atividade</label>
                <input name="title" defaultValue={editingTask.title} required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-4 focus:ring-brand-500/10 focus:border-brand-500 outline-none transition-all text-base font-bold text-slate-700" placeholder="Título" />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Descrição</label>
                <textarea name="description" defaultValue={editingTask.description} className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-4 focus:ring-brand-500/10 focus:border-brand-500 outline-none transition-all text-sm font-medium text-slate-600 min-h-[100px]" placeholder="Mais detalhes sobre a atividade..." />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Início</label>
                  <input name="start_date" type="date" defaultValue={formatDateForInput(editingTask.start_date)} required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 focus:bg-white focus:border-brand-500 transition-all outline-none" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Fim</label>
                  <input name="end_date" type="date" defaultValue={formatDateForInput(editingTask.end_date)} required className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 focus:bg-white focus:border-brand-500 transition-all outline-none" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Responsável</label>
                  <select name="responsible_id" defaultValue={editingTask.responsible_id} className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 focus:bg-white focus:border-brand-500 transition-all outline-none appearance-none">
                    <option value="">Selecione...</option>
                    {users.filter(u => {
                      if (isAdmin) return isEligibleResponsible(u, modalMissionId);
                      if (isSectorCoordinator) return u.mission_id === currentUser?.mission_id && mySubSectorIds.has(String(u.sector_id));
                      return isEligibleResponsible(u, modalMissionId);
                    }).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Status Atual</label>
                  <select name="status" defaultValue={editingTask.status} className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 focus:bg-white focus:border-brand-500 transition-all outline-none appearance-none">
                    <option value="a realizar">A realizar</option>
                    <option value="impedido">Impedido</option>
                    <option value="fazendo">Fazendo</option>
                    <option value="realizado">Realizado</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Custo (R$)</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">R$</span>
                  <input name="cost" type="number" step="0.01" defaultValue={editingTask.cost} className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-600 focus:bg-white focus:border-brand-500 transition-all outline-none" placeholder="0,00" />
                </div>
              </div>

              {/* Checklist Section in Task Edit */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black uppercase tracking-widest text-brand-600 ml-1">Checklist da Atividade</label>
                  <span className="text-[10px] font-bold text-slate-400">{modalChecklist.length} itens</span>
                </div>
                
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                  {modalChecklist.map((item, idx) => (
                    <div key={item.id} className="flex items-start gap-4 bg-white p-4 rounded-2xl border border-slate-200 group transition-all shadow-sm hover:shadow-md">
                      <button 
                        type="button"
                        onClick={() => {
                          const newChecklist = [...modalChecklist];
                          newChecklist[idx].completed = !newChecklist[idx].completed;
                          setModalChecklist(newChecklist);
                        }}
                        className={`mt-1 transition-all ${item.completed ? 'text-emerald-500' : 'text-slate-300 hover:text-brand-500'}`}
                      >
                        {item.completed ? <CheckCircle2 className="w-6 h-6" /> : <Circle className="w-6 h-6" />}
                      </button>
                      
                      <div className="flex-1 space-y-2">
                        <input 
                          type="text"
                          value={item.title}
                          onChange={(e) => {
                            const newChecklist = [...modalChecklist];
                            newChecklist[idx].title = e.target.value;
                            setModalChecklist(newChecklist);
                          }}
                          className={`w-full bg-transparent border-none p-0 focus:ring-0 text-sm font-bold ${item.completed ? 'text-slate-400 line-through' : 'text-slate-700'}`}
                          placeholder="Título do item..."
                        />
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 rounded-lg border border-slate-100 group-hover:border-slate-200 transition-all">
                            <Calendar className="w-3.5 h-3.5 text-brand-500" />
                            <input 
                              type="date"
                              value={item.date ? (item.date.includes('T') ? item.date.split('T')[0] : item.date) : ''}
                              onChange={(e) => {
                                const newChecklist = [...modalChecklist];
                                newChecklist[idx].date = e.target.value;
                                setModalChecklist(newChecklist);
                              }}
                              className="bg-transparent text-[11px] font-black text-slate-600 outline-none border-none p-0 focus:ring-0 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                      
                      <button 
                        type="button"
                        onClick={() => setModalChecklist(prev => prev.filter((_, i) => i !== idx))}
                        className="text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all p-2"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {modalChecklist.length === 0 && (
                    <div className="text-center py-8 bg-white border-2 border-dashed border-slate-100 rounded-3xl text-[10px] font-black text-slate-300 uppercase tracking-[0.2em]">
                      Nenhum item adicionado
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <div className="relative flex-1">
                    <Plus className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                    <input 
                      type="text"
                      placeholder="Adicionar novo item..."
                      value={newChecklistItemTitle}
                      onChange={(e) => setNewChecklistItemTitle(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 text-sm font-bold rounded-xl border border-slate-200 bg-white focus:border-brand-500 outline-none transition-all placeholder:text-slate-300 shadow-sm"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (newChecklistItemTitle.trim()) {
                            setModalChecklist(prev => [...prev, {
                              id: Math.random().toString(36).substr(2, 9),
                              title: newChecklistItemTitle.trim(),
                              completed: false,
                              date: new Date().toLocaleDateString('en-CA')
                            }]);
                            setNewChecklistItemTitle('');
                          }
                        }
                      }}
                    />
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      if (newChecklistItemTitle.trim()) {
                        setModalChecklist(prev => [...prev, {
                          id: Math.random().toString(36).substr(2, 9),
                          title: newChecklistItemTitle.trim(),
                          completed: false,
                          date: new Date().toLocaleDateString('en-CA')
                        }]);
                        setNewChecklistItemTitle('');
                      }
                    }}
                    className="p-3 bg-brand-600 text-white rounded-xl shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all flex items-center justify-center"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>
          </form>
        </Modal>
      )}

      {isChangingPassword && passwordModalTargetUser && (
        <Modal
          open
          onClose={() => { setIsChangingPassword(false); setPasswordModalTargetUser(null); }}
          title="Alterar Senha"
          footer={<ModalActions onCancel={() => { setIsChangingPassword(false); setPasswordModalTargetUser(null); }} confirmLabel="Confirmar Nova Senha" onConfirm={async () => {
                    if (newPasswordValue.length < 6) {
                      setAlertModal({ title: 'Erro', message: 'A senha deve ter pelo menos 6 caracteres.' });
                      return;
                    }
                    try {
                      const { data: { session } } = await supabase.auth.getSession();
                      const response = await fetch('/api/admin/change-password', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${session?.access_token}`
                        },
                        body: JSON.stringify({
                          userId: passwordModalTargetUser.id,
                          newPassword: newPasswordValue
                        })
                      });

                      if (!response.ok) {
                        const errData = await response.json();
                        throw new Error(errData.error || 'Erro ao alterar senha');
                      }

                      setAlertModal({ title: 'Sucesso', message: 'Senha alterada com sucesso!' });
                      setIsChangingPassword(false);
                      setPasswordModalTargetUser(null);
                    } catch (error) {
                      setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Falha ao alterar senha' });
                    }
                  }} />}
        >
          <p className="text-sm text-slate-500 font-medium mb-3">Usuário: {passwordModalTargetUser.name}</p>
          <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Nova Senha</label>
                  <input 
                    type="password" 
                    value={newPasswordValue}
                    onChange={(e) => setNewPasswordValue(e.target.value)}
                    className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl text-sm font-bold text-slate-700 outline-none focus:bg-white focus:border-amber-500/20 transition-all shadow-inner" 
                    placeholder="••••••••" 
                    autoFocus
                  />
                </div>
              </div>
        </Modal>
      )}

      {isAddingUser && (
        <Modal
          open
          onClose={() => setIsAddingUser(false)}
          title="Novo Usuário"
          size="lg"
          footer={<ModalActions onCancel={() => setIsAddingUser(false)} formId="pa-add-user" confirmLabel="Criar Conta" />}
        >
          <form id="pa-add-user" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const data: any = {
                  name: formData.get('name'),
                  email: formData.get('email'),
                  password: formData.get('password'),
                  role: formData.get('role'),
                  regional_id: formData.get('regional_id') || null,
                  mission_id: formData.get('mission_id') || null,
                  sector_id: formData.get('sector_id') || null,
                  phone: formData.get('phone'),
                  avatar: formData.get('avatar'),
                  is_mission_responsible: formData.get('is_mission_responsible') === 'on',
                  sector_limits: {}
                };

                // Extract sector limits
                sectors.forEach(s => {
                  const limit = formData.get(`limit_${s.id}`);
                  if (limit) {
                    data.sector_limits[s.id] = Number(limit);
                  }
                });

                try {
                  const { data: { session } } = await supabase.auth.getSession();
                  const response = await fetch('/api/admin/users', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${session?.access_token}`
                    },
                    body: JSON.stringify(data)
                  });

                  if (!response.ok) {
                    const errData = await response.json();
                    throw new Error(errData.error || 'Erro ao criar usuário');
                  }

                  const res = await response.json();
                  if (res && res.user) {
                    setIsAddingUser(false);
                    setAlertModal({ title: 'Sucesso', message: 'Usuário criado com sucesso!' });
                  }
                } catch (err) {
                  setAlertModal({ title: 'Erro', message: err instanceof Error ? err.message : 'Falha ao criar usuário' });
                }
              }} className="space-y-5">
              <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-2">
                <div className="flex justify-center mb-6">
                  <div className="relative">
                    <div className="w-24 h-24 rounded-2xl overflow-hidden border-4 border-blue-100 shadow-lg bg-blue-50 flex items-center justify-center">
                      {userAvatarPreview ? (
                        <img src={userAvatarPreview} alt="Avatar Preview" className="w-full h-full object-cover" />
                      ) : (
                        <div className="text-2xl font-black text-blue-200">
                          <UserIcon className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    <label className="absolute -bottom-2 -right-2 bg-blue-600 text-white p-2 rounded-xl shadow-lg cursor-pointer hover:bg-blue-700 transition-all border-2 border-white">
                      <Plus className="w-4 h-4" />
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              const base64String = reader.result as string;
                              setUserAvatarPreview(base64String);
                              const form = (e.target as HTMLInputElement).closest('form');
                              const avatarInput = form?.querySelector('input[name="avatar"]') as HTMLInputElement;
                              if (avatarInput) avatarInput.value = base64String;
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                <input type="hidden" name="avatar" />
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome Completo</label>
                  <input name="name" required defaultValue={wopPrefill?.name || ''} className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: João Silva" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">E-mail</label>
                    <input name="email" type="email" required defaultValue={wopPrefill?.email || ''} className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="exemplo@gmail.com" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Telefone</label>
                    <input name="phone" className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="(00) 00000-0000" />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Senha</label>
                  <input name="password" type="password" required className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="••••••••" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nível de Acesso</label>
                    <select 
                      name="role" 
                      className="w-full px-4 py-2 rounded-xl border border-blue-100"
                      value={modalUserRole}
                      onChange={(e) => setModalUserRole(e.target.value as User['role'])}
                    >
                      <option value="user">Membro</option>
                      {canAssignRole('sector_coordinator') && <option value="sector_coordinator">Coordenador</option>}
                      {canAssignRole('mission_coordinator') && <option value="mission_coordinator">Responsável Local</option>}
                      {canAssignRole('regional_coordinator') && <option value="regional_coordinator">Responsável Regional</option>}
                      {canAssignRole('admin') && <option value="admin">Administrador</option>}
                    </select>
                  </div>
                  
                  {modalUserRole === 'regional_coordinator' && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Regional</label>
                      <select name="regional_id" required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                        <option value="">Selecione...</option>
                        {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                  )}

                  {(modalUserRole === 'mission_coordinator' || modalUserRole === 'user') && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Missão / Cidade</label>
                      <select name="mission_id" defaultValue={wopPrefill?.mission_id || selectedMission || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                        <option value="">Selecione...</option>
                        {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </div>
                  )}

                  {modalUserRole === 'sector_coordinator' && (
                    <>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Missão</label>
                        <select name="mission_id" defaultValue={selectedMission || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                          <option value="">Selecione...</option>
                          {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Setor</label>
                        <select name="sector_id" required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                          <option value="">Selecione...</option>
                          {sectors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                    </>
                  )}

                  <div className="col-span-2 space-y-3 mt-4 pt-4 border-t border-slate-100">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Limites por Setor (R$)</label>
                    <div className="grid grid-cols-1 gap-3">
                      {sectors.map(sector => (
                        <div key={sector.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-100">
                          <span className="text-xs font-bold text-slate-600">{sector.name}</span>
                          <div className="relative w-32">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-slate-400">R$</span>
                            <input 
                              type="number" 
                              name={`limit_${sector.id}`}
                              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-brand-500 transition-all"
                              placeholder="0,00"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-xl">
                  <input 
                    type="checkbox" 
                    name="is_mission_responsible" 
                    id="is_mission_responsible_new" 
                    className="w-4 h-4 text-blue-600 rounded border-blue-300 focus:ring-blue-500"
                  />
                  <label htmlFor="is_mission_responsible_new" className="text-xs font-bold text-blue-700">Responsável pela Missão</label>
                </div>
              </div>
          </form>
        </Modal>
      )}

      {editingUser && (
        <Modal
          open
          onClose={() => setEditingUser(null)}
          title="Editar Usuário"
          size="lg"
          footer={<ModalActions onCancel={() => setEditingUser(null)} formId="pa-edit-user" confirmLabel="Salvar Alterações" />}
        >
          <form id="pa-edit-user" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const data: any = {
                  name: formData.get('name'),
                  email: formData.get('email'),
                  role: formData.get('role'),
                  regional_id: formData.get('regional_id') || null,
                  mission_id: formData.get('mission_id') || null,
                  sector_id: formData.get('sector_id') || null,
                  phone: formData.get('phone'),
                  avatar: formData.get('avatar'),
                  is_mission_responsible: formData.get('is_mission_responsible') === 'on',
                  sector_limits: {}
                };

                sectors.forEach(s => {
                  const limit = formData.get(`limit_${s.id}`);
                  if (limit) {
                    data.sector_limits[s.id] = Number(limit);
                  }
                });

                const password = formData.get('password') as string;

                try {
                  const { data: { session } } = await supabase.auth.getSession();
                  
                  // Update password if provided
                  if (password && password.trim().length >= 6) {
                    const passResponse = await fetch('/api/admin/change-password', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${session?.access_token}`
                      },
                      body: JSON.stringify({
                        userId: editingUser.id,
                        newPassword: password
                      })
                    });
                    if (!passResponse.ok) {
                      const errData = await passResponse.json();
                      throw new Error(errData.error || 'Erro ao atualizar senha');
                    }
                  }

                  const { error } = await supabase.from('users').update(data).eq('id', editingUser.id);
                  if (error) throw error;
                  setEditingUser(null);
                  setAlertModal({ title: 'Sucesso', message: 'Usuário atualizado com sucesso!' });
                } catch (error) {
                  setAlertModal({ title: 'Erro', message: error instanceof Error ? error.message : 'Erro ao atualizar usuário' });
                }
              }} className="space-y-5">
              <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-2">
                <div className="flex justify-center mb-6">
                  <div className="relative">
                    <div className="w-24 h-24 rounded-2xl overflow-hidden border-4 border-blue-100 shadow-lg bg-blue-50 flex items-center justify-center">
                      {userAvatarPreview ? (
                        <img src={userAvatarPreview} alt="Avatar Preview" className="w-full h-full object-cover" />
                      ) : (
                        <div className="text-2xl font-black text-blue-200">
                          {editingUser.name.substring(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <label className="absolute -bottom-2 -right-2 bg-blue-600 text-white p-2 rounded-xl shadow-lg cursor-pointer hover:bg-blue-700 transition-all border-2 border-white">
                      <Plus className="w-4 h-4" />
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              const base64String = reader.result as string;
                              setUserAvatarPreview(base64String);
                              const form = (e.target as HTMLInputElement).closest('form');
                              const avatarInput = form?.querySelector('input[name="avatar"]') as HTMLInputElement;
                              if (avatarInput) avatarInput.value = base64String;
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                <input type="hidden" name="avatar" defaultValue={editingUser.avatar} />
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome Completo</label>
                  <input name="name" defaultValue={editingUser.name} required className="w-full px-4 py-2 rounded-xl border border-blue-100" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">E-mail</label>
                    <input name="email" type="email" defaultValue={editingUser.email} required className="w-full px-4 py-2 rounded-xl border border-blue-100" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Telefone</label>
                    <input name="phone" defaultValue={editingUser.phone} className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="(00) 00000-0000" />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nova Senha (deixe em branco para manter)</label>
                  <input name="password" type="password" className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="••••••••" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nível de Acesso</label>
                    <select 
                      name="role" 
                      className="w-full px-4 py-2 rounded-xl border border-blue-100"
                      value={modalUserRole}
                      onChange={(e) => setModalUserRole(e.target.value as User['role'])}
                    >
                      <option value="user">Membro</option>
                      {canAssignRole('sector_coordinator') && <option value="sector_coordinator">Coordenador</option>}
                      {canAssignRole('mission_coordinator') && <option value="mission_coordinator">Responsável Local</option>}
                      {canAssignRole('regional_coordinator') && <option value="regional_coordinator">Responsável Regional</option>}
                      {canAssignRole('admin') && <option value="admin">Administrador</option>}
                    </select>
                  </div>
                  
                  {modalUserRole === 'regional_coordinator' && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Regional</label>
                      <select name="regional_id" defaultValue={editingUser.regional_id || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                        <option value="">Selecione...</option>
                        {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                  )}

                  {(modalUserRole === 'mission_coordinator' || modalUserRole === 'user') && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Missão / Cidade</label>
                      <select name="mission_id" defaultValue={editingUser.mission_id || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                        <option value="">Selecione...</option>
                        {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </div>
                  )}

                  {modalUserRole === 'sector_coordinator' && (
                    <>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Missão</label>
                        <select name="mission_id" defaultValue={editingUser.mission_id || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                          <option value="">Selecione...</option>
                          {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Setor</label>
                        <select name="sector_id" defaultValue={editingUser.sector_id || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100">
                          <option value="">Selecione...</option>
                          {sectors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                    </>
                  )}

                  <div className="col-span-2 space-y-3 mt-4 pt-4 border-t border-slate-100">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Limites por Setor (R$)</label>
                    <div className="grid grid-cols-1 gap-3">
                      {sectors.map(sector => (
                        <div key={sector.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-100">
                          <span className="text-xs font-bold text-slate-600">{sector.name}</span>
                          <div className="relative w-32">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-slate-400">R$</span>
                            <input 
                              type="number" 
                              name={`limit_${sector.id}`}
                              defaultValue={editingUser.sector_limits?.[sector.id] || 0}
                              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-brand-500 transition-all"
                              placeholder="0,00"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-xl">
                  <input 
                    type="checkbox" 
                    name="is_mission_responsible" 
                    id="is_mission_responsible" 
                    defaultChecked={!!editingUser.is_mission_responsible}
                    className="w-4 h-4 text-blue-600 rounded border-blue-300 focus:ring-blue-500"
                  />
                  <label htmlFor="is_mission_responsible" className="text-xs font-bold text-blue-700">Responsável pela Missão</label>
                </div>

              </div>
          </form>
        </Modal>
      )}

      {(isAddingRegional || editingRegional) && (
        <Modal
          open
          onClose={() => { setIsAddingRegional(false); setEditingRegional(null); }}
          title={editingRegional ? 'Editar Regional' : 'Nova Regional'}
          footer={<ModalActions onCancel={() => { setIsAddingRegional(false); setEditingRegional(null); }} formId="pa-regional" confirmLabel={editingRegional ? 'Salvar' : 'Criar'} />}
        >
          <form id="pa-regional" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const name = formData.get('name') as string;
                try {
                  if (editingRegional) {
                    const { error } = await supabase.from('regionals').update({ name }).eq('id', editingRegional.id);
                    if (error) throw error;
                  } else {
                    const { error } = await supabase.from('regionals').insert({ name });
                    if (error) throw error;
                  }
                  setIsAddingRegional(false);
                  setEditingRegional(null);
                } catch (error) {
                  handleDatabaseError(error, OperationType.WRITE, 'regionals');
                }
              }} className="space-y-5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome da Regional</label>
                <input name="name" defaultValue={editingRegional?.name} required className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: Regional Nordeste" />
              </div>
          </form>
        </Modal>
      )}

      {(isAddingMission || editingMission) && (
        <Modal
          open
          onClose={() => { setIsAddingMission(false); setEditingMission(null); }}
          title={editingMission ? 'Editar Missão' : 'Nova Missão'}
          footer={<ModalActions onCancel={() => { setIsAddingMission(false); setEditingMission(null); }} formId="pa-mission" confirmLabel={editingMission ? 'Salvar' : 'Criar'} />}
        >
          <form id="pa-mission" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const data = {
                  name: formData.get('name') as string,
                  location: formData.get('location') as string,
                  regional_id: formData.get('regional_id') as string || null
                };
                try {
                  if (editingMission) {
                    const { error } = await supabase.from('missions').update(data).eq('id', editingMission.id);
                    if (error) throw error;
                  } else {
                    const { error } = await supabase.from('missions').insert(data);
                    if (error) throw error;
                  }
                  setIsAddingMission(false);
                  setEditingMission(null);
                } catch (error) {
                  handleDatabaseError(error, OperationType.WRITE, 'missions');
                }
              }} className="space-y-5">
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome da Missão</label>
                  <input name="name" defaultValue={editingMission?.name} required className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: Missão Fortaleza" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Localização (Cidade/UF)</label>
                  <input name="location" defaultValue={editingMission?.location} className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: Fortaleza - CE" />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Regional</label>
                  <select name="regional_id" defaultValue={editingMission?.regional_id || ''} className="w-full px-4 py-2 rounded-xl border border-blue-100">
                    <option value="">Selecione a Regional...</option>
                    {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
              </div>
          </form>
        </Modal>
      )}

      {(isAddingSector || editingSector) && (
        <Modal
          open
          onClose={() => { setIsAddingSector(false); setEditingSector(null); }}
          title={editingSector ? 'Editar Setor' : 'Novo Setor'}
          footer={<ModalActions onCancel={() => { setIsAddingSector(false); setEditingSector(null); }} formId="pa-sector" confirmLabel={editingSector ? 'Salvar' : 'Criar'} />}
        >
          <form id="pa-sector" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const name = formData.get('name') as string;
                try {
                  if (editingSector) {
                    const { error } = await supabase.from('sectors').update({ name }).eq('id', editingSector.id);
                    if (error) throw error;
                  } else {
                    const { error } = await supabase.from('sectors').insert({ name });
                    if (error) throw error;
                  }
                  setIsAddingSector(false);
                  setEditingSector(null);
                } catch (error) {
                  handleDatabaseError(error, OperationType.WRITE, 'sectors');
                  setAlertModal({ title: 'Erro de Permissão', message: 'Você não tem permissão para gerenciar setores ou ocorreu um erro de conexão.' });
                }
              }} className="space-y-5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome do Setor</label>
                <input name="name" defaultValue={editingSector?.name} required className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: Financeiro" />
              </div>
          </form>
        </Modal>
      )}

      {(isAddingYear || editingYear) && (
        <Modal
          open
          onClose={() => { setIsAddingYear(false); setEditingYear(null); }}
          title={editingYear ? 'Editar Ano' : 'Novo Ano'}
          footer={<ModalActions onCancel={() => { setIsAddingYear(false); setEditingYear(null); }} formId="pa-year" confirmLabel={editingYear ? 'Salvar' : 'Criar'} />}
        >
          <form id="pa-year" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const year = formData.get('year') as string;
                try {
                  if (editingYear) {
                    const { error } = await supabase.from('years').update({ year: parseInt(year) }).eq('id', editingYear.id);
                    if (error) throw error;
                  } else {
                    const { error } = await supabase.from('years').insert({ year: parseInt(year) });
                    if (error) throw error;
                  }
                  setIsAddingYear(false);
                  setEditingYear(null);
                } catch (error) {
                  handleDatabaseError(error, OperationType.WRITE, 'years');
                  setAlertModal({ title: 'Erro de Permissão', message: 'Você não tem permissão para gerenciar anos ou ocorreu um erro de conexão.' });
                }
              }} className="space-y-5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Ano</label>
                <input name="year" type="number" defaultValue={editingYear?.year} required className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="Ex: 2026" />
              </div>
          </form>
        </Modal>
      )}

      {isEditingProfile && userEmail && (
        <Modal
          open
          onClose={() => setIsEditingProfile(false)}
          title="Meu Perfil"
          footer={<ModalActions onCancel={() => setIsEditingProfile(false)} formId="pa-profile" confirmLabel={currentUser ? 'Atualizar Perfil' : 'Criar Perfil'} />}
        >
          <form id="pa-profile" onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const data: any = {
                  name: formData.get('name'),
                  email: formData.get('email'),
                  phone: formData.get('phone'),
                  avatar: formData.get('avatar')
                };
                const password = formData.get('password');
                if (password) data.password = password;

                try {
                  if (currentUser) {
                    const { error } = await supabase.from('users').update(data).eq('id', currentUser.id);
                    if (error) throw error;
                  } else {
                    // Create profile if it doesn't exist (e.g. for the main admin)
                    const newUser = {
                      ...data,
                      role: 'user',
                      mission_id: null,
                      is_mission_responsible: false
                    };
                    const { error } = await supabase.from('users').insert(newUser);
                    if (error) throw error;
                  }
                  setIsEditingProfile(false);
                } catch (error) {
                  handleDatabaseError(error, OperationType.UPDATE, currentUser ? `users/${currentUser.id}` : 'users');
                  setAlertModal({ title: 'Erro', message: 'Erro ao atualizar perfil' });
                }
              }} className="space-y-5">
              <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2 custom-scrollbar">
                <div className="flex flex-col items-center mb-8 pt-4">
                  <div className="relative">
                    <div className="w-32 h-32 rounded-full overflow-hidden border-4 border-blue-100 shadow-2xl bg-blue-50 flex items-center justify-center">
                      {(profilePreview || currentUser?.avatar) ? (
                        <img src={profilePreview || currentUser?.avatar} alt={currentUser?.name || 'User'} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="text-4xl font-black text-blue-200">
                          {(currentUser?.name || userEmail || 'U').substring(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <label className="absolute bottom-0 -right-2 bg-blue-600 text-white p-3 rounded-full shadow-xl cursor-pointer hover:bg-blue-700 transition-all border-4 border-white group">
                      <Plus className="w-6 h-6 group-hover:rotate-90 transition-transform" />
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              const base64String = reader.result as string;
                              setProfilePreview(base64String);
                              const form = (e.target as HTMLInputElement).closest('form');
                              const avatarInput = form?.querySelector('input[name="avatar"]') as HTMLInputElement;
                              if (avatarInput) {
                                avatarInput.value = base64String;
                              }
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                  </div>
                  <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mt-4">Foto de Perfil</p>
                </div>
                <input type="hidden" name="avatar" defaultValue={currentUser?.avatar} />
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nome Completo</label>
                  <input name="name" defaultValue={currentUser?.name || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">E-mail</label>
                    <input name="email" type="email" defaultValue={currentUser?.email || userEmail || ''} required className="w-full px-4 py-2 rounded-xl border border-blue-100" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Telefone</label>
                    <input name="phone" defaultValue={currentUser?.phone || ''} className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="(00) 00000-0000" />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-blue-400 uppercase ml-1">Nova Senha (deixe em branco para manter)</label>
                  <input name="password" type="password" className="w-full px-4 py-2 rounded-xl border border-blue-100" placeholder="••••••••" />
                </div>
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-[10px] font-bold text-blue-400 uppercase mb-1">Missão / Cidade</p>
                      <p className="text-sm font-bold text-blue-900">{missions.find(m => m.id === currentUser?.mission_id)?.name || 'Nenhuma'}</p>
                    </div>
                    {currentUser?.is_mission_responsible ? (
                      <span className="bg-blue-600 text-white text-[8px] font-black uppercase px-2 py-1 rounded-full">Responsável</span>
                    ) : null}
                  </div>
                  <p className="text-[10px] text-blue-400 mt-2 italic">A missão e o cargo de responsabilidade só podem ser alterados por um administrador.</p>
                </div>
              </div>
              {googleProfile.hasGoogle && (googleProfile.name || googleProfile.photo) && currentUser && (
                <button
                  type="button"
                  className="sh-btn sh-btn-secondary sh-btn-block"
                  onClick={async (ev) => {
                    const form = (ev.currentTarget as HTMLButtonElement).closest('form');
                    const patch: Record<string, string> = {};
                    if (googleProfile.name) patch.name = googleProfile.name;
                    if (googleProfile.photo) patch.avatar = googleProfile.photo;
                    const { error } = await supabase.from('users').update(patch).eq('id', currentUser.id);
                    if (error) {
                      setAlertModal({ title: 'Erro', message: 'Não foi possível usar os dados do Google agora.' });
                      return;
                    }
                    const nameInput = form?.querySelector('input[name="name"]') as HTMLInputElement | null;
                    const avatarInput = form?.querySelector('input[name="avatar"]') as HTMLInputElement | null;
                    if (nameInput && googleProfile.name) nameInput.value = googleProfile.name;
                    if (avatarInput && googleProfile.photo) avatarInput.value = googleProfile.photo;
                    if (googleProfile.photo) setProfilePreview(googleProfile.photo);
                    setAlertModal({ title: 'Pronto', message: 'Nome e foto atualizados com os da sua conta Google.' });
                  }}
                >
                  Usar nome e foto da minha conta Google
                </button>
              )}
          </form>
        </Modal>
      )}

      {confirmModal && (
        <Modal
          open
          onClose={() => setConfirmModal(null)}
          title={confirmModal.title}
          footer={<ModalActions
            onCancel={() => setConfirmModal(null)}
            confirmLabel="Confirmar"
            danger
            onConfirm={async () => {
              try {
                await confirmModal.onConfirm();
              } catch (error) {
                console.error('Error in onConfirm:', error);
              } finally {
                setConfirmModal(null);
              }
            }}
          />}
        >
          <p className="text-slate-600 font-medium leading-relaxed">{confirmModal.message}</p>
        </Modal>
      )}

      {alertModal && (
        <Modal
          open
          onClose={() => setAlertModal(null)}
          title={alertModal.title}
          footer={<button type="button" className="sh-btn sh-btn-primary" onClick={() => setAlertModal(null)}>OK</button>}
        >
          <p className="text-slate-600 font-medium leading-relaxed">{alertModal.message}</p>
        </Modal>
      )}

      {/* Modal de Ajuda OAuth */}
      {showOAuthHelp && (
        <Modal
          open
          onClose={() => setShowOAuthHelp(false)}
          title="Configuração Google OAuth"
          size="lg"
          footer={<button type="button" className="sh-btn sh-btn-primary" onClick={() => setShowOAuthHelp(false)}>Fechar</button>}
        >
          <div className="space-y-8">
            <p className="text-sm text-slate-500 font-medium -mt-1">Copie e cole os links no Google Cloud Console</p>
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <div className="w-5 h-5 bg-emerald-100 text-emerald-600 rounded-md flex items-center justify-center text-[10px]">1</div>
                    No Google Cloud (Credenciais &gt; Clientes OAuth)
                  </h3>
                  
                  <div className="space-y-4 ml-7">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Origens JavaScript autorizadas (Origens)</label>
                      <div className="flex flex-col gap-2">
                        <code className="p-3 bg-slate-100 rounded-xl text-[11px] text-brand-600 font-mono break-all select-all border border-slate-200">
                          {window.location.origin}
                        </code>
                        <code className="p-3 bg-slate-100 rounded-xl text-[11px] text-brand-600 font-mono break-all select-all border border-slate-200">
                          https://ais-pre-kmu7uaisl56z6afkddt2yr-235655732544.us-west2.run.app
                        </code>
                      </div>
                      <p className="text-[9px] text-slate-500 mt-1 italic">* Adicione todas as URLs acima para garantir que funcione em visualização e produção.</p>
                    </div>
                    
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">URIs de redirecionamento autorizados (Callbacks)</label>
                      <div className="flex gap-2">
                        <code className="flex-1 p-3 bg-slate-100 rounded-xl text-[11px] text-brand-600 font-mono break-all select-all border border-slate-200">
                          https://{getSupabaseProjectId()}.supabase.co/auth/v1/callback
                        </code>
                      </div>
                      <p className="text-[9px] text-slate-500 mt-1 italic font-bold text-brand-700">** Esta é a URL MAIS IMPORTANTE. Sem ela, o Google dará erro 403 ou 400.</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <div className="w-5 h-5 bg-emerald-100 text-emerald-600 rounded-md flex items-center justify-center text-[10px]">2</div>
                    Na Tela de Consentimento OAuth
                  </h3>
                  <div className="ml-7 space-y-3">
                    <p className="text-sm text-slate-600 leading-relaxed font-medium">
                      • Clique em <span className="text-brand-600 font-bold">Publicar Aplicativo</span>. Se estiver em "Teste", ele dará erro 403.<br/>
                      • Certifique-se que o Tipo de Usuário é <span className="text-brand-600 font-bold">Externo</span>.<br/>
                      • Em "Domínios autorizados", adicione <code className="bg-slate-100 px-1 rounded text-brand-600">supabase.co</code>
                    </p>
                  </div>
                </div>

                <div className="bg-rose-50 border border-rose-100 p-5 rounded-2xl flex items-start gap-4 shadow-sm">
                  <div className="bg-rose-600 p-2 rounded-xl text-white">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-rose-900 uppercase">Diagnóstico do Erro 403</h4>
                    <p className="text-xs text-rose-700 leading-relaxed mt-2 font-medium">
                      Esse erro significa que o Google barrou sua entrada ANTES de chegar no app. <br/>
                      <span className="font-bold">Checklist Obrigatório:</span>
                    </p>
                    <ul className="text-xs text-rose-700 mt-2 space-y-2 list-disc ml-4">
                      <li>No Google Cloud, em <span className="font-bold">"Tela de consentimento"</span>, mude de <span className="underline">Interno</span> para <span className="font-bold underline text-rose-900">EXTERNO</span>.</li>
                      <li>Clique no botão <span className="font-bold uppercase">Publicar Aplicativo</span> (se estiver como "Teste", você precisa adicionar seu e-mail na lista de testers).</li>
                      <li>No menu <span className="font-bold">"Credenciais"</span>, verifique se o seu <span className="font-bold">Client ID</span> e <span className="font-bold">Client Secret</span> foram colados corretamente no Dashboard do Supabase (Auth {'>'} Providers).</li>
                    </ul>
                  </div>
                </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function MissionsView({ 
  missions, 
  regionals,
  activeTab,
  onTabChange,
  onAddMission, 
  onEditMission, 
  onDeleteMission,
  onAddRegional,
  onEditRegional,
  onDeleteRegional,
  onMissionSelect,
  onRegionalSelect,
  isAdmin,
  currentUser
}: { 
  missions: Mission[], 
  regionals: Regional[],
  activeTab: 'missions' | 'regionals',
  onTabChange: (tab: 'missions' | 'regionals') => void,
  onAddMission: () => void, 
  onEditMission: (mission: Mission) => void, 
  onDeleteMission: (id: string) => void,
  onAddRegional: () => void,
  onEditRegional: (regional: Regional) => void,
  onDeleteRegional: (id: string) => void,
  onMissionSelect: (id: string) => void,
  onRegionalSelect: (id: string) => void,
  isAdmin: boolean,
  currentUser: User | null
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRegionalId, setSelectedRegionalId] = useState<string | null>(null);
  
  const isRegionalCoordinator = currentUser?.role === 'regional_coordinator';
  const isMissionCoordinator = currentUser?.role === 'mission_coordinator';
  const isSectorCoordinator = currentUser?.role === 'sector_coordinator';

  const filteredMissions = missions.filter(m => {
    if (!isAdmin && isRegionalCoordinator && m.regional_id !== currentUser?.regional_id) return false;
    if (!isAdmin && (isMissionCoordinator || isSectorCoordinator || currentUser?.role === 'user') && m.id !== currentUser?.mission_id) return false;
    
    const matchesSearch = (m.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
      (m.location || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRegional = selectedRegionalId ? m.regional_id === selectedRegionalId : true;
    return matchesSearch && matchesRegional;
  });

  const filteredRegionals = regionals.filter(r => {
    if (!isAdmin && isRegionalCoordinator && r.id !== currentUser?.regional_id) return false;
    if (!isAdmin && (isMissionCoordinator || isSectorCoordinator || currentUser?.role === 'user')) {
      const userMission = missions.find(m => m.id === currentUser?.mission_id);
      if (r.id !== userMission?.regional_id) return false;
    }
    return r.name.toLowerCase().includes(searchTerm.toLowerCase());
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Gestão de Missões</h2>
          <p className="text-slate-400 text-xs font-medium">Administre missões e regionais.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input 
              type="text" 
              placeholder="Pesquisar..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-brand-500 outline-none transition-all shadow-sm"
            />
          </div>
          <button 
            onClick={activeTab === 'missions' ? onAddMission : onAddRegional}
            className="bg-brand-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-brand-200 hover:bg-brand-700 transition-all whitespace-nowrap active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>{activeTab === 'missions' ? 'Nova Missão' : 'Nova Regional'}</span>
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-100 mb-4">
        <button 
          onClick={() => { onTabChange('missions'); setSelectedRegionalId(null); }}
          className={`px-6 py-3 text-xs font-bold transition-all relative ${activeTab === 'missions' && !selectedRegionalId ? 'text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
        >
          Missões
          {activeTab === 'missions' && !selectedRegionalId && <motion.div layoutId="missions-tab" className="absolute bottom-0 left-0 right-0 h-1 bg-brand-600 rounded-t-full" />}
        </button>
        <button 
          onClick={() => onTabChange('regionals')}
          className={`px-6 py-3 text-xs font-bold transition-all relative ${activeTab === 'regionals' ? 'text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
        >
          Regionais
          {activeTab === 'regionals' && <motion.div layoutId="missions-tab" className="absolute bottom-0 left-0 right-0 h-1 bg-brand-600 rounded-t-full" />}
        </button>
        {selectedRegionalId && (
          <div className="flex items-center gap-2 px-4 py-1.5 bg-brand-50 rounded-t-xl border-b-2 border-brand-600">
            <span className="text-[9px] font-black text-brand-700 uppercase tracking-widest">Filtrando: {regionals.find(r => r.id === selectedRegionalId)?.name}</span>
            <button onClick={() => setSelectedRegionalId(null)} className="text-brand-400 hover:text-brand-600 bg-white p-0.5 rounded-full shadow-sm"><X className="w-2.5 h-2.5" /></button>
          </div>
        )}
      </div>

      {activeTab === 'missions' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredMissions.map(mission => (
            <motion.div 
              key={mission.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm hover:shadow-lg transition-all group relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-16 h-16 bg-brand-50/20 rounded-full blur-xl -mr-8 -mt-8" />
              
              <div className="flex items-start justify-between mb-4 relative z-10">
                <div className="w-10 h-10 bg-brand-50 rounded-xl flex items-center justify-center text-brand-600 group-hover:bg-brand-600 group-hover:text-white transition-all shadow-inner rotate-3 group-hover:rotate-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="flex gap-1">
                  <button 
                    onClick={() => onEditMission(mission)}
                    className="p-1.5 text-slate-300 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-all"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => onDeleteMission(mission.id)}
                    className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <h3 className="text-base font-display font-bold text-slate-900 mb-1 group-hover:text-brand-600 transition-colors truncate">{mission.name}</h3>
              <div className="space-y-2 relative z-10">
                <p className="text-slate-400 text-[10px] font-bold flex items-center gap-1.5 truncate">
                  <MapPin className="w-3 h-3" />
                  {mission.location || 'Localização não informada'}
                </p>
                {mission.regional_id && (
                  <p className="text-brand-600 text-[10px] font-bold flex items-center gap-1.5">
                    <Globe className="w-3 h-3" />
                    {regionals.find(r => r.id === mission.regional_id)?.name || 'N/A'}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-50">
                <button 
                  onClick={() => onMissionSelect(mission.id)}
                  className="w-full bg-slate-50 text-slate-600 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-600 hover:text-white transition-all active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <Layout className="w-3.5 h-3.5" />
                  Planejamento
                </button>
              </div>
            </motion.div>
          ))}
          {filteredMissions.length === 0 && (
            <div className="col-span-full py-12 text-center bg-blue-50/50 rounded-3xl border border-dashed border-blue-200">
              <Globe className="w-12 h-12 text-blue-200 mx-auto mb-3" />
              <p className="text-blue-400 font-medium">Nenhuma missão encontrada.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredRegionals.map(regional => (
            <motion.div 
              key={regional.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-lg transition-all group"
            >
              <div className="flex items-start justify-between mb-3">
                <div 
                  onClick={() => onRegionalSelect(regional.id)}
                  className="w-10 h-10 bg-brand-50 rounded-xl flex items-center justify-center text-brand-600 group-hover:bg-brand-600 group-hover:text-white transition-colors cursor-pointer"
                  title="Ver Planejamento Regional"
                >
                  <Globe className="w-5 h-5" />
                </div>
                <div className="flex gap-1">
                  <button 
                    onClick={() => onEditRegional(regional)}
                    className="p-1.5 text-slate-300 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-all"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => onDeleteRegional(regional.id)}
                    className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <h3 
                onClick={() => onRegionalSelect(regional.id)}
                className="text-sm font-black text-slate-800 mb-0.5 cursor-pointer hover:text-brand-600 transition-colors truncate"
              >
                {regional.name}
              </h3>
              <p className="text-slate-400 text-[9px] font-bold">
                {missions.filter(m => m.regional_id === regional.id).length} missões
              </p>
              <div className="mt-3 pt-3 border-t border-slate-50">
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRegionalId(regional.id);
                    onTabChange('missions');
                  }}
                  className="w-full bg-brand-50 text-brand-600 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-brand-600 hover:text-white transition-all active:scale-95 flex items-center justify-center gap-1.5"
                >
                  Ver Missão
                </button>
              </div>
            </motion.div>
          ))}
          {filteredRegionals.length === 0 && (
            <div className="col-span-full py-12 text-center bg-blue-50/50 rounded-3xl border border-dashed border-blue-200">
              <Globe className="w-12 h-12 text-blue-200 mx-auto mb-3" />
              <p className="text-blue-400 font-medium">Nenhuma regional encontrada.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AdminView({ 
  users, missions, regionals, actions, sectors, years, accessCodes,
  onAddUser, onEditUser, onDeleteUser, onChangePassword,
  onAddSector, onEditSector, onDeleteSector,
  onAddYear, onEditYear, onDeleteYear,
  onAddRegional, onEditRegional, onDeleteRegional,
  onAddMission, onEditMission, onDeleteMission,
  onGenerateCode, onDeleteCode, onCodesRefreshed,
  handleDatabaseError,
  onResetDatabase,
  onCleanupDuplicates,
  isPrimaryAdmin,
  isAdmin,
  currentUser,
  onCreateFromWop
}: { 
  users: User[], missions: Mission[], regionals: Regional[], actions: Action[], sectors: Sector[], years: Year[], accessCodes: AccessCode[],
  onCreateFromWop: (m: WopMember) => void,
  onAddUser: () => void, onEditUser: (user: User) => void, onDeleteUser: (id: string) => void, onChangePassword: (user: User) => void,
  onAddSector: () => void, onEditSector: (sector: Sector) => void, onDeleteSector: (id: string) => void,
  onAddYear: () => void, onEditYear: (year: Year) => void, onDeleteYear: (id: string) => void,
  onAddRegional: () => void, onEditRegional: (regional: Regional) => void, onDeleteRegional: (id: string) => void,
  onAddMission: () => void, onEditMission: (mission: Mission) => void, onDeleteMission: (id: string) => void,
  onGenerateCode: (role: User['role'], regionalId: string | null, missionId: string | null, sectorId: string | null, maxUses: number, wop?: { estruturaId: string; slug: string | null } | null) => Promise<void>,
  onDeleteCode: (id: string) => void,
  onCodesRefreshed: (codes: AccessCode[]) => void,
  handleDatabaseError: (error: unknown, operationType: OperationType, path: string | null) => void,
  onResetDatabase: () => void,
  onCleanupDuplicates: () => void,
  isPrimaryAdmin: boolean,
  isAdmin: boolean,
  currentUser: User | null
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'users' | 'missions' | 'regionals' | 'sectors' | 'years' | 'codes' | 'wop'>('users');
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [codeRole, setCodeRole] = useState<User['role']>('user');
  const [codeCargo, setCodeCargo] = useState<CodeSelection>(EMPTY_CODE_SELECTION);
  const [wopBusy, setWopBusy] = useState<string | null>(null);
  // Filtro PA/Wop da lista de códigos: o PA envia o pedido, o Wop aprova.
  const [codeWopFilter, setCodeWopFilter] = useState<'todos' | 'pendente' | 'autorizado' | 'problema' | 'sem_cargo'>('todos');
  const codeMatchesWopFilter = (c: AccessCode) => {
    if (codeWopFilter === 'todos') return true;
    if (codeWopFilter === 'sem_cargo') return !c.wop_funcao_slug && !c.wop_no_id;
    if (!c.wop_funcao_slug && !c.wop_no_id) return false;
    if (codeWopFilter === 'problema') return c.wop_status === 'rejeitado' || c.wop_status === 'falhou' || c.wop_status === 'nao_enviado';
    return c.wop_status === codeWopFilter;
  };
  const wopEst = useWopEstrutura(activeTab === 'codes');
  const adminCanAssign = (role: string) => {
    if (isAdmin) return true;
    const order: Record<string, number> = { admin: 4, regional_coordinator: 3, mission_coordinator: 2, sector_coordinator: 1, user: 0 };
    return (order[role] ?? 99) < (order[currentUser?.role || ''] ?? -1);
  };
  const refreshCodeStatus = async () => {
    const ids = accessCodes.filter(c => c.wop_status === 'pendente').map(c => c.id);
    if (!ids.length) return;
    setWopBusy('status');
    await consultarStatusWop(ids);
    const { data } = await supabase.from('access_codes').select('*');
    if (data) onCodesRefreshed(data as any);
    setWopBusy(null);
  };
  const resendToWop = async (c: AccessCode) => {
    if (!c.wop_no_id) return;
    setWopBusy(c.id);
    await solicitarConviteWop(c.id, c.wop_no_id, c.wop_funcao_slug || null);
    const { data } = await supabase.from('access_codes').select('*');
    if (data) onCodesRefreshed(data as any);
    setWopBusy(null);
  };
  const isRegionalCoordinator = currentUser?.role === 'regional_coordinator';
  const isMissionCoordinator = currentUser?.role === 'mission_coordinator';
  const isSectorCoordinator = currentUser?.role === 'sector_coordinator';

  const filteredUsers = users.filter(u => 
    ((u.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
     (u.email || '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-900 tracking-tight">Administração</h2>
          <p className="text-slate-500 text-sm font-medium">Gestão centralizada de usuários e parâmetros do sistema.</p>
        </div>
        <div className="flex items-center gap-2">
          {isPrimaryAdmin && (
            <button 
              onClick={() => {
                if (window.confirm('ATENÇÃO: Isso apagará TODAS as informações do banco de dados. Deseja continuar?')) {
                  onResetDatabase();
                }
              }}
              className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition-all border border-transparent hover:border-rose-100"
              title="Resetar Banco de Dados"
            >
              <Database className="w-5 h-5" />
            </button>
          )}
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Pesquisar..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm focus:ring-2 focus:ring-brand-500 outline-none transition-all shadow-sm"
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto gap-2 border-b border-slate-100 mb-6 custom-scrollbar pb-1">
        {[
          { id: 'users', label: 'Usuários', icon: <Users className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin || isRegionalCoordinator || isMissionCoordinator },
          { id: 'regionals', label: 'Regionais', icon: <Globe className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin },
          { id: 'missions', label: 'Missões', icon: <MapPin className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin || isRegionalCoordinator },
          { id: 'sectors', label: 'Setores', icon: <Layout className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin || isRegionalCoordinator || isMissionCoordinator },
          { id: 'years', label: 'Anos', icon: <Calendar className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin },
          { id: 'codes', label: 'Códigos', icon: <ShieldCheck className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin || isRegionalCoordinator },
          { id: 'wop', label: 'Wop Sh', icon: <Globe className="w-4 h-4" />, show: isAdmin || isPrimaryAdmin || isRegionalCoordinator || isMissionCoordinator }
        ].filter(t => t.show).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 px-6 py-3 text-xs font-black uppercase tracking-widest transition-all relative whitespace-nowrap ${activeTab === tab.id ? 'text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
          >
            {tab.icon}
            {tab.label}
            {activeTab === tab.id && <motion.div layoutId="admin-tab" className="absolute bottom-0 left-0 right-0 h-1 bg-brand-600 rounded-t-full" />}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Usuários</h3>
              <button 
                onClick={onAddUser}
                className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs"
              >
                <Plus className="w-4 h-4" /> Novo Usuário
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredUsers.map(user => (
                <div key={user.id} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center justify-between group hover:shadow-md transition-all">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-brand-600 font-black text-sm border border-slate-100">
                      {user.avatar_url ? <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover rounded-2xl" referrerPolicy="no-referrer" /> : user.name.substring(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{user.name}</p>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate">{({admin:'Administrador',regional_coordinator:'Responsável Regional',mission_coordinator:'Responsável Local',sector_coordinator:'Coordenador',user:'Membro'} as Record<string,string>)[user.role] || user.role}</p>
                    </div>
                  </div>
                    <div className="flex gap-1">
                      <button onClick={() => onChangePassword(user)} className="p-2 text-slate-300 hover:text-amber-500 transition-colors" title="Alterar Senha"><Key className="w-4 h-4" /></button>
                      <button onClick={() => onEditUser(user)} className="p-2 text-slate-300 hover:text-brand-600 transition-colors" title="Editar"><Pencil className="w-4 h-4" /></button>
                      {(user.email !== 'barbosma1@gmail.com') && (
                        <button onClick={() => onDeleteUser(user.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors" title="Excluir"><Trash2 className="w-4 h-4" /></button>
                      )}
                    </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'regionals' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Regionais</h3>
              <button onClick={onAddRegional} className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs">
                <Plus className="w-4 h-4" /> Nova Regional
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {regionals.map(reg => (
                <div key={reg.id} className="bg-white p-5 rounded-2xl border border-slate-100 flex items-center justify-between group">
                  <span className="font-bold text-slate-700 text-sm truncate pr-2">{reg.name}</span>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => onEditRegional(reg)} className="p-2 text-slate-300 hover:text-brand-600 transition-colors"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => onDeleteRegional(reg.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'missions' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Missões</h3>
              <button onClick={onAddMission} className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs">
                <Plus className="w-4 h-4" /> Nova Missão
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {missions.map(mis => (
                <div key={mis.id} className="bg-white p-5 rounded-2xl border border-slate-100 flex items-center justify-between group">
                  <div className="min-w-0 pr-2">
                    <p className="font-bold text-slate-700 text-sm truncate">{mis.name}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{regionals.find(r => r.id === mis.regional_id)?.name || 'Sem Regional'}</p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => onEditMission(mis)} className="p-2 text-slate-300 hover:text-brand-600 transition-colors"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => onDeleteMission(mis.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'sectors' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Setores</h3>
              {(isAdmin || isPrimaryAdmin || isRegionalCoordinator) && (
                <button onClick={onAddSector} className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs">
                  <Plus className="w-4 h-4" /> Novo Setor
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {sectors.map(sec => (
                <div key={sec.id} className="bg-white p-5 rounded-2xl border border-slate-100 flex items-center justify-between group">
                  <span className="font-bold text-slate-700 text-sm truncate pr-2">{sec.name}</span>
                  <div className="flex gap-1 shrink-0">
                    {(isAdmin || isPrimaryAdmin) && (
                      <>
                        <button onClick={() => onEditSector(sec)} className="p-2 text-slate-300 hover:text-brand-600 transition-colors"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => onDeleteSector(sec.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'years' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Ciclos Anuais</h3>
              <button onClick={onAddYear} className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs">
                <Plus className="w-4 h-4" /> Novo Ano
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...years].sort((a,b) => b.year - a.year).map(y => (
                <div key={y.id} className="bg-white p-5 rounded-2xl border border-slate-100 flex items-center justify-between group focus-within:border-brand-200">
                  <span className="font-black text-slate-700 text-xl tracking-tight">{y.year}</span>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => onEditYear(y)} className="p-2 text-slate-300 hover:text-brand-600 transition-colors"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => onDeleteYear(y.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'wop' && (
          <WopMembersPanel onCreate={onCreateFromWop} />
        )}

        {activeTab === 'codes' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-black text-slate-800">Códigos de Convite</h3>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => wopEst.sync()} disabled={wopEst.syncing} className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50">
                  {wopEst.syncing ? 'Sincronizando…' : 'Sincronizar estrutura do Wop'}
                </button>
                {accessCodes.some(c => c.wop_status === 'pendente') && (
                  <button onClick={refreshCodeStatus} disabled={wopBusy === 'status'} className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50">
                    Atualizar status
                  </button>
                )}
              <button onClick={() => setIsGeneratingCode(true)} className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-lg shadow-brand-100 hover:bg-brand-700 transition-all text-xs">
                <Plus className="w-4 h-4" /> Gerar Código
              </button>
              </div>
            </div>
            {(wopEst.msg || (!wopEst.loading && wopEst.nos.length === 0)) && (
              <p className="text-xs font-medium text-slate-500 -mt-2">
                {wopEst.msg || 'A estrutura do Wop ainda não foi carregada no PA. Clique em "Sincronizar estrutura do Wop" para poder escolher cargos.'}
              </p>
            )}

            <AnimatePresence>
              {isGeneratingCode && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="bg-slate-50 p-6 rounded-3xl border border-brand-100 overflow-hidden">
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    if (isSubmittingCode) return;
                    setIsSubmittingCode(true);
                    const fData = new FormData(e.currentTarget);
                    const maxUses = Number(fData.get('max_uses')) || 1;
                    if (codeCargo.guided) {
                      // Modo guiado: nível, regional, missão, área, ministério e nível do membro já definem o código.
                      const no = wopEst.nos.find(n => n.id === codeCargo.noId);
                      if (!codeCargo.ready || !no || !codeCargo.role) {
                        setIsSubmittingCode(false);
                        window.alert('Preencha todos os passos: abrangência, missão, área, ministério e nível.');
                        return;
                      }
                      // Setor do PA ligado ao ministério escolhido (pelo nome do nó), para o convidado já cair no setor certo.
                      const setor = sectors.find(x => x.wop_no_nome && x.wop_no_nome === no.nome);
                      await onGenerateCode(
                        codeCargo.role as any, codeCargo.regionalId || null, codeCargo.missionId || null,
                        setor ? String(setor.id) : null, maxUses,
                        { estruturaId: no.id, slug: codeCargo.funcaoSlug || null }
                      );
                      setCodeCargo(EMPTY_CODE_SELECTION);
                      setIsGeneratingCode(false);
                      setIsSubmittingCode(false);
                      return;
                    }
                    const cargo = wopEst.funcoes.find(f => f.slug === codeCargo.funcaoSlug);
                    const no = wopEst.nos.find(n => n.id === codeCargo.noId);
                    if (cargo && !no) {
                      setIsSubmittingCode(false);
                      window.alert('Escolha o lugar na estrutura para este cargo.');
                      return;
                    }
                    const noMission = no?.pa_mission_id || null;
                    const noRegional = no?.pa_regional_id || (noMission ? (missions.find(m => String(m.id) === String(noMission))?.regional_id as any) || null : null);
                    await onGenerateCode(
                      (cargo ? cargo.nivel_sugerido : fData.get('role')) as any,
                      cargo ? noRegional : (fData.get('regional_id') as any || null),
                      cargo ? noMission : (fData.get('mission_id') as any || null),
                      fData.get('sector_id') as any || null,
                      maxUses,
                      cargo && no ? { estruturaId: no.id, slug: cargo.slug } : null
                    );
                    setCodeCargo(EMPTY_CODE_SELECTION);
                    setIsGeneratingCode(false);
                    setIsSubmittingCode(false);
                  }} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <WopCodeFields
                      nos={wopEst.nos} funcoes={wopEst.funcoes} pais={wopEst.pais} missions={missions as any} regionals={regionals}
                      me={currentUser as any} isAdmin={isAdmin || isPrimaryAdmin} canAssignRole={adminCanAssign}
                      value={codeCargo} onChange={setCodeCargo}
                    />
                    {!codeCargo.guided && !codeCargo.funcaoSlug && (<>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">Nível</label>
                      <select name="role" className="w-full px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 outline-none" value={codeRole} onChange={e => setCodeRole(e.target.value as any)}>
                        <option value="user">Membro</option>
                        <option value="sector_coordinator">Coordenador</option>
                        <option value="mission_coordinator">Responsável Local</option>
                        <option value="regional_coordinator">Responsável Regional</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">Regional</label>
                      <select name="regional_id" className="w-full px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 outline-none">
                        <option value="">Nenhuma</option>
                        {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                    </>)}
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">Usos</label>
                      <input name="max_uses" type="number" defaultValue="1" className="w-full px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 outline-none" />
                    </div>
                    <div className="flex items-end gap-2">
                      <button type="submit" disabled={isSubmittingCode} className="flex-1 bg-brand-600 text-white font-bold py-2 rounded-xl text-xs hover:bg-brand-700 transition-all">Gerar</button>
                      <button type="button" onClick={() => setIsGeneratingCode(false)} className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-600">Cancelar</button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap items-center gap-2">
              {([['todos', 'Todos'], ['pendente', 'Aguardando Wop'], ['autorizado', 'Autorizados pelo Wop'], ['problema', 'Rejeitados / não enviados'], ['sem_cargo', 'Só nível (sem cargo)']] as const).map(([k, t]) => (
                <button key={k} type="button" onClick={() => setCodeWopFilter(k)}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${codeWopFilter === k ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>{t}</button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {accessCodes.filter(codeMatchesWopFilter).map(code => (
                <div key={code.id} className="bg-white p-5 rounded-2xl border border-slate-100 flex items-center justify-between group">
                  <div className="flex items-center gap-3">
                    <div className="px-3 py-1.5 bg-brand-50 text-brand-700 rounded-lg font-mono font-black text-xs tracking-widest">{code.code}</div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase text-slate-500 truncate">{code.wop_funcao_slug ? (wopEst.funcoes.find(f => f.slug === code.wop_funcao_slug)?.nome || code.wop_funcao_slug) : ({ admin: 'Administrador', regional_coordinator: 'Responsável Regional', mission_coordinator: 'Responsável Local', sector_coordinator: 'Coordenador', user: 'Membro' } as Record<string, string>)[code.role]}</p>
                      {code.wop_no_id && <p className="text-[9px] font-bold text-slate-400 truncate">{wopEst.nos.find(n => n.id === code.wop_no_id)?.nome || ''}</p>}
                      <p className="text-[9px] font-bold text-slate-400">{code.current_uses} / {code.max_uses} usos</p>
                      {(code.wop_funcao_slug || code.wop_no_id) && <WopStatusBadge status={code.wop_status} msg={code.wop_msg} />}
                      {code.wop_no_id && (code.wop_status === 'falhou' || code.wop_status === 'nao_enviado') && (
                        <button onClick={() => resendToWop(code)} disabled={wopBusy === code.id} className="block mt-1 text-[10px] font-bold text-brand-600 hover:underline disabled:opacity-50">Reenviar ao Wop</button>
                      )}
                    </div>
                  </div>
                  <button onClick={() => onDeleteCode(code.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SidebarLink({ icon, label, active, onClick, collapsed = false }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void, collapsed?: boolean }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all relative group ${
        active 
          ? 'bg-brand-400 text-brand-950 shadow-lg shadow-black/20' 
          : 'text-brand-100 hover:bg-white/10 hover:text-white'
      } ${collapsed ? 'justify-center px-0' : ''}`}
      title={collapsed ? label : ''}
    >
      <div className={`flex-shrink-0 transition-transform group-hover:scale-110 ${active ? 'text-brand-950' : 'text-brand-300 group-hover:text-white'}`}>
        {icon}
      </div>
      {!collapsed && <span className="truncate">{label}</span>}
      {active && !collapsed && (
        <motion.div 
          layoutId="active-pill"
          className="absolute right-2 w-1.5 h-1.5 rounded-full bg-brand-950/40"
        />
      )}
    </button>
  );
}

function ProfileView({ 
  currentUser, 
  userEmail, 
  missions, 
  accessCodeInput,
  setAccessCodeInput,
  onApplyAccessCode,
  onExportToExcel,
  onEditProfile,
  loading
}: { 
  currentUser: User | null, 
  userEmail: string | null,
  missions: Mission[],
  accessCodeInput: string,
  setAccessCodeInput: (val: string) => void,
  onApplyAccessCode: () => void,
  onExportToExcel: () => void,
  onEditProfile?: () => void,
  loading: boolean
}) {
  return (
    <div className="space-y-8 py-6 max-w-4xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-900 tracking-tight">Meu Perfil</h2>
          <p className="text-slate-500 text-sm font-medium mt-1">Gerencie suas informações e configurações do sistema.</p>
        </div>
        <button 
          onClick={onExportToExcel}
          className="flex items-center justify-center gap-3 px-6 py-3 bg-emerald-50 text-emerald-700 rounded-2xl hover:bg-emerald-600 hover:text-white transition-all group border border-emerald-100 font-bold text-xs uppercase tracking-widest active:scale-95 shadow-sm"
        >
          <FileSpreadsheet className="w-5 h-5 group-hover:scale-110 transition-transform" />
          <span>Exportar Dados (Excel)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-brand-50/20 rounded-full blur-3xl -mr-16 -mt-16" />
          
          <div className="relative z-10">
            <div className="relative group mx-auto mb-6 w-24 h-24">
              <div className="w-24 h-24 bg-brand-100 rounded-[2rem] flex items-center justify-center text-brand-600 text-3xl font-black shadow-lg shadow-brand-50 rotate-3 transition-transform group-hover:rotate-0 overflow-hidden">
                {currentUser?.avatar_url || currentUser?.avatar ? (
                  <img src={currentUser.avatar_url || currentUser?.avatar || ''} alt={currentUser?.name} className="w-full h-full object-cover rounded-[2rem]" referrerPolicy="no-referrer" />
                ) : (
                  (currentUser?.name || userEmail || 'U').substring(0, 2).toUpperCase()
                )}
              </div>
              <button 
                onClick={() => onEditProfile && onEditProfile()}
                className="absolute inset-0 flex items-center justify-center bg-brand-900/40 rounded-[2rem] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white"
              >
                <div className="p-2 bg-white/20 backdrop-blur-md rounded-full">
                  <Plus className="w-6 h-6" />
                </div>
              </button>
            </div>
            <h3 className="text-xl font-display font-black text-slate-900">{currentUser?.name}</h3>
            <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mt-1 inline-block px-3 py-1 bg-slate-50 rounded-full border border-slate-100">
              {currentUser?.role === 'admin' ? 'Administrador' : 
               currentUser?.role === 'regional_coordinator' ? 'Responsável Regional' :
               currentUser?.role === 'mission_coordinator' ? 'Responsável Local' :
               currentUser?.role === 'sector_coordinator' ? 'Coordenador' : 'Membro'}
            </p>
            
            <div className="mt-8 space-y-4 max-w-xs mx-auto">
              <div className="flex flex-col items-center p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-slate-400 font-black uppercase tracking-widest text-[9px] mb-1">E-mail de Acesso</span>
                <span className="text-slate-700 font-bold text-sm truncate w-full">{userEmail}</span>
              </div>
              <div className="flex flex-col items-center p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <span className="text-slate-400 font-black uppercase tracking-widest text-[9px] mb-1">Missão Atual</span>
                <span className="text-slate-700 font-bold text-sm truncate w-full">{missions.find(m => m.id === currentUser?.mission_id)?.name || 'Nenhuma Missão Vinculada'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl flex flex-col justify-center">
          <div className="text-center">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-600 mx-auto mb-6 shadow-inner">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-display font-black text-slate-900 mb-2">Resgatar Acesso</h3>
            <p className="text-slate-500 text-xs font-medium mb-8 leading-relaxed">Possui um código de convite? Insira-o abaixo para vincular sua conta a uma missão ou setor específico.</p>
            
            <div className="space-y-4 max-w-xs mx-auto">
              <input 
                type="text" 
                placeholder="CÓDIGO"
                value={accessCodeInput}
                onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                className="w-full px-6 py-5 bg-slate-50 border-2 border-slate-100 rounded-2xl text-center text-xl font-black tracking-[0.3em] focus:bg-white focus:border-brand-500 outline-none transition-all placeholder:tracking-normal placeholder:font-bold placeholder:text-slate-300 shadow-inner uppercase"
              />
              <button 
                onClick={onApplyAccessCode}
                disabled={loading || !accessCodeInput.trim()}
                className="w-full bg-brand-600 text-white font-black uppercase tracking-widest text-xs py-5 rounded-2xl shadow-xl shadow-brand-100 hover:bg-brand-700 transition-all active:scale-95 disabled:opacity-50 disabled:grayscale flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {loading ? 'Validando...' : 'Ativar Código'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlanningView({ 
  selectedGoal, goals, isAdmin, currentUser, onEditGoal, onDeleteGoal,
  actionSearch, setActionSearch, selectedMission, setSelectedMission,
  setSelectedGoal, selectedSector, setSelectedSector, selectedYear, setSelectedYear,
  missions, filteredGoals, filteredSectors, years, onAddGoal, onAddAction,
  filteredActions, onActionClick, toggleActionStatus, onEditAction, onDeleteAction,
  expandedAction, setExpandedAction, onAddTask, onEditTask, onDeleteTask, toggleTaskStatus,
  setModalMissionId, setModalSectorId, setModalGoalId,
  canManageMission, canManageGoal, canManageSector, canManageAction, canManageTask,
  globalMissionId, setGlobalMissionId, globalSectorId, setGlobalSectorId,
  globalRegionalId, setGlobalRegionalId, regionals
}: {
  selectedGoal: string | null,
  goals: Goal[],
  isAdmin: boolean,
  currentUser: User | null,
  onEditGoal: (goal: Goal) => void,
  onDeleteGoal: (id: string) => void,
  actionSearch: string,
  setActionSearch: (val: string) => void,
  selectedMission: string | null,
  setSelectedMission: (val: string | null) => void,
  setSelectedGoal: (val: string | null) => void,
  selectedSector: string | null,
  setSelectedSector: (val: string | null) => void,
  selectedYear: string | null,
  setSelectedYear: (val: string | null) => void,
  missions: Mission[],
  filteredGoals: Goal[],
  filteredSectors: Sector[],
  years: Year[],
  onAddGoal: () => void,
  onAddAction: () => void,
  filteredActions: Action[],
  onActionClick: (id: string) => void,
  toggleActionStatus: (id: string, status: string) => void,
  onEditAction: (action: Action) => void,
  onDeleteAction: (id: string) => void,
  expandedAction: string | null,
  setExpandedAction: (id: string | null) => void,
  onAddTask: (actionId: string) => void,
  onEditTask: (task: Task) => void,
  onDeleteTask: (id: string) => void,
  toggleTaskStatus: (id: string, status: string) => void,
  setModalMissionId: (id: string | null) => void,
  setModalSectorId: (id: string | null) => void,
  setModalGoalId: (id: string | null) => void,
  canManageMission: (id: string) => boolean,
  canManageGoal: (goal: Goal) => boolean,
  canManageSector: (id: string, missionId?: string) => boolean,
  canManageAction: (action: Action) => boolean,
  canManageTask: (task: Task, action?: Action) => boolean,
  globalRegionalId: string | null,
  setGlobalRegionalId: (id: string | null) => void,
  globalMissionId: string | null,
  setGlobalMissionId: (id: string | null) => void,
  globalSectorId: string | null,
  setGlobalSectorId: (id: string | null) => void,
  regionals: Regional[]
}) {
  const [taskSortBy, setTaskSortBy] = useState<'creation' | 'status' | 'date'>('creation');

  return (
    <>
      {/* Global Filter Indicator */}
      {(globalMissionId || globalSectorId || globalRegionalId) && (
        <div className="mb-6 flex items-center gap-4 bg-brand-50 p-4 rounded-3xl border border-brand-100 shadow-sm">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-brand-600" />
            <span className="text-xs font-bold text-brand-900">Filtros Ativos:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {globalRegionalId && (
              <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2">
                Regional: {regionals.find(r => r.id === globalRegionalId)?.name}
                <button onClick={() => setGlobalRegionalId(null)} className="hover:text-rose-500"><X className="w-3 h-3" /></button>
              </span>
            )}
            {globalMissionId && (
              <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2">
                Missão: {missions.find(m => m.id === globalMissionId)?.name}
                <button onClick={() => setGlobalMissionId(null)} className="hover:text-rose-500"><X className="w-3 h-3" /></button>
              </span>
            )}
            {globalSectorId && (
              <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2">
                Setor: {filteredSectors.find(s => s.id === globalSectorId)?.name}
                <button onClick={() => setGlobalSectorId(null)} className="hover:text-rose-500"><X className="w-3 h-3" /></button>
              </span>
            )}
          </div>
          <button 
            onClick={() => { setGlobalMissionId(null); setGlobalSectorId(null); setGlobalRegionalId(null); }}
            className="ml-auto text-[10px] font-black text-brand-600 uppercase tracking-widest hover:text-rose-600 transition-colors"
          >
            Limpar Tudo
          </button>
        </div>
      )}
      {/* Control Bar: Search & Filters */}
      <div className="bg-white rounded-[2.5rem] p-4 md:p-6 border border-slate-100 shadow-xl shadow-slate-200/40 mb-12">
        <div className="flex flex-col xl:flex-row gap-6">
          {/* Search Section - More prominent and beautiful */}
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-5 flex items-center pointer-events-none">
              <Search className="w-5 h-5 text-slate-400 group-focus-within:text-brand-500 transition-colors" />
            </div>
            <input 
              type="text" 
              placeholder="Pesquisar por título, descrição ou responsável..." 
              value={actionSearch}
              onChange={(e) => setActionSearch(e.target.value)}
              className="w-full pl-14 pr-6 py-4 bg-slate-50 border-2 border-transparent rounded-[1.5rem] text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:bg-white focus:border-brand-500/20 focus:ring-4 focus:ring-brand-500/5 outline-none transition-all shadow-inner"
            />
            {actionSearch && (
              <button 
                onClick={() => setActionSearch('')}
                className="absolute inset-y-0 right-4 flex items-center text-slate-400 hover:text-rose-500 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Filters Section */}
          <div className="flex flex-col gap-4 w-full xl:w-auto">
            <div className="flex flex-col gap-3">
              {/* Row 1: Regionals, Missions and Goals */}
              <div className="flex flex-wrap items-center gap-3 bg-slate-50/80 p-3 rounded-[1.5rem] border border-slate-100 shadow-sm">
                <div className="flex items-center gap-2 min-w-[140px] px-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <select 
                    className="bg-transparent py-1 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors w-full"
                    value={globalRegionalId || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setGlobalRegionalId(val);
                      setSelectedMission(null);
                      setSelectedGoal(null);
                      setSelectedSector(null);
                    }}
                  >
                    <option value="">Regionais</option>
                    {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
                
                <div className="hidden sm:block w-px h-4 bg-slate-200" />
                
                <div className="flex items-center gap-2 min-w-[140px] px-2">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <select 
                    className="bg-transparent py-1 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors w-full"
                    value={selectedMission || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setSelectedMission(val);
                      setSelectedGoal(null);
                      setSelectedSector(null);
                    }}
                  >
                    <option value="">Missões</option>
                    {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>

                <div className="hidden sm:block w-px h-4 bg-slate-200" />

                <div className="flex items-center gap-2 min-w-[180px] flex-1 lg:flex-none px-2">
                  <Target className="w-3.5 h-3.5 text-slate-400" />
                  <select 
                    className="bg-transparent py-1 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors w-full truncate"
                    value={selectedGoal || ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setSelectedGoal(val);
                      setSelectedSector(null);
                    }}
                  >
                    <option value="">Todas Metas</option>
                    {filteredGoals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
                  </select>
                </div>
                
                {selectedGoal && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-brand-50 rounded-xl border border-brand-100 ml-auto lg:ml-0">
                    <UserIcon className="w-3.5 h-3.5 text-brand-600" />
                    <span className="text-[9px] font-bold text-brand-700 uppercase tracking-wider whitespace-nowrap">
                      {goals.find(g => g.id === selectedGoal)?.responsible_name || 'Sem Responsável'}
                    </span>
                    <div className="w-px h-3 bg-brand-200 mx-1" />
                    {(() => {
                      const goal = goals.find(g => g.id === selectedGoal);
                      return goal && canManageGoal(goal) ? (
                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => onEditGoal(goal)}
                            className="p-1 text-brand-400 hover:text-brand-700 transition-colors"
                            title="Editar Meta"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button 
                            onClick={() => onDeleteGoal(selectedGoal)}
                            className="p-1 text-brand-400 hover:text-rose-600 transition-colors"
                            title="Excluir Meta"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ) : null;
                    })()}
                  </div>
                )}
              </div>

              {/* Row 2: Sectors and Years (Below Metas) */}
              <div className="flex flex-wrap items-center gap-3 bg-slate-50/50 p-2 rounded-[1.25rem] border border-slate-100/50">
                <div className="flex items-center gap-2 min-w-[150px] px-2">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                  <SearchableSelect 
                    options={filteredSectors} 
                    value={selectedSector} 
                    onChange={setSelectedSector} 
                    placeholder="Filtrar por Setor"
                    className="w-full"
                  />
                </div>
                <div className="hidden sm:block w-px h-4 bg-slate-200" />
                <div className="flex items-center gap-2 min-w-[100px] px-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <select 
                    className="bg-transparent py-1 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors w-full"
                    value={selectedYear || ''}
                    onChange={(e) => setSelectedYear(e.target.value || null)}
                  >
                    <option value="">Anos</option>
                    {[...years].sort((a, b) => b.year - a.year).map(y => <option key={y.id} value={y.id}>{y.year}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-3">
              {((selectedMission && canManageMission(selectedMission)) || isAdmin) && (
                <button 
                  onClick={onAddGoal} 
                  className="flex-1 bg-white border-2 border-slate-100 text-slate-700 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.15em] hover:border-brand-200 hover:text-brand-600 transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova Meta</span>
                </button>
              )}
              {((selectedMission && canManageMission(selectedMission)) || isAdmin || (selectedSector && canManageSector(selectedSector, selectedMission || undefined))) && (
                <button 
                  onClick={onAddAction} 
                  className="flex-1 bg-brand-600 text-white px-4 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-[0.15em] hover:bg-brand-700 transition-all shadow-lg shadow-brand-200/50 active:scale-95 flex items-center justify-center gap-2"
                >
                  <Target className="w-4 h-4" />
                  <span>Nova Ação</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {filteredActions.map((action) => (
          <motion.div 
            key={action.id} 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-3xl border border-slate-100 shadow-sm hover:shadow-lg transition-all overflow-hidden group relative"
          >
            <div className="p-5 flex flex-col lg:flex-row items-start gap-4 cursor-pointer relative z-10" onClick={() => onActionClick(action.id)}>
              <div className="flex items-center gap-4 w-full lg:w-auto">
                <button 
                  onClick={(e) => { 
                    e.stopPropagation(); 
                    if (isAdmin || currentUser?.id === action.responsible_id) {
                      toggleActionStatus(action.id, action.status); 
                    }
                  }} 
                  className={`flex-shrink-0 w-8 h-8 rounded-xl border-2 flex items-center justify-center transition-all ${
                    !(isAdmin || currentUser?.id === action.responsible_id) ? 'cursor-default' : 'hover:scale-110 active:scale-90 shadow-sm'
                  } ${
                    action.status === 'realizado' ? 'bg-emerald-500 border-emerald-500 text-white' : 
                    action.status === 'fazendo' ? 'bg-brand-600 border-brand-600 text-white' :
                    action.status === 'impedido' ? 'bg-amber-500 border-amber-500 text-white' :
                    action.status === 'cancelado' ? 'bg-rose-500 border-rose-500 text-white' :
                    'bg-white border-slate-200 text-transparent'
                  }`}
                >
                  {action.status === 'realizado' && <CheckCircle2 className="w-5 h-5" />}
                  {action.status === 'fazendo' && <Clock className="w-5 h-5" />}
                  {action.status === 'impedido' && <AlertCircle className="w-5 h-5" />}
                  {action.status === 'cancelado' && <X className="w-5 h-5" />}
                </button>
                <div className="lg:hidden flex-1 truncate">
                  <h3 className={`font-display font-black text-sm leading-tight truncate ${action.status === 'realizado' ? 'line-through text-slate-300' : 'text-slate-900'}`}>{action.title}</h3>
                </div>
              </div>
              
              <div className="flex-1 min-w-0 w-full">
                <div className="hidden lg:flex items-center gap-3 mb-2">
                  <h3 className={`font-display font-black text-base leading-tight group-hover:text-brand-600 transition-colors ${action.status === 'realizado' ? 'line-through text-slate-300' : 'text-slate-900'}`}>{action.title}</h3>
                  <span className={`text-[8px] uppercase font-black tracking-widest px-2 py-0.5 rounded-lg border border-current/10 ${
                    action.status === 'realizado' ? 'bg-emerald-50 text-emerald-700' : 
                    action.status === 'fazendo' ? 'bg-brand-50 text-brand-700' :
                    action.status === 'impedido' ? 'bg-amber-50 text-amber-700' :
                    action.status === 'cancelado' ? 'bg-rose-50 text-rose-700' :
                    'bg-slate-50 text-slate-500'
                  }`}>
                    {action.status}
                  </span>
                </div>
                
                <p className="text-slate-400 text-xs mb-4 line-clamp-1 font-medium">"{action.description}"</p>
                
                <div className="flex flex-wrap gap-2 text-[8px] font-black uppercase tracking-wider">
                  <span className="flex items-center gap-1.5 text-brand-600 bg-brand-50 px-2 py-1 rounded-xl border border-brand-100">
                    <Globe className="w-3 h-3" /> 
                    {missions.find(m => m.id === action.mission_id)?.name || 'Sem Missão'}
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-400 bg-slate-50 px-2 py-1 rounded-xl border border-slate-100">
                    <Calendar className="w-3 h-3 text-brand-400" /> 
                    {formatDateForDisplay(action.due_date)}
                  </span>
                  <span className="flex items-center gap-1.5 text-brand-700 bg-brand-50 px-2 py-1 rounded-xl border border-brand-100">
                    <Users className="w-3 h-3 text-brand-600" /> 
                    {action.responsible_name}
                  </span>
                </div>
              </div>
              
              <div className="flex flex-row lg:flex-col items-center lg:items-end w-full lg:w-auto gap-3 border-t lg:border-t-0 pt-3 lg:pt-0 mt-2 lg:mt-0 border-slate-50">
                <div className="flex gap-1">
                  {canManageAction(action) && (
                    <button 
                      onClick={(e) => { e.stopPropagation(); setModalSectorId(action.sector_id); onEditAction(action); }}
                      className="p-1.5 text-slate-300 hover:text-brand-600 rounded-lg transition-all"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  <div className={`p-1.5 rounded-lg bg-slate-50 text-slate-300 transition-transform duration-300 ${expandedAction === action.id ? 'rotate-180 text-brand-600 bg-brand-50' : ''}`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </div>
            </div>
            
            <AnimatePresence>
              {expandedAction === action.id && (
                <motion.div 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="border-t border-slate-50 bg-slate-50/30 p-8 space-y-4"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest">Atividades da Ação</h4>
                      <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200">
                        <button 
                          onClick={(e) => { e.stopPropagation(); setTaskSortBy('creation'); }}
                          className={`px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-tight rounded-md transition-all ${taskSortBy === 'creation' ? 'bg-brand-50 text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                        >
                          Criação
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); setTaskSortBy('status'); }}
                          className={`px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-tight rounded-md transition-all ${taskSortBy === 'status' ? 'bg-brand-50 text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                        >
                          Status
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); setTaskSortBy('date'); }}
                          className={`px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-tight rounded-md transition-all ${taskSortBy === 'date' ? 'bg-brand-50 text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                        >
                          Data
                        </button>
                      </div>
                    </div>
                    {canManageAction(action) && (
                      <button 
                        onClick={(e) => { e.stopPropagation(); onAddTask(action.id); }} 
                        className="text-brand-600 text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:text-brand-700 transition-colors"
                      >
                        <Plus className="w-4 h-4" /> Adicionar Atividade
                      </button>
                    )}
                  </div>
                  
                  {(action.tasks || []).slice().sort((a, b) => {
                    if (taskSortBy === 'status') return a.status.localeCompare(b.status);
                    if (taskSortBy === 'date') return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
                    const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
                    const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
                    return dateA - dateB;
                  }).map(task => (
                    <div key={task.id} className="bg-white p-3 rounded-xl border border-slate-100 flex flex-col sm:flex-row items-start sm:items-center gap-3 group/task hover:border-brand-200 transition-all shadow-sm">
                      <div className="flex items-center gap-3 w-full sm:w-auto">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            if (canManageTask(task, action)) {
                              toggleTaskStatus(task.id, task.status);
                            }
                          }}
                          className={`flex-shrink-0 w-5 h-5 rounded-lg border-2 flex items-center justify-center transition-all ${
                            !canManageTask(task, action) ? 'cursor-default' : 'hover:scale-110'
                          } ${
                            task.status === 'realizado' ? 'bg-emerald-500 border-emerald-500 text-white' : 
                            task.status === 'fazendo' ? 'bg-brand-600 border-brand-600 text-white' :
                            task.status === 'impedido' ? 'bg-amber-500 border-amber-500 text-white' :
                            task.status === 'cancelado' ? 'bg-rose-500 border-rose-500 text-white' :
                            'bg-white border-slate-200 text-transparent'
                          }`}
                        >
                          {task.status === 'realizado' && <CheckCircle2 className="w-3 h-3" />}
                          {task.status === 'fazendo' && <Clock className="w-3 h-3" />}
                          {task.status === 'impedido' && <AlertCircle className="w-3 h-3" />}
                          {task.status === 'cancelado' && <X className="w-3 h-3" />}
                        </button>
                        <div className="sm:hidden flex-1 min-w-0">
                          <span className={`text-xs font-bold truncate block ${task.status === 'realizado' ? 'line-through text-slate-300' : 'text-slate-900'}`}>{task.title}</span>
                        </div>
                      </div>
                      
                      <div className="flex-1 min-w-0 w-full">
                        <div className="hidden sm:flex items-center gap-2 mb-0.5">
                          <span className={`text-xs font-bold truncate ${task.status === 'realizado' ? 'line-through text-slate-300' : 'text-slate-900'}`}>{task.title}</span>
                          <span className={`text-[7px] uppercase font-black tracking-widest px-1.5 py-0.5 rounded-md ${
                            task.status === 'realizado' ? 'bg-emerald-50 text-emerald-700' : 
                            task.status === 'fazendo' ? 'bg-brand-50 text-brand-700' :
                            task.status === 'impedido' ? 'bg-amber-50 text-amber-700' :
                            task.status === 'cancelado' ? 'bg-rose-50 text-rose-700' :
                            'bg-slate-50 text-slate-400'
                          }`}>
                            {task.status}
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-3 text-[9px] font-bold text-slate-400">
                          <div className="flex items-center gap-1 px-1.5 bg-slate-50 rounded-lg">
                            <CalendarDays className="w-3 h-3 text-brand-400" />
                            <span>{formatDateForDisplay(task.start_date)}</span>
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex gap-1 ml-auto">
                        {canManageTask(task, action) && (
                          <>
                            <button onClick={(e) => { e.stopPropagation(); setModalMissionId(action.mission_id || null); onEditTask(task); }} className="p-1 px-2 text-slate-300 hover:text-brand-600 transition-colors">
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); onDeleteTask(task.id); }} className="p-1 px-2 text-slate-300 hover:text-rose-500 transition-colors">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  
                  {(action.tasks || []).length === 0 && (
                    <div className="py-10 text-center bg-white/50 rounded-2xl border border-dashed border-slate-200">
                      <p className="text-slate-400 text-xs font-medium">Nenhuma atividade vinculada a esta ação.</p>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ))}
        
        {(filteredActions || []).length === 0 && (
          <div className="py-20 text-center bg-white rounded-[2.5rem] border border-dashed border-slate-200">
            <Inbox className="w-16 h-16 text-slate-200 mx-auto mb-4" />
            <h3 className="text-xl font-display font-bold text-slate-900 mb-2">Nenhuma ação encontrada</h3>
            <p className="text-slate-400 text-sm font-medium">Tente ajustar seus filtros ou pesquisar por outro termo.</p>
          </div>
        )}
      </div>
    </>
  );
}

function KanbanView({ 
  actions, 
  tasks,
  currentUser, 
  isAdmin, 
  onActionClick, 
  onTaskClick,
  sectors, 
  missions,
  onToggleActionStatus,
  onToggleTaskStatus,
  globalMissionId,
  setGlobalMissionId,
  globalSectorId,
  setGlobalSectorId,
  globalRegionalId,
  setGlobalRegionalId,
  regionals,
  searchTerm,
  setSearchTerm,
  viewType,
  setViewType
}: { 
  actions: Action[], 
  tasks: Task[],
  currentUser: User | null, 
  isAdmin: boolean, 
  onActionClick: (id: string) => void, 
  onTaskClick: (task: Task) => void,
  sectors: Sector[], 
  missions: Mission[],
  onToggleActionStatus: (id: string, status: Action['status']) => void,
  onToggleTaskStatus: (id: string, status: string) => void,
  globalMissionId: string | null,
  setGlobalMissionId: (id: string | null) => void,
  globalSectorId: string | null,
  setGlobalSectorId: (id: string | null) => void,
  globalRegionalId: string | null,
  setGlobalRegionalId: (id: string | null) => void,
  regionals: Regional[],
  searchTerm: string,
  setSearchTerm: (val: string) => void,
  viewType: 'actions' | 'tasks',
  setViewType: (val: 'actions' | 'tasks') => void
}) {
  const statuses: Action['status'][] = ['a realizar', 'impedido', 'fazendo', 'realizado', 'cancelado'];
  
  // Drag to scroll logic
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDraggingScroll, setIsDraggingScroll] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  const onMouseDown = (e: React.MouseEvent) => {
    // Only drag to scroll if not clicking on a draggable card
    if ((e.target as HTMLElement).closest('.draggable-card')) return;
    if (!scrollRef.current) return;
    
    setIsDraggingScroll(true);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeft(scrollRef.current.scrollLeft);
  };

  const onMouseLeave = () => {
    setIsDraggingScroll(false);
  };

  const onMouseUp = () => {
    setIsDraggingScroll(false);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingScroll || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 1.5; 
    scrollRef.current.scrollLeft = scrollLeft - walk;
  };
  
  // No longer need internal filteredActions useMemo as it comes from parent
  const filteredActions = actions;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'realizado': return 'bg-emerald-500';
      case 'fazendo': return 'bg-brand-600';
      case 'impedido': return 'bg-amber-500';
      case 'cancelado': return 'bg-rose-500';
      default: return 'bg-slate-400';
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'realizado': return 'bg-emerald-50/30';
      case 'fazendo': return 'bg-brand-50/30';
      case 'impedido': return 'bg-amber-50/30';
      case 'cancelado': return 'bg-rose-50/30';
      default: return 'bg-slate-50/30';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'a realizar': return 'A Realizar';
      case 'impedido': return 'Impedido';
      case 'fazendo': return 'Fazendo';
      case 'realizado': return 'Realizado';
      case 'cancelado': return 'Cancelado';
      default: return status;
    }
  };

  const getSectorColor = (sectorId?: string | number) => {
    if (!sectorId) return { border: 'border-blue-100', bg: 'bg-white', accent: 'bg-blue-400', text: 'text-blue-600' };
    const colors = [
      { border: 'border-blue-200', bg: 'bg-blue-50/30', accent: 'bg-blue-500', text: 'text-blue-600' },
      { border: 'border-emerald-200', bg: 'bg-emerald-50/30', accent: 'bg-emerald-500', text: 'text-emerald-600' },
      { border: 'border-violet-200', bg: 'bg-violet-50/30', accent: 'bg-violet-500', text: 'text-violet-600' },
      { border: 'border-amber-200', bg: 'bg-amber-50/30', accent: 'bg-amber-500', text: 'text-amber-600' },
      { border: 'border-rose-200', bg: 'bg-rose-50/30', accent: 'bg-rose-500', text: 'text-rose-600' },
      { border: 'border-cyan-200', bg: 'bg-cyan-50/30', accent: 'bg-cyan-500', text: 'text-cyan-600' },
      { border: 'border-indigo-200', bg: 'bg-indigo-50/30', accent: 'bg-indigo-500', text: 'text-indigo-600' },
    ];
    const index = String(sectorId).split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length;
    return colors[index];
  };

  const handleDragEnd = (result: DropResult) => {
    const { draggableId, destination, source } = result;

    if (!destination) return;
    
    // Se soltou no mesmo lugar, não faz nada
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    const newStatus = destination.droppableId as Action['status'];
    
    if (viewType === 'actions') {
      const action = actions.find(a => a.id === draggableId);
      if (action && action.status !== newStatus) {
        onToggleActionStatus(draggableId, newStatus);
      }
    } else {
      const task = tasks.find(t => t.id === draggableId);
      if (task && task.status !== newStatus) {
        onToggleTaskStatus(draggableId, newStatus);
      }
    }
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <div className="flex flex-col gap-8 h-full overflow-hidden py-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-900 tracking-tight">Fluxo de Trabalho</h2>
          <p className="text-slate-500 text-sm font-medium mt-1">Gerencie o progresso das {viewType === 'actions' ? 'ações' : 'atividades'} estratégicas em tempo real.</p>
        </div>

        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200 self-start md:self-center">
          <button 
            onClick={() => setViewType('actions')}
            className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${viewType === 'actions' ? 'bg-white text-brand-600 shadow-xl shadow-brand-100/50' : 'text-slate-500 hover:text-slate-900'}`}
          >
            Ações
          </button>
          <button 
            onClick={() => setViewType('tasks')}
            className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${viewType === 'tasks' ? 'bg-white text-brand-600 shadow-xl shadow-brand-100/50' : 'text-slate-500 hover:text-slate-900'}`}
          >
            Atividades
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        {/* Global Filter Indicator */}
        {(globalMissionId || globalSectorId || globalRegionalId) && (
          <div className="flex items-center gap-4 bg-brand-50 p-4 rounded-3xl border border-brand-100 shadow-sm animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-brand-600" />
              <span className="text-xs font-bold text-brand-900 leading-none">Filtros Ativos:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {globalRegionalId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Regional: {regionals.find(r => r.id === globalRegionalId)?.name}
                  <button onClick={() => setGlobalRegionalId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
              {globalMissionId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Missão: {missions.find(m => m.id === globalMissionId)?.name}
                  <button onClick={() => setGlobalMissionId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
              {globalSectorId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Setor: {sectors.find(s => s.id === globalSectorId)?.name}
                  <button onClick={() => setGlobalSectorId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
            </div>
            <button 
              onClick={() => { setGlobalMissionId(null); setGlobalSectorId(null); setGlobalRegionalId(null); }}
              className="ml-auto text-[10px] font-black text-brand-600 uppercase tracking-widest hover:text-rose-600 transition-colors"
            >
              Limpar Tudo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors min-w-[120px]"
              value={globalRegionalId || ''}
              onChange={(e) => setGlobalRegionalId(e.target.value || null)}
            >
              <option value="">Todas Regionais</option>
              {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <div className="w-px h-4 bg-slate-200 mx-1" />
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors min-w-[120px]"
              value={globalMissionId || ''}
              onChange={(e) => setGlobalMissionId(e.target.value || null)}
            >
              <option value="">Todas Missões</option>
              {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <div className="w-px h-4 bg-slate-200 mx-1" />
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors min-w-[120px]"
              value={globalSectorId || ''}
              onChange={(e) => setGlobalSectorId(e.target.value || null)}
            >
              <option value="">Todos Setores</option>
              {sectors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button 
              onClick={() => setViewType('actions')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'actions' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Ações
            </button>
            <button 
              onClick={() => setViewType('tasks')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'tasks' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Atividades
            </button>
          </div>

          <div className="relative w-64 group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-brand-500 transition-colors" />
            <input 
              type="text" 
              placeholder="Pesquisar no quadro..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-11 pr-4 py-3 bg-white border-2 border-slate-100 rounded-[1.25rem] text-sm font-medium focus:ring-4 focus:ring-brand-50 focus:border-brand-500 outline-none transition-all shadow-sm"
            />
          </div>
          
          <div className="hidden lg:flex flex-wrap gap-2">
            {sectors.slice(0, 3).map(s => {
              const color = getSectorColor(s.id);
              return (
                <div key={s.id} className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-100 shadow-sm">
                  <div className={`w-2 h-2 rounded-full ${color.accent}`} />
                  <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">{s.name}</span>
                </div>
              );
            })}
            {sectors.length > 3 && (
              <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-50 text-slate-400 text-[10px] font-black border border-slate-100">
                +{sectors.length - 3}
              </div>
            )}
          </div>
        </div>
      </div>
      
      <div 
        ref={scrollRef}
        onMouseDown={onMouseDown}
        onMouseLeave={onMouseLeave}
        onMouseUp={onMouseUp}
        onMouseMove={onMouseMove}
        className={`flex gap-4 overflow-x-auto pb-4 custom-scrollbar flex-1 -mx-2 px-2 cursor-${isDraggingScroll ? 'grabbing' : 'grab'} select-none`}
      >
        {statuses.map(status => {
          const columnItems = viewType === 'actions' 
            ? filteredActions.filter(a => a.status === status)
            : tasks.filter(t => t.status === status);

          return (
            <Droppable key={status} droppableId={status}>
              {(provided, snapshot) => (
                <div 
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                className={`flex-shrink-0 w-72 ${getStatusBg(status)} ${snapshot.isDraggingOver ? 'ring-2 ring-brand-400 ring-inset ring-opacity-50' : ''} rounded-[2.5rem] p-4 border border-slate-100 flex flex-col h-full shadow-sm transition-all duration-200`}
              >
                <div className="flex items-center justify-between mb-4 px-2">
                  <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${getStatusColor(status)} shadow-lg shadow-current/20`} />
                    <h3 className="font-display font-black text-slate-900 uppercase text-[10px] tracking-widest">{getStatusLabel(status)}</h3>
                  </div>
                  <span className="bg-white px-2 py-0.5 rounded-xl text-[10px] font-black text-slate-500 border border-slate-100 shadow-sm">
                    {columnItems.length}
                  </span>
                </div>
                
                <div className="flex-1 space-y-3 overflow-y-auto pr-1 custom-scrollbar min-h-[150px]">
                  {columnItems.map((item, index) => {
                    const sectorColor = viewType === 'actions' 
                      ? getSectorColor((item as Action).sector_id)
                      : getSectorColor(actions.find(a => a.id === (item as Task).action_id)?.sector_id);
                    
                    const progress = viewType === 'actions' 
                      ? (((item as Action).tasks || []).length > 0 
                        ? ((item as Action).tasks || []).filter(t => t.status === 'realizado').length / (item as Action).tasks!.length * 100 
                        : 0)
                      : 0;

                    return (
                      <Draggable key={item.id} draggableId={item.id} index={index}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            onClick={() => onActionClick(viewType === 'actions' ? item.id : (item as Task).action_id)}
                            style={{
                              ...provided.draggableProps.style
                            }}
                            className={`draggable-card group bg-white p-4 rounded-2xl border border-slate-100 shadow-sm hover:shadow-xl hover:border-brand-500 cursor-pointer relative overflow-hidden active:scale-[0.98] ${snapshot.isDragging ? 'rotate-2 scale-105 shadow-2xl z-50 border-brand-500' : ''}`}
                          >
                            <div className={`absolute left-0 top-0 bottom-0 w-1 ${sectorColor.accent}`} />
                            
                            {viewType === 'actions' ? (
                              /* Action Card Content */
                              <>
                                <div className="flex justify-between items-start mb-2">
                                  <h4 className="font-display font-black text-slate-900 text-xs group-hover:text-brand-600 transition-colors line-clamp-2 pr-2 leading-tight">{(item as Action).title}</h4>
                                  <div className="flex flex-col items-end gap-1">
                                    <span className={`flex-shrink-0 text-[8px] font-black uppercase px-2 py-0.5 rounded-md ${sectorColor.bg} ${sectorColor.text} border ${sectorColor.border} shadow-sm`}>
                                      {sectors.find(s => s.id === (item as Action).sector_id)?.name || 'Geral'}
                                    </span>
                                    <span className="text-[7px] font-bold text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded-md border border-slate-100 whitespace-nowrap">
                                      {missions.find(m => m.id === (item as Action).mission_id)?.name || 'Sem Missão'}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-2 mb-4">
                                  <div className="flex items-center gap-2 text-[9px] font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                                    <UserIcon className="w-3.5 h-3.5 text-brand-500" />
                                    <span className="truncate max-w-[100px]">{(item as Action).responsible_name}</span>
                                  </div>
                                  <div className="flex items-center gap-2 text-[9px] font-bold text-slate-500 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                                    <Calendar className="w-3.5 h-3.5 text-brand-500" />
                                    {formatDateForDisplay((item as Action).due_date)}
                                  </div>
                                </div>

                                <div className="space-y-2 mb-4">
                                  <div className="flex items-center justify-between text-[8px] font-black text-slate-400 uppercase tracking-widest">
                                    <span>Progresso Operacional</span>
                                    <span className="text-brand-600">{Math.round(progress)}%</span>
                                  </div>
                                  <div className="h-1.5 bg-slate-50 rounded-full overflow-hidden border border-slate-100 p-0.5">
                                    <motion.div 
                                      initial={{ width: 0 }}
                                      animate={{ width: `${progress}%` }}
                                      className={`h-full rounded-full ${progress === 100 ? 'bg-emerald-500' : 'bg-brand-600'} shadow-sm`}
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-4 border-t border-slate-50">
                                  <div className="flex -space-x-2">
                                    {((item as Action).tasks || []).slice(0, 3).map((t, i) => (
                                      <div 
                                        key={t.id} 
                                        title={t.responsible_name}
                                        className={`w-7 h-7 rounded-xl border-2 border-white flex items-center justify-center text-[10px] font-black text-white ${getStatusColor(t.status)} shadow-sm z-[${i}] transition-transform hover:scale-110 hover:z-10`}
                                      >
                                        {t.responsible_name?.substring(0, 1).toUpperCase()}
                                      </div>
                                    ))}
                                    {((item as Action).tasks || []).length > 3 && (
                                      <div className="w-7 h-7 rounded-xl border-2 border-white bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-500 shadow-sm z-0">
                                        +{((item as Action).tasks || []).length - 3}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] font-black text-slate-400">
                                    <CheckSquare className="w-4 h-4 text-brand-500" />
                                    <span>{((item as Action).tasks || []).length}</span>
                                  </div>
                                </div>
                              </>
                            ) : (
                              /* Task Card Content */
                              <>
                                <div className="flex justify-between items-start mb-2">
                                  <div className="min-w-0 flex-1">
                                    <h4 className="font-display font-black text-slate-900 text-xs group-hover:text-brand-600 transition-colors line-clamp-2 pr-2 leading-tight">{(item as Task).title}</h4>
                                    <div className="flex items-center gap-1 mt-1 text-[8px] font-bold text-brand-600/60 uppercase tracking-tight">
                                      <Briefcase className="w-2.5 h-2.5" />
                                      <span className="truncate">{actions.find(a => a.id === (item as Task).action_id)?.title || 'Ação não encontrada'}</span>
                                    </div>
                                  </div>
                                  <span className={`flex-shrink-0 text-[8px] font-black uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200`}>
                                    Atividade
                                  </span>
                                </div>
                                <div className="flex flex-col gap-2 p-2.5 bg-slate-50 rounded-2xl mb-3 text-[9px] font-bold text-slate-500 border border-slate-100 italic">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{formatDateForDisplay((item as Task).start_date)} - {formatDateForDisplay((item as Task).end_date)}</span>
                                  </div>
                                  {Array.isArray((item as Task).checklist) && ((item as Task).checklist as ChecklistItem[]).length > 0 && (
                                    <div className="flex items-center gap-2 text-emerald-600">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{((item as Task).checklist as ChecklistItem[]).filter((i: any) => i.completed).length}/{((item as Task).checklist as ChecklistItem[]).length} itens</span>
                                    </div>
                                  )}
                                </div>
                                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden shadow-inner">
                                  <div 
                                    className="h-full bg-emerald-500 transition-all duration-500" 
                                    style={{ 
                                      width: `${(((item as Task).checklist as ChecklistItem[] || []).filter((i: any) => i.completed).length / Math.max(1, ((item as Task).checklist as ChecklistItem[] || []).length)) * 100}%` 
                                    }} 
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </Draggable>
                    );
                  })}
                  {provided.placeholder}
                  {columnItems.length === 0 && (
                    <div className="py-16 border-2 border-dashed border-slate-200 rounded-[2.5rem] flex flex-col items-center justify-center text-slate-300 gap-4 bg-white/50">
                      <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center shadow-md border border-slate-100">
                        <Target className="w-8 h-8 opacity-20" />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-[0.3em] opacity-40">Vazio</span>
                    </div>
                  )}
                </div>
              </div>
            )}
            </Droppable>
          );
        })}
      </div>
    </div>
  </DragDropContext>
);
}

function TimelineView({ 
  actions, 
  tasks,
  viewType,
  setViewType,
  onActionClick,
  onTaskClick,
  missions,
  sectors,
  globalMissionId,
  setGlobalMissionId,
  globalSectorId,
  setGlobalSectorId,
  globalRegionalId,
  setGlobalRegionalId,
  regionals,
  isAdmin,
  currentUser,
  statusFilter,
  setStatusFilter,
  onOpenDailyTask,
  mySubSectorIds
}: { 
  mySubSectorIds: Set<string>,
  statusFilter: TimelineStatusFilter,
  setStatusFilter: (f: TimelineStatusFilter) => void,
  onOpenDailyTask: (id: string) => void,
  actions: Action[], 
  tasks: Task[],
  viewType: 'actions' | 'tasks',
  setViewType: (val: 'actions' | 'tasks') => void,
  onActionClick: (id: string) => void,
  onTaskClick: (task: Task) => void,
  missions: Mission[],
  sectors: Sector[],
  globalMissionId: string | null,
  setGlobalMissionId: (id: string | null) => void,
  globalSectorId: string | null,
  setGlobalSectorId: (id: string | null) => void,
  globalRegionalId: string | null,
  setGlobalRegionalId: (id: string | null) => void,
  regionals: Regional[],
  isAdmin: boolean,
  currentUser: User | null
}) {
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredItems = useMemo(() => {
    if (viewType === 'actions') {
      let base = actions;
      if (globalMissionId) base = base.filter(a => a.mission_id === globalMissionId);
      if (globalSectorId) base = base.filter(a => a.sector_id === globalSectorId);
      if (globalRegionalId) {
        base = base.filter(a => {
          const mission = missions.find(m => m.id === a.mission_id);
          return mission?.regional_id === globalRegionalId;
        });
      }

      if (!isAdmin) {
        if (currentUser?.role === 'regional_coordinator') {
          const regionalMissions = missions.filter(m => m.regional_id === currentUser.regional_id).map(m => m.id);
          base = base.filter(a => a.mission_id && regionalMissions.includes(a.mission_id));
        } else if (currentUser?.role === 'mission_coordinator' || currentUser?.role === 'sector_coordinator' || currentUser?.role === 'user') {
          base = base.filter(a => a.mission_id === currentUser?.mission_id);
          if (currentUser?.role === 'sector_coordinator') {
            base = base.filter(a => mySubSectorIds.has(String(a.sector_id)));
          }
        }
      }
      return base.map(a => ({ ...a, type: 'action' as const }));
    } else {
      // Tarefas da rotina (sem ação) usam a missão da própria tarefa.
      const actionOf = (t: Task) => actions.find(a => a.id === t.action_id);
      const missionIdOf = (t: Task) => actionOf(t)?.mission_id ?? t.mission_id ?? null;
      let base = tasks;
      if (globalMissionId) base = base.filter(t => missionIdOf(t) === globalMissionId);
      if (globalSectorId) base = base.filter(t => actionOf(t)?.sector_id === globalSectorId);
      if (globalRegionalId) {
        base = base.filter(t => missions.find(m => m.id === missionIdOf(t))?.regional_id === globalRegionalId);
      }

      if (!isAdmin) {
        if (currentUser?.role === 'regional_coordinator') {
          const regionalMissions = missions.filter(m => m.regional_id === currentUser.regional_id).map(m => m.id);
          base = base.filter(t => {
            const mid = missionIdOf(t);
            return !!mid && regionalMissions.includes(mid);
          });
        } else if (currentUser?.role === 'mission_coordinator' || currentUser?.role === 'sector_coordinator' || currentUser?.role === 'user') {
          base = base.filter(t => missionIdOf(t) === currentUser?.mission_id);
          if (currentUser?.role === 'sector_coordinator') {
            base = base.filter(t => {
              const act = actionOf(t);
              return act ? mySubSectorIds.has(String(act.sector_id)) : t.responsible_id === currentUser.id;
            });
          }
        }
      }
      return base.map(t => ({ ...t, type: 'task' as const }));
    }
  }, [actions, tasks, viewType, globalMissionId, globalSectorId, globalRegionalId, isAdmin, currentUser, missions]);

  const getTemporalStatus = (startDateStr: string, endDateStr: string, status: string) => {
    if (status === 'realizado' || status === 'cancelado') return null;
    if (!startDateStr || !endDateStr) return { label: 'Sem prazo', color: 'bg-slate-50 text-slate-500 border-slate-100', priority: 1, icon: <Clock className="w-3 h-3" /> };
    
    // Parse carefully to avoid day shift
    const parseLocal = (s: string) => {
      const parts = s.split('T')[0].split('-');
      return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    };

    const start = parseLocal(startDateStr);
    const end = parseLocal(endDateStr);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);

    if (today < start) return { label: 'Antecipado', color: 'bg-blue-50 text-blue-600 border-blue-100', priority: 1, icon: <Clock className="w-3 h-3" /> };
    if (today >= start && today <= end) return { label: 'No prazo', color: 'bg-emerald-50 text-emerald-600 border-emerald-100', priority: 2, icon: <CheckCircle2 className="w-3 h-3" /> };
    return { label: 'Atrasado', color: 'bg-rose-50 text-rose-600 border-rose-100 font-black animate-pulse', priority: 3, icon: <AlertTriangle className="w-3 h-3" /> };
  };

  const todayKey = new Date().toLocaleDateString('en-CA');
  const weekKey = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toLocaleDateString('en-CA'); })();
  const dayKey = (v?: string | null) => String(v || '').slice(0, 10);
  const matchesStatus = (it: { status: string; dueDate?: string | null }, f: TimelineStatusFilter) => {
    if (f === 'all') return true;
    const d = dayKey(it.dueDate);
    const open = it.status !== 'realizado' && it.status !== 'cancelado';
    if (f === 'atrasado') return open && !!d && d < todayKey;
    if (f === 'hoje') return open && d === todayKey;
    if (f === 'proximos') return open && !!d && d > todayKey && d <= weekKey;
    if (f === 'impedido') return it.status === 'impedido';
    return it.status === 'realizado';
  };

  const baseItems = filteredItems.map(item => {
    const dueDate = item.type === 'action' ? (item as Action).due_date : ((item as Task).due_date || (item as Task).end_date);
    const startDate = item.type === 'action' ? (item as Action).due_date : ((item as Task).start_date || dueDate);
    const temporal = getTemporalStatus(startDate, dueDate, item.status) || { label: 'Concluído', color: 'bg-slate-50 text-slate-500 border-slate-100', priority: 0, icon: <CheckCircle2 className="w-3 h-3" /> };
    return {
      ...item,
      temporal,
      dueDate
    };
  });

  const filterCounts: Record<TimelineStatusFilter, number> = {
    all: baseItems.length,
    atrasado: baseItems.filter(i => matchesStatus(i, 'atrasado')).length,
    hoje: baseItems.filter(i => matchesStatus(i, 'hoje')).length,
    proximos: baseItems.filter(i => matchesStatus(i, 'proximos')).length,
    impedido: baseItems.filter(i => matchesStatus(i, 'impedido')).length,
    concluido: baseItems.filter(i => matchesStatus(i, 'concluido')).length
  };

  const timelineItems = baseItems
    .filter(i => matchesStatus(i, statusFilter))
    .sort((a, b) => (b.temporal?.priority || 0) - (a.temporal?.priority || 0) || (dayKey(a.dueDate) || '9999').localeCompare(dayKey(b.dueDate) || '9999'));

  return (
    <div className="space-y-10 py-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-900 tracking-tight">Cronograma de Prazos</h2>
          <p className="text-slate-500 text-sm font-medium mt-1">Acompanhamento temporal detalhado de todas as ações e tarefas.</p>
        </div>

        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200 self-start lg:self-center">
          <button 
            onClick={() => { setViewType('actions'); setExpandedItemId(null); }}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'actions' ? 'bg-white text-brand-600 shadow-lg' : 'text-slate-500 hover:text-slate-700'}`}
          >
            <Briefcase className="w-4 h-4" />
            Ações
          </button>
          <button 
            onClick={() => { setViewType('tasks'); setExpandedItemId(null); }}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'tasks' ? 'bg-white text-brand-600 shadow-lg' : 'text-slate-500 hover:text-slate-700'}`}
          >
            <CheckSquare className="w-4 h-4" />
            Atividades
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        {/* Global Filter Indicator */}
        {(globalMissionId || globalSectorId || globalRegionalId) && (
          <div className="flex items-center gap-4 bg-brand-50 p-4 rounded-3xl border border-brand-100 shadow-sm animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-brand-600" />
              <span className="text-xs font-bold text-brand-900 leading-none">Filtros Ativos:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {globalRegionalId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Regional: {regionals.find(r => r.id === globalRegionalId)?.name}
                  <button onClick={() => setGlobalRegionalId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
              {globalMissionId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Missão: {missions.find(m => m.id === globalMissionId)?.name}
                  <button onClick={() => setGlobalMissionId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
              {globalSectorId && (
                <span className="px-3 py-1 bg-white rounded-xl text-[10px] font-black text-brand-600 uppercase tracking-widest border border-brand-200 flex items-center gap-2 shadow-sm">
                  Setor: {sectors.find(s => s.id === globalSectorId)?.name}
                  <button onClick={() => setGlobalSectorId(null)} className="hover:text-rose-500 transition-colors"><X className="w-3 h-3" /></button>
                </span>
              )}
            </div>
            <button 
              onClick={() => { setGlobalMissionId(null); setGlobalSectorId(null); setGlobalRegionalId(null); }}
              className="ml-auto text-[10px] font-black text-brand-600 uppercase tracking-widest hover:text-rose-600 transition-colors"
            >
              Limpar Tudo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto bg-white p-1.5 rounded-2xl border border-slate-100 shadow-sm">
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors flex-1 min-w-[7rem]"
              value={globalRegionalId || ''}
              onChange={(e) => setGlobalRegionalId(e.target.value || null)}
            >
              <option value="">Todas Regionais</option>
              {regionals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <div className="hidden sm:block w-px h-4 bg-slate-200 mx-1" />
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors flex-1 min-w-[7rem]"
              value={globalMissionId || ''}
              onChange={(e) => setGlobalMissionId(e.target.value || null)}
            >
              <option value="">Todas Missões</option>
              {missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <div className="hidden sm:block w-px h-4 bg-slate-200 mx-1" />
            <select 
              className="bg-transparent px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 outline-none cursor-pointer hover:text-brand-600 transition-colors flex-1 min-w-[7rem]"
              value={globalSectorId || ''}
              onChange={(e) => setGlobalSectorId(e.target.value || null)}
            >
              <option value="">Todos Setores</option>
              {sectors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-100 shadow-sm">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-[10px] font-black uppercase tracking-widest border border-rose-100">
              <div className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              Atrasado
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-600 text-[10px] font-black uppercase tracking-widest border border-emerald-100">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              No Prazo
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-600 text-[10px] font-black uppercase tracking-widest border border-blue-100">
              <div className="w-2 h-2 rounded-full bg-blue-500" />
              Antecipado
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {([['all', 'Todos'], ['atrasado', 'Atrasadas'], ['hoje', 'Hoje'], ['proximos', 'Próx. 7 dias'], ['impedido', 'Impedidas'], ['concluido', 'Concluídas']] as [TimelineStatusFilter, string][]).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatusFilter(key)}
            aria-pressed={statusFilter === key}
            className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${statusFilter === key ? 'bg-brand-600 text-white border-brand-600 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'}`}
          >
            {label} <span className="opacity-80">({filterCounts[key]})</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6">
        {timelineItems.map(item => (
          <div key={`${item.type}-${item.id}`} className="group relative">
            <motion.div 
              layout
              onClick={() => {
                if (viewType === 'actions') {
                  setExpandedItemId(expandedItemId === item.id ? null : item.id);
                } else {
                  const tk = item as Task;
                  if (tk.action_id) onActionClick(tk.action_id); else onOpenDailyTask(tk.id);
                }
              }}
              className={`bg-white rounded-[2rem] p-6 cursor-pointer flex flex-col md:flex-row items-start md:items-center justify-between gap-6 transition-all border-2 ${
                item.temporal?.label === 'Atrasado' ? 'border-rose-100 shadow-xl shadow-rose-50/50' : 
                item.temporal?.label === 'No prazo' ? 'border-emerald-50 shadow-lg shadow-emerald-50/30' : 
                'border-slate-50 shadow-sm'
              } ${expandedItemId === item.id ? 'border-brand-500 ring-4 ring-brand-50 shadow-2xl' : 'hover:border-brand-200 hover:shadow-xl'}`}
            >
              <div className="flex items-center gap-6 flex-1 min-w-0">
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg transition-transform group-hover:scale-110 ${
                  item.temporal?.label === 'Atrasado' ? 'bg-rose-500 text-white shadow-rose-200' :
                  item.temporal?.label === 'No prazo' ? 'bg-emerald-500 text-white shadow-emerald-200' :
                  'bg-brand-600 text-white shadow-brand-200'
                }`}>
                  {item.type === 'action' ? <Briefcase className="w-7 h-7" /> : <CheckSquare className="w-7 h-7" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-brand-500 bg-brand-50 px-2 py-0.5 rounded-lg border border-brand-100">
                      {item.type === 'action' ? 'Ação Estratégica' : 'Atividade Operacional'}
                    </span>
                    <span className="text-[10px] font-black text-brand-700 bg-brand-50 px-2 py-0.5 rounded-lg border border-brand-100 flex items-center gap-1">
                      <Globe className="w-3 h-3" />
                      {item.type === 'action' 
                        ? (missions.find(m => m.id === (item as Action).mission_id)?.name || 'Sem Missão')
                        : (missions.find(m => m.id === actions.find(a => a.id === (item as Task).action_id)?.mission_id)?.name || 'Sem Missão')}
                    </span>
                    {item.type === 'action' && (item as Action).tasks && (
                      <span className="text-[10px] font-black text-slate-400 bg-slate-50 px-2 py-0.5 rounded-lg border border-slate-100">
                        {((item as Action).tasks || []).length} atividades vinculadas
                      </span>
                    )}
                  </div>
                  <h3 className={`font-display font-black text-slate-900 text-xl leading-tight break-words line-clamp-2 ${item.status === 'realizado' ? 'line-through opacity-50' : ''}`}>{item.title}</h3>
                  <div className="flex flex-wrap items-center gap-4 mt-3">
                    <span className="flex items-center gap-2 text-xs font-bold text-slate-500 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100">
                      <Calendar className="w-4 h-4 text-brand-500" /> 
                      {formatDateForDisplay(item.dueDate)}
                    </span>
                    <span className="flex items-center gap-2 text-xs font-bold text-brand-600 bg-brand-50 px-3 py-1.5 rounded-xl border border-brand-100">
                      <Users className="w-4 h-4" /> 
                      {item.responsible_name}
                    </span>
                  </div>
                </div>
              </div>
              
              <div className="flex items-center gap-4 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 pt-4 md:pt-0 mt-2 md:mt-0 border-slate-50">
                <div className="flex flex-col items-end gap-2">
                  <span className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 border ${item.temporal?.color} shadow-sm`}>
                    {item.temporal?.icon}
                    {item.temporal?.label}
                  </span>
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.type === 'action') onActionClick(item.id); else if ((item as Task).action_id) onActionClick((item as Task).action_id); else onOpenDailyTask(item.id);
                      }}
                      className="p-2 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-xl transition-all border border-transparent hover:border-brand-100"
                      title="Editar"
                    >
                      <Pencil className="w-5 h-5" />
                    </button>
                    <a 
                      href={`https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(item.title)}&dates=${safeISODate(item.type === 'action' ? (item as Action).due_date : (item as Task).start_date)}/${safeISODate(item.dueDate)}&details=${encodeURIComponent(item.description || '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="p-2 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-xl transition-all border border-transparent hover:border-brand-100"
                      title="Adicionar ao Google Agenda"
                    >
                      <CalendarDays className="w-5 h-5" />
                    </a>
                    {item.type === 'action' && (
                      <div className={`p-2 rounded-xl bg-slate-50 text-slate-400 transition-transform duration-300 ${expandedItemId === item.id ? 'rotate-180 text-brand-600 bg-brand-50' : ''}`}>
                        <ChevronDown className="w-5 h-5" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>

            <AnimatePresence>
              {item.type === 'action' && expandedItemId === item.id && (
                <motion.div 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-4 ml-8 md:ml-16 space-y-3 overflow-hidden"
                >
                  {((item as Action).tasks || []).map(task => {
                    const taskTemporal = getTemporalStatus(task.start_date, task.end_date, task.status) || { label: 'Concluído', color: 'bg-slate-50 text-slate-500 border-slate-100', priority: 0, icon: <CheckCircle2 className="w-2.5 h-2.5" /> };
                    return (
                      <div key={task.id} className={`bg-white rounded-2xl p-4 border-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all hover:shadow-md ${
                        taskTemporal.label === 'Atrasado' ? 'border-rose-100' : 'border-slate-50'
                      }`}>
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            taskTemporal.label === 'Atrasado' ? 'bg-rose-50 text-rose-500' :
                            taskTemporal.label === 'No prazo' ? 'bg-emerald-50 text-emerald-500' :
                            'bg-brand-50 text-brand-500'
                          }`}>
                            <CheckSquare className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h4 className={`font-bold text-slate-800 text-sm truncate ${task.status === 'realizado' ? 'line-through opacity-50' : ''}`}>{task.title}</h4>
                            <div className="flex items-center gap-3 mt-1 text-[10px] font-bold text-slate-400">
                              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {formatDateForDisplay(task.end_date)}</span>
                              <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {task.responsible_name}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                          <span className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5 border ${taskTemporal.color}`}>
                            {taskTemporal.icon}
                            {taskTemporal.label}
                          </span>
                          <a 
                            href={`https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(task.title)}&dates=${safeISODate(task.start_date)}/${safeISODate(task.end_date)}&details=${encodeURIComponent(task.description || '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-all"
                            title="Adicionar ao Google Agenda"
                          >
                            <CalendarDays className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                  {((item as Action).tasks || []).length === 0 && (
                    <div className="py-6 text-center bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                      <p className="text-slate-400 text-xs font-medium">Nenhuma atividade vinculada.</p>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
        
        {timelineItems.length === 0 && (
          <div className="py-24 text-center bg-white rounded-[3rem] border border-dashed border-slate-200">
            <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Calendar className="w-10 h-10 text-slate-200" />
            </div>
            <h3 className="text-2xl font-display font-black text-slate-900 mb-2">Sem {viewType === 'actions' ? 'ações' : 'atividades'} no cronograma</h3>
            <p className="text-slate-400 font-medium max-w-xs mx-auto">Não há itens cadastrados ou que correspondam aos filtros atuais.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Tarefa 05 — Rotina da coordenação: tarefas do dia a dia =====
function DailyTasksView({
  tasks, users, currentUser, isAdmin, canManageUser, onRefresh, focusTaskId, taskScope
}: {
  taskScope: TaskScopeCtx;
  tasks: Task[];
  users: User[];
  currentUser: User | null;
  isAdmin: boolean;
  canManageUser: (u: User) => boolean;
  onRefresh: () => void;
  focusTaskId?: string | null;
}) {
  const roleLevel: Record<string, number> = { admin: 4, regional_coordinator: 3, mission_coordinator: 2, sector_coordinator: 1, user: 0 };
  const isCoordinator = isAdmin || (roleLevel[currentUser?.role || 'user'] ?? 0) > 0;
  const [tab, setTab] = useState<'mine' | 'assigned'>('mine');
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<{ id: string; status: 'realizado' | 'impedido' } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fResp, setFResp] = useState('');
  const [fDue, setFDue] = useState('');
  const [fItems, setFItems] = useState<string[]>([]);
  const [fNewItem, setFNewItem] = useState('');

  const today = new Date().toLocaleDateString('en-CA');
  const daily = useMemo(() => tasks.filter(t => !t.action_id), [tasks]);
  const mine = useMemo(() => daily.filter(t => t.responsible_id === currentUser?.id), [daily, currentUser]);
  const assigned = useMemo(() => daily.filter(t => t.responsible_id !== currentUser?.id), [daily, currentUser]);
  const [sf, setSf] = useState<TaskScopeFilter>(EMPTY_TASK_SCOPE);
  // Mesmo filtro do Dashboard (membros submissos, nível, área, ministério), aplicado nas tarefas que passei.
  const assignedScoped = useMemo(() => taskScopeActive(sf) ? filterTasksByScope(assigned, sf, taskScope) : assigned, [assigned, sf, taskScope]);
  const list = (tab === 'mine' || !isCoordinator ? mine : assignedScoped)
    .filter(t => filter === 'done' ? (t.status === 'realizado' || t.status === 'cancelado') : (t.status !== 'realizado' && t.status !== 'cancelado'))
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')));

  useEffect(() => {
    if (!focusTaskId) return;
    const t = daily.find(x => x.id === focusTaskId);
    if (t && t.responsible_id !== currentUser?.id && isCoordinator) { setTab('assigned'); setSf(EMPTY_TASK_SCOPE); }
  }, [focusTaskId, daily, currentUser, isCoordinator]);

  const assignable = users.filter(u => u.id === currentUser?.id || canManageUser(u));
  const dueDay = (t: Task) => (t.due_date || '').slice(0, 10);
  const when = (t: Task) => {
    const d = dueDay(t);
    if (!d) return { label: 'Sem prazo', cls: 'bg-slate-100 text-slate-500' };
    if (t.status === 'realizado') return { label: 'Concluída', cls: 'bg-emerald-50 text-emerald-600' };
    if (d < today) return { label: 'Atrasada', cls: 'bg-rose-50 text-rose-600' };
    if (d === today) return { label: 'Hoje', cls: 'bg-amber-50 text-amber-600' };
    return { label: d.split('-').reverse().slice(0, 2).join('/'), cls: 'bg-slate-100 text-slate-500' };
  };
  const statusLabel: Record<string, string> = { 'a realizar': 'A fazer', fazendo: 'Fazendo', realizado: 'Concluída', impedido: 'Impedida', cancelado: 'Cancelada' };

  const openForm = (t: Task | 'new') => {
    setError(null);
    setEditing(t);
    if (t === 'new') { setFTitle(''); setFDesc(''); setFResp(''); setFDue(''); setFItems([]); }
    else {
      setFTitle(t.title); setFDesc(t.description || ''); setFResp(t.responsible_id || '');
      setFDue(dueDay(t)); setFItems((t.checklist || []).map(c => c.title));
    }
    setFNewItem('');
  };

  const run = async (fn: () => PromiseLike<{ error: any }>) => {
    setBusy(true); setError(null);
    try {
      const { error: e } = await fn();
      if (e) throw e;
      onRefresh();
      return true;
    } catch (e: any) {
      setError(e?.message || 'Não foi possível concluir a operação.');
      return false;
    } finally { setBusy(false); }
  };

  const save = async () => {
    if (!fTitle.trim()) { setError('Informe o título da tarefa.'); return; }
    if (!fResp) { setError('Escolha o responsável.'); return; }
    const old = editing !== 'new' && editing ? editing : null;
    const checklist = fItems.map((title, i) => {
      const prev = old?.checklist?.find(c => c.title === title);
      return prev || { id: `${Date.now()}-${i}`, title, date: fDue || '', completed: false };
    });
    const payload: any = {
      title: fTitle.trim(),
      description: fDesc.trim(),
      responsible_id: fResp,
      due_date: fDue ? `${fDue}T12:00:00Z` : null,
      end_date: fDue ? `${fDue}T12:00:00Z` : null,
      checklist
    };
    const ok = old
      ? await run(() => supabase.from('tasks').update(payload).eq('id', old.id))
      : await run(() => supabase.from('tasks').insert({ ...payload, action_id: null, status: 'a realizar' }));
    if (ok) setEditing(null);
  };

  const setStatus = (t: Task, status: string, note?: string) =>
    run(() => supabase.from('tasks').update(note !== undefined ? { status, completion_note: note } : { status }).eq('id', t.id));

  const toggleItem = (t: Task, id: string) => {
    const next = (t.checklist || []).map(c => c.id === id ? { ...c, completed: !c.completed } : c);
    return run(() => supabase.from('tasks').update({ checklist: next }).eq('id', t.id));
  };

  const remove = (t: Task) => {
    if (window.confirm(`Excluir a tarefa "${t.title}"?`)) run(() => supabase.from('tasks').delete().eq('id', t.id));
  };

  const confirmNote = async () => {
    if (!noteFor) return;
    if (noteFor.status === 'impedido' && !noteText.trim()) { setError('Descreva o impedimento.'); return; }
    const t = daily.find(x => x.id === noteFor.id);
    if (t && await setStatus(t, noteFor.status, noteText.trim())) { setNoteFor(null); setNoteText(''); }
  };

  const canEditTask = (t: Task) => isAdmin || t.created_by === currentUser?.id || users.some(u => u.id === t.responsible_id && canManageUser(u));
  const showAssigned = isCoordinator && tab === 'assigned';

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex bg-slate-100 p-1 rounded-2xl">
          <button onClick={() => setTab('mine')} className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'mine' || !isCoordinator ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500'}`}>Para mim ({mine.filter(t => t.status !== 'realizado' && t.status !== 'cancelado').length})</button>
          {isCoordinator && (
            <button onClick={() => setTab('assigned')} className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'assigned' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500'}`}>Que passei ({assigned.filter(t => t.status !== 'realizado' && t.status !== 'cancelado').length})</button>
          )}
        </div>
        {isCoordinator && (
          <button onClick={() => openForm('new')} className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 text-white rounded-2xl text-xs font-bold shadow-lg shadow-brand-100">
            <Plus className="w-4 h-4" /> Nova tarefa
          </button>
        )}
      </div>

      {isCoordinator && tab === 'assigned' && (
        <TaskScopeBar filter={sf} onChange={setSf} ctx={taskScope} showMine={false} />
      )}

      <div className="flex gap-2">
        {(['open', 'done'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-full text-[11px] font-bold border ${filter === f ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-200'}`}>
            {f === 'open' ? 'Em aberto' : 'Concluídas'}
          </button>
        ))}
      </div>

      {error && !editing && !noteFor && <div className="p-3 rounded-2xl bg-rose-50 text-rose-600 text-xs font-bold">{error}</div>}

      {list.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-3xl border border-slate-100 text-slate-400 text-sm font-medium">
          {filter === 'open' ? (showAssigned ? 'Nenhuma tarefa em aberto passada por você.' : 'Nenhuma tarefa em aberto para você.') : 'Nada concluído ainda.'}
        </div>
      ) : list.map(t => {
        const w = when(t);
        const isMine = t.responsible_id === currentUser?.id;
        const done = t.status === 'realizado' || t.status === 'cancelado';
        const items = t.checklist || [];
        return (
          <div key={t.id} className={`p-4 bg-white rounded-3xl border shadow-sm space-y-3 ${t.id === focusTaskId ? 'border-brand-300' : 'border-slate-100'}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className={`font-display font-bold text-slate-900 leading-snug ${done ? 'line-through opacity-60' : ''}`}>{t.title}</h4>
                {showAssigned && <p className="text-[11px] text-slate-400 font-bold mt-0.5">Para {t.responsible_name || '—'}</p>}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${w.cls}`}>{w.label}</span>
                <span className="text-[10px] font-bold text-slate-400">{statusLabel[t.status] || t.status}</span>
              </div>
            </div>
            {t.description && <p className="text-sm text-slate-600 whitespace-pre-line">{t.description}</p>}
            {items.length > 0 && (
              <div className="space-y-1.5">
                {items.map(c => (
                  <button key={c.id} disabled={busy || done || !(isMine || canEditTask(t))} onClick={() => toggleItem(t, c.id)} className="w-full flex items-center gap-2 text-left text-sm text-slate-700 disabled:opacity-60">
                    {c.completed ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-300 shrink-0" />}
                    <span className={c.completed ? 'line-through text-slate-400' : ''}>{c.title}</span>
                  </button>
                ))}
              </div>
            )}
            {t.completion_note && <p className="text-xs bg-slate-50 rounded-2xl p-3 text-slate-600"><span className="font-bold">Relato: </span>{t.completion_note}</p>}

            {noteFor?.id === t.id ? (
              <div className="space-y-2">
                <textarea value={noteText} onChange={e => setNoteText(e.target.value)} rows={2} placeholder={noteFor.status === 'impedido' ? 'O que está impedindo?' : 'Relato (opcional)'} className="w-full p-3 rounded-2xl border border-slate-200 text-sm" />
                {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
                <div className="flex gap-2">
                  <button disabled={busy} onClick={confirmNote} className="px-4 py-2 bg-brand-600 text-white rounded-xl text-xs font-bold">Confirmar</button>
                  <button onClick={() => { setNoteFor(null); setNoteText(''); setError(null); }} className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold">Cancelar</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(isMine || canEditTask(t)) && !done && t.status !== 'fazendo' && <button disabled={busy} onClick={() => setStatus(t, 'fazendo')} className="px-3 py-2 bg-blue-50 text-blue-600 rounded-xl text-xs font-bold">Iniciar</button>}
                {(isMine || canEditTask(t)) && !done && <button disabled={busy} onClick={() => { setNoteFor({ id: t.id, status: 'realizado' }); setNoteText(t.completion_note || ''); setError(null); }} className="px-3 py-2 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-bold">Concluir</button>}
                {(isMine || canEditTask(t)) && !done && t.status !== 'impedido' && <button disabled={busy} onClick={() => { setNoteFor({ id: t.id, status: 'impedido' }); setNoteText(''); setError(null); }} className="px-3 py-2 bg-amber-50 text-amber-600 rounded-xl text-xs font-bold">Impedida</button>}
                {(isMine || canEditTask(t)) && t.status === 'realizado' && <button disabled={busy} onClick={() => setStatus(t, 'a realizar')} className="px-3 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold">Reabrir</button>}
                {canEditTask(t) && <button onClick={() => openForm(t)} className="px-3 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold flex items-center gap-1"><Pencil className="w-3 h-3" />Editar</button>}
                {canEditTask(t) && !done && <button disabled={busy} onClick={() => setStatus(t, 'cancelado')} className="px-3 py-2 bg-slate-100 text-slate-500 rounded-xl text-xs font-bold">Cancelar</button>}
                {canEditTask(t) && <button disabled={busy} onClick={() => remove(t)} className="px-3 py-2 bg-rose-50 text-rose-500 rounded-xl text-xs font-bold"><Trash2 className="w-3 h-3" /></button>}
              </div>
            )}
          </div>
        );
      })}

      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          title={editing === 'new' ? 'Nova tarefa' : 'Editar tarefa'}
          footer={<ModalActions onCancel={() => setEditing(null)} onConfirm={save} confirmLabel={editing === 'new' ? 'Passar tarefa' : 'Salvar'} loading={busy} />}
        >
          <div className="space-y-3">
            <input value={fTitle} onChange={e => setFTitle(e.target.value)} placeholder="O que precisa ser feito?" className="w-full p-3 rounded-2xl border border-slate-200 text-sm" />
            <textarea value={fDesc} onChange={e => setFDesc(e.target.value)} rows={3} placeholder="Detalhes (opcional)" className="w-full p-3 rounded-2xl border border-slate-200 text-sm" />
            <select value={fResp} onChange={e => setFResp(e.target.value)} className="w-full p-3 rounded-2xl border border-slate-200 text-sm bg-white">
              <option value="">Responsável…</option>
              {assignable.map(u => <option key={u.id} value={u.id}>{u.name}{u.id === currentUser?.id ? ' (eu)' : ''}</option>)}
            </select>
            <div>
              <label className="text-[11px] font-bold text-slate-400 uppercase">Prazo</label>
              <input type="date" value={fDue} onChange={e => setFDue(e.target.value)} className="w-full p-3 rounded-2xl border border-slate-200 text-sm" />
            </div>
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-slate-400 uppercase">Checklist (opcional)</label>
              {fItems.map((it, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-slate-700">
                  <span className="flex-1">{it}</span>
                  <button onClick={() => setFItems(fItems.filter((_, j) => j !== i))} className="text-rose-400"><X className="w-4 h-4" /></button>
                </div>
              ))}
              <div className="flex gap-2">
                <input value={fNewItem} onChange={e => setFNewItem(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (fNewItem.trim()) { setFItems([...fItems, fNewItem.trim()]); setFNewItem(''); } } }} placeholder="Novo item" className="flex-1 p-3 rounded-2xl border border-slate-200 text-sm" />
                <button onClick={() => { if (fNewItem.trim()) { setFItems([...fItems, fNewItem.trim()]); setFNewItem(''); } }} className="px-4 bg-slate-100 rounded-2xl"><Plus className="w-4 h-4" /></button>
              </div>
            </div>
            {error && <p className="text-xs text-rose-600 font-bold">{error}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ===== Tarefa 06 — Dashboard: rotina da coordenação e do membro =====
// ===== Integração Wop (Tarefa 08) — somente leitura, via servidor =====
type WopMember = {
  wop_id: string;
  name: string;
  email: string;
  wop_role: string | null;
  mission_name: string | null;
  pa_mission_id: string | null;
  already_in_pa: boolean;
};

type WopMissionIndicator = {
  mission_name: string;
  pa_mission_id: string | null;
  members_total: number;
  members_active: number;
  by_status: Record<string, number>;
  meetings: number;
  attendance_rate: number | null;
  window_days: number;
};

// Chamada autenticada às rotas /api: usa o token atual e, se o servidor responder 401
// (token expirado), renova a sessão uma vez e tenta de novo.
async function apiGetAuthed(url: string): Promise<Response> {
  const call = async (token?: string | null) => fetch(url, { headers: { Authorization: `Bearer ${token || ''}` } });
  const { data: { session } } = await supabase.auth.getSession();
  let res = await call(session?.access_token);
  if (res.status === 401) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    if (refreshed?.session?.access_token) res = await call(refreshed.session.access_token);
  }
  return res;
}

async function fetchWop(resource: 'members' | 'indicators'): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  try {
    const res = await apiGetAuthed(`/api/integrations/wop/${resource}`);
    const body = await res.json().catch(() => ({} as any));
    if (!res.ok) return { ok: false, status: res.status, error: body?.error || 'Falha ao consultar o Wop.' };
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, error: 'Sem conexão com o servidor.' };
  }
}

// Título dobrável: lembra no aparelho se a caixa está recolhida.
function useCollapsed(key: string, initial = false): [boolean, () => void] {
  const storageKey = `pa.dash.collapsed.${key}`;
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try { const v = window.localStorage.getItem(storageKey); return v === null ? initial : v === '1'; } catch { return initial; }
  });
  const toggle = useCallback(() => {
    setCollapsed(c => {
      const n = !c;
      try { window.localStorage.setItem(storageKey, n ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta sessão */ }
      return n;
    });
  }, [storageKey]);
  return [collapsed, toggle];
}

function WopIndicatorsCard({ regionalId = 'all', missionId = 'all', missions = [] }: { regionalId?: string; missionId?: string; missions?: Mission[] }) {
  const [collapsed, toggleCollapsed] = useCollapsed('wop');
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allRows, setRows] = useState<WopMissionIndicator[]>([]);

  useEffect(() => {
    let alive = true;
    fetchWop('indicators').then(r => {
      if (!alive) return;
      if (r.ok === true) setRows(Array.isArray(r.data?.missions) ? r.data.missions : []);
      else if (r.status === 403 || r.status === 503) setHidden(true);
      else setError(r.error);
      setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  if (hidden) return null;

  // Segue o filtro do Dashboard (regional e missão). O servidor já limita quem não é administrador às missões que pode ver.
  const filterActive = (missionId && missionId !== 'all') || (regionalId && regionalId !== 'all');
  const rows = allRows.filter(r => {
    if (missionId && missionId !== 'all') return !!r.pa_mission_id && String(r.pa_mission_id) === String(missionId);
    if (regionalId && regionalId !== 'all') {
      const m = missions.find(x => String(x.id) === String(r.pa_mission_id));
      return !!m && String(m.regional_id) === String(regionalId);
    }
    return true;
  });

  const days = rows[0]?.window_days || 30;
  const totalActive = rows.reduce((n, r) => n + r.members_active, 0);
  const totalMeetings = rows.reduce((n, r) => n + r.meetings, 0);

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} className="flex items-center gap-2 text-left"><ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} /><h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">Wop Sh</h3></button>
          <p className="text-[11px] text-slate-400 font-bold">Membros e presença nos últimos {days} dias</p>
        </div>
        {!loading && !error && rows.length > 0 && (
          <div className="text-right text-[11px] font-bold text-slate-500">
            <div>{totalActive} membros ativos</div>
            <div>{totalMeetings} reuniões</div>
          </div>
        )}
      </div>
      {!collapsed && (<>
      {loading && <p className="text-xs text-slate-400 font-bold">Carregando indicadores do Wop…</p>}
      {error && <p className="text-xs text-amber-600 font-bold">{error}</p>}
      {!loading && !error && rows.length === 0 && (
        <p className="text-xs text-slate-400 font-bold">{filterActive && allRows.length > 0 ? 'Sem dados do Wop para o filtro escolhido.' : 'Nenhuma missão do Wop corresponde às suas missões no PA (o vínculo é pelo nome da missão).'}</p>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-slate-400">
                <th className="py-2 pr-4 font-black">Missão</th>
                <th className="py-2 pr-4 font-black text-right">Ativos / Total</th>
                <th className="py-2 pr-4 font-black text-right">Reuniões</th>
                <th className="py-2 font-black text-right">Presença média</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.mission_name} className="border-t border-slate-50">
                  <td className="py-2 pr-4 font-bold text-slate-700">
                    {r.mission_name}
                    {!r.pa_mission_id && <span className="ml-2 text-[9px] font-black uppercase text-amber-600">sem missão no PA</span>}
                  </td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{r.members_active} / {r.members_total}</td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{r.meetings}</td>
                  <td className="py-2 text-right font-black text-brand-600">
                    {r.attendance_rate == null ? '—' : `${Math.round(r.attendance_rate * 100)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>)}
    </div>
  );
}

type PoMissionBudget = {
  mission_name: string;
  regional_name: string | null;
  pa_mission_id: string | null;
  revenue_planned: number;
  revenue_actual: number;
  expense_planned: number;
  expense_actual: number;
  events: number;
};

async function fetchPoBudget(year: number): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  try {
    const res = await apiGetAuthed(`/api/integrations/po/budget?year=${year}`);
    const body = await res.json().catch(() => ({} as any));
    if (!res.ok) return { ok: false, status: res.status, error: body?.error || 'Falha ao consultar o PO.' };
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, error: 'Sem conexão com o servidor.' };
  }
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function PoBudgetCard({ actions, missions, years }: { actions: Action[], missions: Mission[], years: Year[] }) {
  const [collapsed, toggleCollapsed] = useCollapsed('po');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<PoMissionBudget[]>([]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchPoBudget(year).then(r => {
      if (!alive) return;
      if (r.ok === true) setRows(Array.isArray(r.data?.missions) ? r.data.missions : []);
      else if (r.status === 403 || r.status === 503) setHidden(true);
      else setError(r.error);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [year]);

  // Custo planejado das ações do PA no ano, por missão (já vem no escopo do usuário)
  const paCost = useMemo(() => {
    const yearIds = new Set(years.filter(y => Number(y.year) === year).map(y => y.id));
    const byMission = new Map<string, number>();
    for (const a of actions) {
      if (!a.mission_id || !yearIds.has(a.year_id)) continue;
      byMission.set(a.mission_id, (byMission.get(a.mission_id) || 0) + (Number(a.cost) || 0));
    }
    return byMission;
  }, [actions, years, year]);

  if (hidden) return null;

  const yearOptions = Array.from(new Set([new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, ...years.map(y => Number(y.year))]))
    .filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  const totalExpense = rows.reduce((n, r) => n + r.expense_planned, 0);

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} className="flex items-center gap-2 text-left"><ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} /><h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">Orçamento (PO)</h3></button>
          <p className="text-[11px] text-slate-400 font-bold">Despesa prevista no PO × custo planejado das ações do PA</p>
        </div>
        <div className="flex items-center gap-3">
          {!loading && !error && rows.length > 0 && (
            <span className="text-[11px] font-bold text-slate-500">{brl(totalExpense)} previstos</span>
          )}
          <select value={year} onChange={e => setYear(Number(e.target.value))} className="text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 bg-white">
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>
      {!collapsed && (<>
      {loading && <p className="text-xs text-slate-400 font-bold">Carregando orçamento do PO…</p>}
      {error && <p className="text-xs text-amber-600 font-bold">{error}</p>}
      {!loading && !error && rows.length === 0 && (
        <p className="text-xs text-slate-400 font-bold">Nenhuma missão do PO corresponde às suas missões no PA (o vínculo é pelo nome da missão).</p>
      )}
      {!loading && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-slate-400">
                <th className="py-2 pr-4 font-black">Missão</th>
                <th className="py-2 pr-4 font-black text-right">Despesa prevista (PO)</th>
                <th className="py-2 pr-4 font-black text-right">Despesa realizada (PO)</th>
                <th className="py-2 pr-4 font-black text-right">Custo das ações (PA)</th>
                <th className="py-2 font-black text-right">Saldo PO − PA</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const pa = r.pa_mission_id ? (paCost.get(r.pa_mission_id) || 0) : null;
                const saldo = pa == null ? null : r.expense_planned - pa;
                return (
                  <tr key={r.mission_name} className="border-t border-slate-50">
                    <td className="py-2 pr-4 font-bold text-slate-700">
                      {r.mission_name}
                      {!r.pa_mission_id && <span className="ml-2 text-[9px] font-black uppercase text-amber-600">sem missão no PA</span>}
                    </td>
                    <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.expense_planned)}</td>
                    <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.expense_actual)}</td>
                    <td className="py-2 pr-4 text-right font-bold text-slate-600">{pa == null ? '—' : brl(pa)}</td>
                    <td className={`py-2 text-right font-black ${saldo == null ? 'text-slate-400' : saldo < 0 ? 'text-red-600' : 'text-brand-600'}`}>
                      {saldo == null ? '—' : brl(saldo)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-slate-400 font-bold">Saldo negativo: as ações do PA planejam gastar mais do que o orçamento previsto no PO.</p>
      </>)}
    </div>
  );
}

type BenfeitorMissionRow = {
  mission_name: string;
  regional_name: string | null;
  pa_mission_id: string | null;
  cal_obra_meta: number;
  cal_obra_realizado: number;
  benfeitor_meta: number;
  benfeitor_realizado: number;
  benfeitores_ativos: number;
  lancamentos: number;
};

async function fetchBenfeitorProvidencia(year: number): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
  try {
    const res = await apiGetAuthed(`/api/integrations/benfeitor/providencia?year=${year}`);
    const body = await res.json().catch(() => ({} as any));
    if (!res.ok) return { ok: false, status: res.status, error: body?.error || 'Falha ao consultar o Benfeitor da Paz.' };
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, error: 'Sem conexão com o servidor.' };
  }
}

const pctOf = (done: number, goal: number) => (goal > 0 ? `${Math.round((done / goal) * 100)}%` : '—');

function BenfeitorProvidenciaCard({ years }: { years: Year[] }) {
  const [collapsed, toggleCollapsed] = useCollapsed('benfeitor');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [untilMonth, setUntilMonth] = useState<number>(12);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<BenfeitorMissionRow[]>([]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchBenfeitorProvidencia(year).then(r => {
      if (!alive) return;
      if (r.ok === true) {
        setRows(Array.isArray(r.data?.missions) ? r.data.missions : []);
        setUntilMonth(Number(r.data?.until_month) || 12);
      }
      else if (r.status === 403 || r.status === 503) setHidden(true);
      else setError(r.error);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [year]);

  if (hidden) return null;

  const yearOptions = Array.from(new Set([new Date().getFullYear() - 1, new Date().getFullYear(), ...years.map(y => Number(y.year))]))
    .filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} className="flex items-center gap-2 text-left"><ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} /><h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">Providência (Benfeitor da Paz)</h3></button>
          <p className="text-[11px] text-slate-400 font-bold">Meta × realizado de janeiro a {meses[untilMonth - 1] || 'dez'} de {year}</p>
        </div>
        <select value={year} onChange={e => setYear(Number(e.target.value))} className="text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 bg-white">
          {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      {!collapsed && (<>
      {loading && <p className="text-xs text-slate-400 font-bold">Carregando dados do Benfeitor da Paz…</p>}
      {error && <p className="text-xs text-amber-600 font-bold">{error}</p>}
      {!loading && !error && rows.length === 0 && (
        <p className="text-xs text-slate-400 font-bold">Nenhuma missão do Benfeitor da Paz corresponde às suas missões no PA (o vínculo é pelo nome da missão).</p>
      )}
      {!loading && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-widest text-slate-400">
                <th className="py-2 pr-4 font-black">Missão</th>
                <th className="py-2 pr-4 font-black text-right">CAL/OBRA meta</th>
                <th className="py-2 pr-4 font-black text-right">CAL/OBRA recebido</th>
                <th className="py-2 pr-4 font-black text-right">%</th>
                <th className="py-2 pr-4 font-black text-right">Benfeitor meta</th>
                <th className="py-2 pr-4 font-black text-right">Benfeitor realizado</th>
                <th className="py-2 pr-4 font-black text-right">%</th>
                <th className="py-2 font-black text-right">Benfeitores ativos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.mission_name} className="border-t border-slate-50">
                  <td className="py-2 pr-4 font-bold text-slate-700">
                    {r.mission_name}
                    {!r.pa_mission_id && <span className="ml-2 text-[9px] font-black uppercase text-amber-600">sem missão no PA</span>}
                  </td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.cal_obra_meta)}</td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.cal_obra_realizado)}</td>
                  <td className="py-2 pr-4 text-right font-black text-brand-600">{pctOf(r.cal_obra_realizado, r.cal_obra_meta)}</td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.benfeitor_meta)}</td>
                  <td className="py-2 pr-4 text-right font-bold text-slate-600">{brl(r.benfeitor_realizado)}</td>
                  <td className="py-2 pr-4 text-right font-black text-brand-600">{pctOf(r.benfeitor_realizado, r.benfeitor_meta)}</td>
                  <td className="py-2 text-right font-bold text-slate-600">{r.benfeitores_ativos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-slate-400 font-bold">CAL/OBRA recebido soma os valores de 10% e 5% dos lançamentos CB; Benfeitor realizado soma as benfeitorias em dinheiro. Só totais, sem dados de pessoas.</p>
      </>)}
    </div>
  );
}

function WopMembersPanel({ onCreate }: { onCreate: (m: WopMember) => void }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<WopMember[]>([]);
  const [term, setTerm] = useState('');

  useEffect(() => {
    let alive = true;
    fetchWop('members').then(r => {
      if (!alive) return;
      if (r.ok === true) setMembers(Array.isArray(r.data?.members) ? r.data.members : []);
      else if (r.status === 503) setError('A integração com o Wop ainda não está configurada neste ambiente.');
      else setError(r.error);
      setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  const q = term.trim().toLowerCase();
  const list = members.filter(m =>
    !q || m.name.toLowerCase().includes(q) || m.email.includes(q) || (m.mission_name || '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-xl font-display font-black text-slate-800">Contas do Wop Sh</h3>
        <p className="text-xs text-slate-400 font-bold mt-1">Quem já tem conta no Wop pode ser cadastrado no PA com nome, e-mail e missão preenchidos. A senha é definida por você.</p>
      </div>
      <input
        value={term}
        onChange={e => setTerm(e.target.value)}
        placeholder="Buscar por nome, e-mail ou missão"
        className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm outline-none focus:ring-2 focus:ring-brand-500"
      />
      {loading && <p className="text-sm text-slate-400 font-bold">Carregando contas do Wop…</p>}
      {error && <p className="text-sm text-amber-600 font-bold">{error}</p>}
      {!loading && !error && list.length === 0 && (
        <p className="text-sm text-slate-400 font-bold">Nenhuma conta do Wop encontrada no seu escopo.</p>
      )}
      <div className="grid gap-3">
        {list.map(m => (
          <div key={m.wop_id} className="flex items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
            <div className="min-w-0">
              <p className="font-bold text-slate-800 truncate">{m.name}</p>
              <p className="text-xs text-slate-400 font-bold truncate">{m.email}{m.mission_name ? ` · ${m.mission_name}` : ''}</p>
            </div>
            {m.already_in_pa ? (
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 whitespace-nowrap">Já no PA</span>
            ) : (
              <button
                onClick={() => onCreate(m)}
                className="bg-brand-600 text-white px-4 py-2 rounded-xl font-bold text-xs hover:bg-brand-700 transition-all active:scale-95 whitespace-nowrap"
              >
                Cadastrar no PA
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RoutinePanel({
  tasks, users, currentUser, isCoordinator, onOpenDailyTask, onOpenAction, onOpenTimeline, onOpenMember
}: {
  onOpenMember: (memberId: string) => void;
  onOpenTimeline: (f: TimelineStatusFilter) => void;
  tasks: Task[];
  users: User[];
  currentUser: User | null;
  isCoordinator: boolean;
  onOpenDailyTask: (id: string) => void;
  onOpenAction: (id: string) => void;
}) {
  const [collapsed, toggleCollapsed] = useCollapsed('rotina');
  const today = new Date().toLocaleDateString('en-CA');
  const plus7 = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toLocaleDateString('en-CA'); })();
  const dayOf = (t: Task) => String(t.due_date || '').slice(0, 10);
  const isOpen = (t: Task) => t.status !== 'realizado' && t.status !== 'cancelado';
  const isLate = (t: Task) => isOpen(t) && !!dayOf(t) && dayOf(t) < today;

  const scope = useMemo(
    () => (isCoordinator ? tasks : tasks.filter(t => t.responsible_id === currentUser?.id)),
    [tasks, isCoordinator, currentUser]
  );

  const stats = useMemo(() => {
    const open = scope.filter(isOpen);
    const done = scope.filter(t => t.status === 'realizado');
    const withDeadline = done.filter(t => t.completed_at && dayOf(t));
    const onTime = withDeadline.filter(t => String(t.completed_at).slice(0, 10) <= dayOf(t)).length;
    return {
      late: open.filter(isLate).length,
      today: open.filter(t => dayOf(t) === today).length,
      week: open.filter(t => dayOf(t) > today && dayOf(t) <= plus7).length,
      later: open.filter(t => dayOf(t) > plus7).length,
      blocked: scope.filter(t => t.status === 'impedido').length,
      done: done.length,
      onTimePct: withDeadline.length ? Math.round((onTime / withDeadline.length) * 100) : null
    };
  }, [scope, today, plus7]);

  const priority = useMemo(() => {
    return scope
      .filter(t => isOpen(t) && (isLate(t) || dayOf(t) === today || t.status === 'impedido'))
      .sort((a, b) => (dayOf(a) || '9999').localeCompare(dayOf(b) || '9999'))
      .slice(0, 6);
  }, [scope, today]);

  const members = useMemo(() => {
    if (!isCoordinator) return [];
    const map = new Map<string, { id: string; open: number; late: number; done: number }>();
    scope.forEach(t => {
      if (!t.responsible_id) return;
      const m = map.get(t.responsible_id) || { id: t.responsible_id, open: 0, late: 0, done: 0 };
      if (isOpen(t)) { m.open++; if (isLate(t)) m.late++; }
      else if (t.status === 'realizado') m.done++;
      map.set(t.responsible_id, m);
    });
    return Array.from(map.values())
      .sort((a, b) => b.late - a.late || b.open - a.open)
      .map(m => ({ ...m, name: users.find(u => u.id === m.id)?.name || '—' }));
  }, [scope, users, isCoordinator, today]);

  const cards: { label: string; value: number; cls: string; icon: React.ReactNode; filter: TimelineStatusFilter }[] = [
    { label: 'Atrasadas', value: stats.late, filter: 'atrasado', cls: 'bg-rose-50 text-rose-600', icon: <AlertTriangle className="w-3 h-3" /> },
    { label: 'Hoje', value: stats.today, filter: 'hoje', cls: 'bg-amber-50 text-amber-600', icon: <Clock className="w-3 h-3" /> },
    { label: 'Próx. 7 dias', value: stats.week, filter: 'proximos', cls: 'bg-brand-50 text-brand-600', icon: <CalendarDays className="w-3 h-3" /> },
    { label: 'Impedidas', value: stats.blocked, filter: 'impedido', cls: 'bg-orange-50 text-orange-600', icon: <AlertCircle className="w-3 h-3" /> },
    { label: 'Concluídas', value: stats.done, filter: 'concluido', cls: 'bg-emerald-50 text-emerald-600', icon: <CheckCircle2 className="w-3 h-3" /> }
  ];

  const openTask = (t: Task) => (t.action_id ? onOpenAction(t.action_id) : onOpenDailyTask(t.id));
  const dueLabel = (t: Task) => {
    const d = dayOf(t);
    if (!d) return 'Sem prazo';
    if (t.status === 'impedido' && d >= today) return 'Impedida';
    if (d < today) return 'Atrasada';
    if (d === today) return 'Hoje';
    return d.split('-').reverse().slice(0, 2).join('/');
  };

  return (
    <div className="space-y-4">
      <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} className="flex w-full items-center gap-2 px-1 text-left">
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
          {isCoordinator ? 'Rotina da equipe' : 'Minha rotina'}
        </span>
        <span className="h-px flex-1 bg-slate-100"></span>
        {stats.onTimePct !== null && (
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{stats.onTimePct}% entregues no prazo</span>
        )}
      </button>

      {!collapsed && (<>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {cards.map(c => (
          <button
            key={c.label}
            type="button"
            onClick={() => onOpenTimeline(c.filter)}
            title={`Ver ${c.label.toLowerCase()} em Acompanhamento`}
            className="min-w-0 text-left bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:border-brand-200 hover:shadow-md active:scale-[0.98] transition-all"
          >
            <div className="flex items-center gap-2 mb-0.5">
              <div className={`p-1 rounded-lg ${c.cls}`}>{c.icon}</div>
              <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">{c.label}</span>
            </div>
            <p className="text-xl font-display font-black text-slate-900">{c.value}</p>
          </button>
        ))}
      </div>

      <div className={`grid grid-cols-1 gap-4 ${isCoordinator ? 'lg:grid-cols-2' : ''}`}>
        <div className="min-w-0 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-2">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Precisam de atenção</p>
          {priority.length === 0 ? (
            <p className="text-sm text-slate-400 font-medium py-4 text-center">Nada atrasado, para hoje ou impedido.</p>
          ) : priority.map(t => (
            <button key={t.id} onClick={() => openTask(t)} className="w-full min-w-0 flex items-center justify-between gap-3 text-left p-2 rounded-xl hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-slate-800 truncate">{t.title}</span>
                {isCoordinator && <span className="block text-[11px] text-slate-400 font-bold">{t.responsible_name || users.find(u => u.id === t.responsible_id)?.name || '—'}</span>}
              </span>
              <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${isLate(t) ? 'bg-rose-50 text-rose-600' : t.status === 'impedido' ? 'bg-orange-50 text-orange-600' : 'bg-amber-50 text-amber-600'}`}>{dueLabel(t)}</span>
            </button>
          ))}
        </div>

        {isCoordinator && (
          <div className="min-w-0 bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-2">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Por membro</p>
            {members.length === 0 ? (
              <p className="text-sm text-slate-400 font-medium py-4 text-center">Nenhuma tarefa atribuída ainda.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
                {members.map(m => (
                  <button key={m.id} type="button" onClick={() => onOpenMember(m.id)} title="Ver tarefas e ações deste membro" className="w-full text-left flex flex-wrap items-center justify-between gap-x-3 gap-y-1 p-2 rounded-xl hover:bg-brand-50 active:scale-[0.99] transition-all">
                    <span className="min-w-0 max-w-full text-sm font-bold text-slate-800 truncate">{m.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase">
                      {m.late > 0 && <span className="px-2 py-1 rounded-full bg-rose-50 text-rose-600">{m.late} atrasada{m.late > 1 ? 's' : ''}</span>}
                      <span className="px-2 py-1 rounded-full bg-slate-100 text-slate-500">{m.open} aberta{m.open !== 1 ? 's' : ''}</span>
                      <span className="px-2 py-1 rounded-full bg-emerald-50 text-emerald-600">{m.done} ok</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      </>)}
    </div>
  );
}

// Dashboard: "Tarefas" (só as da aba Minhas Tarefas) OU "Checklist" (das atividades ligadas às ações), um de cada vez.
// Mesmo filtro (membros submissos, nível, área, ministério) nas duas visões. Quadro compacto: cada coluna rola por dentro.
function MyTasksBoard({ tasks, activities, scope, onOpenTask, onOpenAction }: {
  tasks: Task[]; activities: Task[]; scope: TaskScopeCtx; onOpenTask: (t: Task) => void; onOpenAction: (actionId: string) => void;
}) {
  const [collapsed, toggleCollapsed] = useCollapsed('minhas-tarefas');
  const [view, setView] = useState<'tarefas' | 'checklist'>(() => {
    try { return window.localStorage.getItem('pa.dash.tasksView') === 'checklist' ? 'checklist' : 'tarefas'; } catch { return 'tarefas'; }
  });
  const changeView = (v: 'tarefas' | 'checklist') => { setView(v); try { window.localStorage.setItem('pa.dash.tasksView', v); } catch { /* ignora */ } };
  const [filter, setFilter] = useState<'all' | Task['status']>('all');
  const [ckFilter, setCkFilter] = useState<'open' | 'done' | 'all'>('open');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [ckOverride, setCkOverride] = useState<Record<string, ChecklistItem[]>>({});
  const [ckError, setCkError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sf, setSf] = useState<TaskScopeFilter>({ ...EMPTY_TASK_SCOPE, memberId: TASK_SCOPE_ME });
  const today = new Date().toLocaleDateString('en-CA');
  const cols: { id: Task['status']; label: string; cls: string }[] = [
    { id: 'a realizar', label: 'A realizar', cls: 'bg-brand-50 text-brand-600' },
    { id: 'fazendo', label: 'Fazendo', cls: 'bg-amber-50 text-amber-600' },
    { id: 'impedido', label: 'Impedido', cls: 'bg-orange-50 text-orange-600' },
    { id: 'realizado', label: 'Realizado', cls: 'bg-emerald-50 text-emerald-600' }
  ];
  const scoped = useMemo(() => filterTasksByScope(tasks, sf, scope), [tasks, sf, scope]);
  const visible = useMemo(() => scoped.filter(t =>
    t.status !== 'cancelado' &&
    (filter === 'all' || t.status === filter) &&
    (!q.trim() || t.title.toLowerCase().includes(q.trim().toLowerCase()))
  ), [scoped, filter, q]);
  const shownCols = filter === 'all' ? cols : cols.filter(c => c.id === filter);

  const itemsOf = (t: Task): ChecklistItem[] => ckOverride[t.id] || (Array.isArray(t.checklist) ? t.checklist : []);
  const scopedActs = useMemo(() => filterTasksByScope(activities, sf, scope), [activities, sf, scope]);
  const checklistActs = useMemo(() => scopedActs.filter(t => {
    if (t.status === 'cancelado') return false;
    const items = itemsOf(t);
    if (!items.length) return false;
    const pending = items.some(c => !c.completed);
    if (ckFilter === 'open' && !pending) return false;
    if (ckFilter === 'done' && pending) return false;
    return !q.trim() || t.title.toLowerCase().includes(q.trim().toLowerCase());
  }), [scopedActs, ckOverride, ckFilter, q]);
  const ckTotal = useMemo(() => scopedActs.filter(t => t.status !== 'cancelado' && itemsOf(t).length > 0).length, [scopedActs, ckOverride]);

  const toggleOpen = (id: string) => setOpenIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleItem = async (t: Task, itemId: string) => {
    const before = itemsOf(t);
    const next = before.map(c => c.id === itemId ? { ...c, completed: !c.completed } : c);
    setCkOverride(o => ({ ...o, [t.id]: next }));
    setCkError(null);
    const { error } = await supabase.from('tasks').update({ checklist: JSON.stringify(next) }).eq('id', t.id);
    if (error) {
      setCkOverride(o => ({ ...o, [t.id]: before }));
      setCkError('Não foi possível salvar o item. Você pode não ter permissão nesta atividade.');
    }
  };

  const pill = (on: boolean) =>
    `px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all ${on ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-500 border-slate-200 hover:border-brand-200'}`;
  return (
    <div className="space-y-3">
      <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} className="flex w-full items-center gap-2 px-1 text-left">
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{view === 'tarefas' ? 'Tarefas' : 'Checklist'}</span>
        <span className="h-px flex-1 bg-slate-100"></span>
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{view === 'tarefas' ? visible.length : checklistActs.length}</span>
      </button>
      {!collapsed && (<>
      <div className="flex items-center gap-2" role="tablist" aria-label="Ver tarefas ou checklist">
        <button type="button" role="tab" aria-selected={view === 'tarefas'} className={pill(view === 'tarefas')} onClick={() => changeView('tarefas')}>Tarefas ({scoped.filter(t => t.status !== 'cancelado').length})</button>
        <button type="button" role="tab" aria-selected={view === 'checklist'} className={pill(view === 'checklist')} onClick={() => changeView('checklist')}>Checklist ({ckTotal})</button>
      </div>
      <TaskScopeBar filter={sf} onChange={setSf} ctx={scope} />
      <div className="flex flex-wrap items-center gap-2">
        {view === 'tarefas'
          ? [{ id: 'all', label: 'Todas' }, ...cols].map(c => (
              <button key={c.id} type="button" onClick={() => setFilter(c.id as any)} className={pill(filter === c.id)}>{c.label}</button>
            ))
          : ([{ id: 'open', label: 'Com pendências' }, { id: 'done', label: 'Concluídos' }, { id: 'all', label: 'Todos' }] as const).map(c => (
              <button key={c.id} type="button" onClick={() => setCkFilter(c.id)} className={pill(ckFilter === c.id)}>{c.label}</button>
            ))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={view === 'tarefas' ? 'Buscar tarefa...' : 'Buscar atividade...'}
          className="ml-auto min-w-0 w-full sm:w-48 px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 outline-none focus:border-brand-500" />
      </div>

      {view === 'tarefas' && (
      <div className="flex items-start gap-2 overflow-x-auto pb-1 snap-x">
        {shownCols.map(col => {
          const items = visible.filter(t => t.status === col.id).sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')));
          return (
            <div key={col.id} className="snap-start shrink-0 w-64 sm:flex-1 sm:min-w-[12rem] bg-slate-50/50 rounded-2xl p-2 space-y-1.5 border border-slate-100">
              <div className="flex items-center justify-between px-1">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${col.cls}`}>{col.label}</span>
                <span className="text-[10px] font-black text-slate-400">{items.length}</span>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                {items.length === 0 ? (
                  <p className="text-[11px] text-slate-400 font-medium text-center py-2">Vazio</p>
                ) : items.map(t => {
                  const d = String(t.due_date || '').slice(0, 10);
                  const late = col.id !== 'realizado' && !!d && d < today;
                  return (
                    <button key={t.id} type="button" onClick={() => onOpenTask(t)} className="w-full text-left bg-white px-2.5 py-1.5 rounded-lg border border-slate-100 shadow-sm hover:border-brand-200 transition-all">
                      <span className="block text-xs font-bold text-slate-800 truncate">{t.title}</span>
                      <span className={`block text-[10px] font-bold ${late ? 'text-rose-600' : 'text-slate-400'}`}>{d ? (late ? 'Atrasada · ' : '') + d.split('-').reverse().join('/') : 'Sem prazo'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {view === 'checklist' && (
      <div className="max-h-[22rem] overflow-y-auto space-y-1.5 pr-0.5">
        {ckError && <p className="p-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">{ckError}</p>}
        {checklistActs.length === 0 ? (
          <p className="text-[11px] text-slate-400 font-medium text-center py-4">
            {ckTotal === 0 ? 'Nenhuma atividade com checklist neste escopo.' : 'Nada neste filtro.'}
          </p>
        ) : checklistActs.map(t => {
          const items = itemsOf(t);
          const done = items.filter(c => c.completed).length;
          const isOpen = openIds.has(t.id);
          const d = String(t.due_date || '').slice(0, 10);
          const late = t.status !== 'realizado' && !!d && d < today;
          return (
            <div key={t.id} className="bg-white rounded-xl border border-slate-100 shadow-sm">
              <button type="button" onClick={() => toggleOpen(t.id)} aria-expanded={isOpen} className="w-full flex items-center gap-2 px-3 py-2 text-left">
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-slate-800 truncate">{t.title}</span>
                  <span className={`block text-[10px] font-bold ${late ? 'text-rose-600' : 'text-slate-400'}`}>
                    {t.responsible_name ? `${t.responsible_name} · ` : ''}{d ? (late ? 'Atrasada · ' : '') + d.split('-').reverse().join('/') : 'Sem prazo'}
                  </span>
                </span>
                <span className="text-[10px] font-black text-brand-600 bg-brand-50 px-2 py-0.5 rounded-full shrink-0">{done}/{items.length}</span>
              </button>
              {isOpen && (
                <div className="px-3 pb-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                  {items.map(c => (
                    <button key={c.id} type="button" onClick={() => toggleItem(t, c.id)} className="w-full flex items-center gap-2 text-left text-xs text-slate-700">
                      {c.completed ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-300 shrink-0" />}
                      <span className={c.completed ? 'line-through text-slate-400' : ''}>{c.title}</span>
                    </button>
                  ))}
                  {t.action_id && (
                    <button type="button" onClick={() => onOpenAction(t.action_id)} className="text-[11px] font-bold text-brand-600 hover:text-brand-700 pt-1">Abrir atividade</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
      </>)}
    </div>
  );
}

function DashboardView({ 
  actions, 
  tasks, 
  goals,
  missions,
  regionals,
  onEditGoal,
  isAdmin,
  isPrimaryAdmin,
  currentUser,
  viewType,
  setViewType,
  allTasks,
  users,
  years,
  taskScope,
  onOpenDailyTask,
  onOpenAction,
  onOpenTimeline,
  onOpenMember
}: { 
  taskScope: TaskScopeCtx,
  onOpenMember: (memberId: string) => void,
  onOpenTimeline: (f: TimelineStatusFilter, scope: { regionalId: string; missionId: string }) => void,
  allTasks: Task[],
  users: User[],
  years: Year[],
  onOpenDailyTask: (id: string) => void,
  onOpenAction: (id: string) => void,
  actions: Action[], 
  tasks: Task[], 
  goals: Goal[],
  missions: Mission[],
  regionals: Regional[],
  onEditGoal: (goal: Goal) => void,
  isAdmin: boolean,
  isPrimaryAdmin: boolean,
  currentUser: User | null,
  viewType: 'actions' | 'tasks',
  setViewType: (val: 'actions' | 'tasks') => void
}) {
  const [selectedRegionalId, setSelectedRegionalId] = useState<string>('all');
  const [selectedMissionId, setSelectedMissionId] = useState<string>('all');

  const filteredGoals = useMemo(() => {
    return goals.filter(g => {
      const mission = missions.find(m => m.id === g.mission_id);
      const matchRegional = selectedRegionalId === 'all' || mission?.regional_id === selectedRegionalId;
      const matchMission = selectedMissionId === 'all' || g.mission_id === selectedMissionId;
      return matchRegional && matchMission;
    });
  }, [goals, missions, selectedRegionalId, selectedMissionId]);

  const filteredActions = useMemo(() => {
    return actions.filter(a => {
      const mission = missions.find(m => m.id === a.mission_id);
      const matchRegional = selectedRegionalId === 'all' || mission?.regional_id === selectedRegionalId;
      const matchMission = selectedMissionId === 'all' || a.mission_id === selectedMissionId;
      return matchRegional && matchMission;
    });
  }, [actions, missions, selectedRegionalId, selectedMissionId]);

  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
      const action = actions.find(a => a.id === t.action_id);
      if (!action) return false;
      const mission = missions.find(m => m.id === action.mission_id);
      const matchRegional = selectedRegionalId === 'all' || mission?.regional_id === selectedRegionalId;
      const matchMission = selectedMissionId === 'all' || action.mission_id === selectedMissionId;
      return matchRegional && matchMission;
    });
  }, [tasks, actions, missions, selectedRegionalId, selectedMissionId]);

  const taskStats = useMemo(() => {
    if (!filteredTasks || filteredTasks.length === 0) return null;
    const total = filteredTasks.length;
    const getPercent = (status: string) => Math.round((filteredTasks.filter(t => t.status === status).length / total) * 100);
    
    return [
      { label: 'Realizado', value: getPercent('realizado'), color: 'text-emerald-600', bgColor: 'bg-emerald-50', icon: CheckCircle2 },
      { label: 'Fazendo', value: getPercent('fazendo'), color: 'text-amber-600', bgColor: 'bg-amber-50', icon: TrendingUp },
      { label: 'A Realizar', value: getPercent('a realizar'), color: 'text-brand-600', bgColor: 'bg-brand-50', icon: Briefcase },
      { label: 'Impedido', value: getPercent('impedido'), color: 'text-red-600', bgColor: 'bg-red-50', icon: AlertTriangle },
      { label: 'Cancelado', value: getPercent('cancelado'), color: 'text-slate-600', bgColor: 'bg-slate-50', icon: X }
    ];
  }, [filteredTasks]);

  const taskPieData = useMemo(() => {
    if (!filteredTasks || filteredTasks.length === 0) return [];
    return [
      { name: 'Realizado', value: filteredTasks.filter(t => t.status === 'realizado').length, color: '#10b981' }, // emerald-500
      { name: 'Fazendo', value: filteredTasks.filter(t => t.status === 'fazendo').length, color: '#f59e0b' },    // amber-500
      { name: 'A Realizar', value: filteredTasks.filter(t => t.status === 'a realizar').length, color: '#1e8ee0' }, // azul da marca
      { name: 'Impedido', value: filteredTasks.filter(t => t.status === 'impedido').length, color: '#ef4444' },  // red-500
      { name: 'Cancelado', value: filteredTasks.filter(t => t.status === 'cancelado').length, color: '#64748b' }   // slate-500
    ].filter(d => d.value > 0);
  }, [filteredTasks]);

  const isCoordinator = isAdmin || isPrimaryAdmin || 
    ['regional_coordinator', 'mission_coordinator', 'sector_coordinator'].includes(currentUser?.role || '');

  const routineTasks = useMemo(() => {
    const seen = new Set<string>();
    return [...tasks, ...allTasks.filter(t => !t.action_id)].filter(t => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      const m = missions.find(x => x.id === t.mission_id);
      const matchRegional = selectedRegionalId === 'all' || m?.regional_id === selectedRegionalId;
      const matchMission = selectedMissionId === 'all' || t.mission_id === selectedMissionId;
      return matchRegional && matchMission;
    });
  }, [tasks, allTasks, missions, selectedRegionalId, selectedMissionId]);

  const goalProgressData = useMemo(() => {
    return filteredGoals.map(g => {
      const base = parseFloat(g.base_value) || 0;
      const target = parseFloat(g.target_value) || 0;
      const current = parseFloat(g.current_value || '0') || 0;
      
      let progress = 0;
      if (Math.abs(target - base) > 0.001) {
        if (target > base) {
          progress = Math.min(100, Math.max(0, ((current - base) / (target - base)) * 100));
        } else {
          progress = Math.min(100, Math.max(0, ((base - current) / (base - target)) * 100));
        }
      }
      
      return {
        id: g.id,
        name: g.title,
        base,
        target,
        current,
        mission_id: g.mission_id,
        progress: Math.round(progress),
        isReached: progress >= 100
      };
    });
  }, [filteredGoals]);

  const actionStats = useMemo(() => {
    if (!filteredActions || filteredActions.length === 0) return null;
    const total = filteredActions.length;
    const getPercent = (status: string) => Math.round((filteredActions.filter(a => a.status === status).length / total) * 100);
    
    return [
      { label: 'Realizado', value: getPercent('realizado'), color: 'text-emerald-600', bgColor: 'bg-emerald-50', icon: CheckCircle2 },
      { label: 'Fazendo', value: getPercent('fazendo'), color: 'text-amber-600', bgColor: 'bg-amber-50', icon: TrendingUp },
      { label: 'A Realizar', value: getPercent('a realizar'), color: 'text-brand-600', bgColor: 'bg-brand-50', icon: Briefcase },
      { label: 'Impedido', value: getPercent('impedido'), color: 'text-red-600', bgColor: 'bg-red-50', icon: AlertTriangle },
      { label: 'Cancelado', value: getPercent('cancelado'), color: 'text-slate-600', bgColor: 'bg-slate-50', icon: X }
    ];
  }, [filteredActions]);

  const actionPieData = useMemo(() => {
    if (!filteredActions || filteredActions.length === 0) return [];
    return [
      { name: 'Realizado', value: filteredActions.filter(a => a.status === 'realizado').length, color: '#10b981' },
      { name: 'Fazendo', value: filteredActions.filter(a => a.status === 'fazendo').length, color: '#f59e0b' },
      { name: 'A Realizar', value: filteredActions.filter(a => a.status === 'a realizar').length, color: '#1e8ee0' },
      { name: 'Impedido', value: filteredActions.filter(a => a.status === 'impedido').length, color: '#ef4444' },
      { name: 'Cancelado', value: filteredActions.filter(a => a.status === 'cancelado').length, color: '#64748b' }
    ].filter(d => d.value > 0);
  }, [filteredActions]);

  const [goalsCollapsed, toggleGoalsCollapsed] = useCollapsed('metas');
  const [collapsedGoalIds, setCollapsedGoalIds] = useState<Set<string>>(() => {
    try { return new Set<string>(JSON.parse(window.localStorage.getItem('pa.dash.collapsedGoals') || '[]')); } catch { return new Set<string>(); }
  });
  const saveCollapsedGoals = (n: Set<string>) => { try { window.localStorage.setItem('pa.dash.collapsedGoals', JSON.stringify([...n])); } catch { /* ignora */ } };
  const toggleGoalCollapsed = (id: string) => setCollapsedGoalIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); saveCollapsedGoals(n); return n; });
  const setAllGoalsCollapsed = (collapse: boolean) => setCollapsedGoalIds(() => { const n = new Set<string>(collapse ? goalProgressData.map(g => String(g.id)) : []); saveCollapsedGoals(n); return n; });

  return (
    <div className="min-w-0 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-black text-slate-900 tracking-tight">Painel Executivo</h2>
          <p className="text-slate-500 text-sm font-medium">Visão estratégica de metas e indicadores de desempenho.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button 
              onClick={() => setViewType('actions')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'actions' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Ações
            </button>
            <button 
              onClick={() => setViewType('tasks')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewType === 'tasks' ? 'bg-white text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Atividades
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">Regional</span>
            <select 
              value={selectedRegionalId}
              onChange={(e) => {
                setSelectedRegionalId(e.target.value);
                setSelectedMissionId('all');
              }}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all cursor-pointer min-w-[140px]"
            >
              <option value="all">Todas Regionais</option>
              {regionals.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest px-1">Missão</span>
            <select 
              value={selectedMissionId}
              onChange={(e) => setSelectedMissionId(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 shadow-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all cursor-pointer min-w-[140px]"
            >
              <option value="all">Todas Missões</option>
              {missions
                .filter(m => selectedRegionalId === 'all' || m.regional_id === selectedRegionalId)
                .map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
            </select>
          </div>
        </div>
      </div>

      {/* Goals Progress */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={toggleGoalsCollapsed} aria-expanded={!goalsCollapsed} className="flex items-center gap-2 text-left">
            <div className="p-2 bg-amber-50 rounded-lg text-amber-600">
              <Target className="w-4 h-4" />
            </div>
            <h3 className="font-display font-bold text-slate-900 text-sm">Acompanhamento de Metas</h3>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${goalsCollapsed ? '-rotate-90' : ''}`} />
          </button>
          <div className="flex items-center gap-2">
            {!goalsCollapsed && goalProgressData.length > 1 && (
              <button type="button" onClick={() => setAllGoalsCollapsed(collapsedGoalIds.size < goalProgressData.length)} className="text-[9px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600">
                {collapsedGoalIds.size < goalProgressData.length ? 'Recolher todas' : 'Expandir todas'}
              </button>
            )}
            <span className="px-2 py-0.5 bg-brand-50 text-brand-700 text-[8px] font-black uppercase rounded-full tracking-widest">
              {filteredGoals.length} Metas
            </span>
          </div>
        </div>

        {!goalsCollapsed && (
        <div className="grid grid-cols-1 gap-3">
          {goalProgressData.map((goal, idx) => {
            const originalGoal = goals.find(g => g.id === goal.id);
            const isCollapsed = collapsedGoalIds.has(String(goal.id));
            return (
              <motion.div 
                key={idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
                onClick={() => originalGoal && onEditGoal(originalGoal)}
                className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-all group relative overflow-hidden cursor-pointer"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={(e) => { e.stopPropagation(); toggleGoalCollapsed(String(goal.id)); }} aria-expanded={!isCollapsed} aria-label={isCollapsed ? 'Expandir meta' : 'Recolher meta'} className="p-1 -ml-1 text-slate-400 hover:text-slate-600">
                        <ChevronDown className={`w-4 h-4 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                      </button>
                      <h4 className="font-display font-black text-slate-900 text-sm truncate">{goal.name}</h4>
                      <span className="flex items-center gap-1 text-[9px] font-black text-brand-600 bg-brand-50 px-2 py-0.5 rounded-lg border border-brand-100 uppercase tracking-tighter">
                         <Globe className="w-2.5 h-2.5" />
                         {missions.find(m => m.id === goal.mission_id)?.name || 'Sem Missão'}
                      </span>
                      {goal.isReached && (
                        <div className="flex items-center gap-1 px-1.5 py-0.5 bg-emerald-500 text-white text-[7px] font-black uppercase rounded-full shadow-sm">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Sucesso
                        </div>
                      )}
                    </div>
                    
                    {!isCollapsed && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="space-y-0.5">
                        <span className="text-[8px] uppercase font-black text-slate-400 tracking-tighter text-xs">Missão</span>
                        <div className="px-2 py-1 bg-slate-50 rounded-lg text-xs font-bold text-slate-600 border border-slate-100 truncate">
                          {missions.find(m => m.id === goal.mission_id)?.name || 'Sem Missão'}
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] uppercase font-black text-slate-400 tracking-tighter text-xs">Base</span>
                        <div className="px-2 py-1 bg-slate-50 rounded-lg text-xs font-bold text-slate-600 border border-slate-100">{goal.base}</div>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] uppercase font-black text-brand-500 tracking-tighter text-xs">Atual</span>
                        <div className="px-2 py-1 bg-brand-50 rounded-lg text-xs font-bold text-brand-700 border border-brand-100">{goal.current}</div>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] uppercase font-black text-emerald-500 tracking-tighter text-xs">Meta</span>
                        <div className="px-2 py-1 bg-emerald-50 rounded-lg text-xs font-bold text-emerald-700 border border-emerald-100">{goal.target}</div>
                      </div>
                    </div>
                    )}
                  </div>

                  <div className="w-full lg:w-64 space-y-2 bg-slate-50/50 p-3 rounded-xl border border-slate-100/50">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Percentual de Conclusão</span>
                      <span className={`text-sm font-black ${goal.isReached ? 'text-emerald-600' : 'text-brand-600'}`}>{goal.progress}%</span>
                    </div>
                    <div className="h-2.5 w-full bg-white rounded-full overflow-hidden border border-slate-200 p-0.5 flex items-center shadow-inner">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ width: `${goal.progress}%` }}
                        transition={{ duration: 1.5, ease: "circOut" }}
                        className={`h-full rounded-full ${goal.isReached ? 'bg-gradient-to-r from-emerald-400 to-emerald-600' : 'bg-gradient-to-r from-brand-400 to-brand-600'} shadow-sm`}
                      />
                    </div>
                  </div>

                  {originalGoal && (
                    <button 
                      onClick={() => onEditGoal(originalGoal)}
                      className="hidden lg:flex p-3 bg-white border border-slate-100 rounded-xl text-slate-400 hover:text-brand-600 hover:border-brand-200 transition-all opacity-0 group-hover:opacity-100"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
          {goals.length === 0 && (
            <div className="py-16 text-center bg-white rounded-[2rem] border border-dashed border-slate-200">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Target className="w-8 h-8 text-slate-200" />
              </div>
              <h3 className="text-lg font-display font-black text-slate-900 mb-1">Nenhuma meta ativa</h3>
              <p className="text-slate-400 text-xs font-medium max-w-xs mx-auto">As metas definidas para as missões e regionais aparecerão aqui.</p>
            </div>
          )}
        </div>
        )}
      </div>

      <MyTasksBoard
        tasks={routineTasks.filter(t => !t.action_id)}
        activities={routineTasks.filter(t => !!t.action_id)}
        scope={taskScope}
        onOpenTask={(t) => onOpenDailyTask(t.id)}
        onOpenAction={onOpenAction}
      />

      <RoutinePanel
        onOpenMember={onOpenMember}
        tasks={routineTasks}
        users={users}
        currentUser={currentUser}
        isCoordinator={isCoordinator}
        onOpenDailyTask={onOpenDailyTask}
        onOpenAction={onOpenAction}
        onOpenTimeline={(f) => onOpenTimeline(f, { regionalId: selectedRegionalId, missionId: selectedMissionId })}
      />

      {isCoordinator && <WopIndicatorsCard regionalId={selectedRegionalId} missionId={selectedMissionId} missions={missions} />}

      {isCoordinator && <PoBudgetCard actions={actions} missions={missions} years={years} />}

      {isCoordinator && <BenfeitorProvidenciaCard years={years} />}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center gap-2 mb-0.5">
            <div className="p-1 bg-brand-50 rounded-lg text-brand-600">
              <UserIcon className="w-3 h-3" />
            </div>
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Usuário</span>
          </div>
          <p className="text-xl font-display font-black text-slate-900">{currentUser?.name?.split(' ')[0]}</p>
        </div>

        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center gap-2 mb-0.5">
            <div className="p-1 bg-brand-50 rounded-lg text-brand-600">
              <Target className="w-3 h-3" />
            </div>
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Metas</span>
          </div>
          <p className="text-xl font-display font-black text-slate-900">{filteredGoals.length}</p>
        </div>

        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center gap-2 mb-0.5">
            <div className="p-1 bg-brand-50 rounded-lg text-brand-500">
              <Briefcase className="w-3 h-3" />
            </div>
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Ações</span>
          </div>
          <p className="text-xl font-display font-black text-slate-900">{filteredActions.length}</p>
        </div>

        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center gap-2 mb-0.5">
            <div className="p-1 bg-brand-50 rounded-lg text-brand-500">
              <ListChecks className="w-3 h-3" />
            </div>
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Atividades</span>
          </div>
          <p className="text-xl font-display font-black text-slate-900">{filteredTasks.length}</p>
        </div>

        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center gap-2 mb-0.5">
            <div className="p-1 bg-emerald-50 rounded-lg text-emerald-600">
              <TrendingUp className="w-3 h-3" />
            </div>
            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Concluído</span>
          </div>
          <p className="text-xl font-display font-black text-slate-900">
            {Math.round((filteredActions.filter(a => a.status === 'realizado').length / (filteredActions.length || 1)) * 100)}%
          </p>
        </div>
      </div>

      {/* Strategic Vision: Integrated Charts & Summary */}
      <div className="space-y-10">
        {viewType === 'actions' ? (
          /* Actions Section */
          actionStats && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Status das Ações</span>
                <div className="h-px flex-1 bg-slate-100"></div>
              </div>
              
              <div className="flex flex-col lg:flex-row gap-6 items-start">
                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 w-full">
                  {actionStats.map((stat, idx) => (
                    <div key={idx} className="bg-white p-3 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className={`p-1.5 ${stat.bgColor} ${stat.color} rounded-lg`}>
                          <stat.icon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[9px] font-bold text-slate-500">{stat.label}</span>
                      </div>
                      <span className={`text-xl font-black ${stat.color}`}>{stat.value}%</span>
                    </div>
                  ))}
                </div>

                <div className="w-full lg:w-56 h-72 sm:h-60 lg:h-52 flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={actionPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="96%"
                        paddingAngle={3}
                        stroke="none"
                        dataKey="value"
                      >
                        {actionPieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: '10px', fontWeight: 'bold' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )
        ) : (
          /* Tasks Section */
          taskStats && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Status das Atividades</span>
                <div className="h-px flex-1 bg-slate-100"></div>
              </div>

              <div className="flex flex-col lg:flex-row-reverse gap-6 items-start">
                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 w-full">
                  {taskStats.map((stat, idx) => (
                    <div key={idx} className="bg-white p-3 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className={`p-1.5 ${stat.bgColor} ${stat.color} rounded-lg`}>
                          <stat.icon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[9px] font-bold text-slate-500">{stat.label}</span>
                      </div>
                      <span className={`text-xl font-black ${stat.color}`}>{stat.value}%</span>
                    </div>
                  ))}
                </div>

                <div className="w-full lg:w-56 h-72 sm:h-60 lg:h-52 flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={taskPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius="58%"
                        outerRadius="96%"
                        paddingAngle={3}
                        stroke="none"
                        dataKey="value"
                      >
                        {taskPieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: '10px', fontWeight: 'bold' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function ActionDetailsView({ 
  action, 
  onBack, 
  isAdmin, 
  currentUser, 
  onToggleTaskStatus, 
  onEditTask, 
  onDeleteTask, 
  onAddTask, 
  onEditAction, 
  onToggleActionStatus, 
  onAddToCalendar, 
  isAddingToCalendar,
  canManageAction,
  canManageTask,
  handleDatabaseError,
  missions,
  focusTaskId
}: { 
  focusTaskId?: string | null,
  action?: Action, 
  onBack: () => void, 
  isAdmin: boolean, 
  currentUser: User | null,
  onToggleTaskStatus: (id: string, status: string) => void,
  onEditTask: (task: Task) => void,
  onDeleteTask: (id: string) => void,
  onAddTask: () => void,
  onEditAction: (action: Action) => void,
  onToggleActionStatus: (id: string, status: string) => void,
  onAddToCalendar: (title: string, description: string, dueDate: string) => void,
  isAddingToCalendar: boolean,
  canManageAction: (action: Action) => boolean,
  canManageTask: (task: Task, action?: Action) => boolean,
  handleDatabaseError: (error: unknown, operationType: OperationType, path: string | null) => void,
  missions: Mission[]
}) {
  const [sortBy, setSortBy] = useState<'creation' | 'status' | 'date'>('creation');
  // Checklist das atividades: oculto por padrão; abre quando a pessoa escolhe (ou vem de uma notificação da atividade).
  const [openChecklists, setOpenChecklists] = useState<Set<string>>(() => new Set(focusTaskId ? [String(focusTaskId)] : []));
  const toggleChecklist = (id: string) => setOpenChecklists(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const sortedTasks = useMemo(() => {
    const tasks = [...(action?.tasks || [])];
    if (sortBy === 'status') {
      return tasks.sort((a, b) => a.status.localeCompare(b.status));
    }
    if (sortBy === 'date') {
      return tasks.sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());
    }
    // Ordem de criação
    return tasks.sort((a, b) => {
      const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return dateA - dateB;
    });
  }, [action?.tasks, sortBy]);

  // Vindo de uma notificação de tarefa: rola até ela e a destaca.
  useEffect(() => {
    if (!focusTaskId) return;
    const t = setTimeout(() => {
      document.getElementById(`task-${focusTaskId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
    return () => clearTimeout(t);
  }, [focusTaskId, action?.id]);

  if (!action) return <div className="p-20 text-center text-slate-400">Ação não encontrada. <button onClick={onBack} className="underline">Voltar</button></div>;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-2.5 bg-white rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all shadow-sm active:scale-95">
            <ChevronRight className="w-5 h-5 rotate-180" />
          </button>
          <div>
            <h2 className="text-2xl font-display font-bold text-slate-900 tracking-tight break-words line-clamp-2">{action.title}</h2>
            <p className="text-slate-500 text-sm font-medium">Gerenciamento de atividades e progresso da ação.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => onAddToCalendar(action.title, action.description || '', action.due_date)}
            disabled={isAddingToCalendar}
            className="flex items-center gap-2 px-4 py-2 bg-brand-50 border border-brand-100 rounded-xl text-brand-700 font-bold text-xs hover:bg-brand-100 transition-all shadow-sm disabled:opacity-50"
          >
            {isAddingToCalendar ? (
              <Clock className="w-4 h-4 animate-spin" />
            ) : (
              <Calendar className="w-4 h-4" />
            )}
            <span>{isAddingToCalendar ? 'Adicionando...' : 'Adicionar à Agenda'}</span>
          </button>
          {canManageAction(action) && (
            <button 
              onClick={() => onEditAction(action)}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl text-slate-700 font-bold text-xs hover:bg-slate-50 transition-all shadow-sm"
            >
              <Pencil className="w-4 h-4" />
              <span>Editar</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <div className="glass-card p-6 rounded-3xl space-y-6">
            <div>
              <h3 className="font-display font-bold text-slate-900 text-sm mb-3">Descrição</h3>
              <p className="text-sm text-slate-600 leading-relaxed font-medium break-words whitespace-pre-wrap">{action.description || 'Sem descrição informada.'}</p>
            </div>
            
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Status</span>
                {canManageAction(action) ? (
                  <select 
                    value={action.status}
                    onChange={(e) => onToggleActionStatus(action.id, e.target.value)}
                    className={`px-3 py-1 rounded-full font-bold uppercase text-[10px] border-none focus:ring-0 cursor-pointer shadow-sm transition-colors ${
                      action.status === 'realizado' ? 'bg-emerald-100 text-emerald-700' : 
                      action.status === 'fazendo' ? 'bg-brand-100 text-brand-700' :
                      action.status === 'impedido' ? 'bg-amber-100 text-amber-700' :
                      action.status === 'cancelado' ? 'bg-rose-100 text-rose-700' :
                      'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <option value="planejado">Planejado</option>
                    <option value="fazendo">Fazendo</option>
                    <option value="realizado">Realizado</option>
                    <option value="impedido">Impedido</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                ) : (
                  <span className={`px-3 py-1 rounded-full font-bold uppercase text-[10px] ${
                    action.status === 'realizado' ? 'bg-emerald-100 text-emerald-700' : 
                    action.status === 'fazendo' ? 'bg-brand-100 text-brand-700' :
                    action.status === 'impedido' ? 'bg-amber-100 text-amber-700' :
                    action.status === 'cancelado' ? 'bg-rose-100 text-rose-700' :
                    'bg-slate-100 text-slate-500'
                  }`}>{action.status}</span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Prazo</span>
                <span className="text-sm font-bold text-slate-900">{formatDateForDisplay(action.due_date)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Missão</span>
                <span className="text-sm font-bold text-slate-900 truncate max-w-[150px]" title={missions.find(m => m.id === action.mission_id)?.name}>
                  {missions.find(m => m.id === action.mission_id)?.name || 'Sem Missão'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Responsável</span>
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-brand-100 flex items-center justify-center text-[10px] font-bold text-brand-600 uppercase">
                    {action.responsible_name?.charAt(0)}
                  </div>
                  <span className="text-sm font-bold text-slate-900">{action.responsible_name}</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Investimento</span>
                <span className="text-sm font-bold text-emerald-600">R$ {action.cost?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h3 className="font-display font-bold text-slate-900 text-lg">Atividades <span className="text-slate-400 font-medium ml-1">({(action.tasks || []).length})</span></h3>
              <div className="flex items-center bg-slate-100/50 p-1 rounded-lg border border-slate-200/50">
                <button 
                  onClick={() => setSortBy('creation')}
                  className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-tight rounded-md transition-all ${sortBy === 'creation' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                  title="Ordem de Criação"
                >
                  Criação
                </button>
                <button 
                  onClick={() => setSortBy('status')}
                  className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-tight rounded-md transition-all ${sortBy === 'status' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                  title="Ordenar por Status"
                >
                  Status
                </button>
                <button 
                  onClick={() => setSortBy('date')}
                  className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-tight rounded-md transition-all ${sortBy === 'date' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-400 hover:text-slate-600'}`}
                  title="Ordenar por Data"
                >
                  Data
                </button>
              </div>
            </div>
            {canManageAction(action) && (
              <button onClick={onAddTask} className="btn-primary !py-1.5 !px-3 !text-xs !rounded-lg">
                <Plus className="w-4 h-4" /> Nova Atividade
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4">
            {sortedTasks.map(task => (
              <motion.div 
                key={task.id}
                id={`task-${task.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`glass-card p-5 rounded-3xl flex items-start gap-4 group hover:border-brand-200 transition-all ${focusTaskId === task.id ? 'ring-2 ring-brand-500' : ''}`}
              >
                <button 
                  onClick={() => {
                    if (canManageTask(task, action)) {
                      onToggleTaskStatus(task.id, task.status);
                    }
                  }}
                  className={`mt-1 flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                    task.status === 'realizado' ? 'bg-emerald-500 border-emerald-500 text-white shadow-lg shadow-emerald-200' : 
                    task.status === 'fazendo' ? 'bg-brand-500 border-brand-500 text-white shadow-lg shadow-brand-200' :
                    task.status === 'impedido' ? 'bg-amber-500 border-amber-500 text-white shadow-lg shadow-amber-200' :
                    'border-slate-200 text-transparent hover:border-brand-300'
                  } ${!canManageTask(task, action) ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {task.status === 'realizado' && <CheckCircle2 className="w-4 h-4" />}
                  {task.status === 'fazendo' && <Clock className="w-4 h-4" />}
                  {task.status === 'impedido' && <AlertCircle className="w-4 h-4" />}
                </button>
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h4 className={`font-bold text-base ${task.status === 'realizado' ? 'line-through text-slate-300' : 'text-slate-900'}`}>{task.title}</h4>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{task.description}</p>
                    </div>
                    <span className={`text-[10px] font-bold uppercase px-3 py-1 rounded-full shadow-sm ${
                      task.status === 'realizado' ? 'bg-emerald-100 text-emerald-700' : 
                      task.status === 'fazendo' ? 'bg-brand-100 text-brand-700' :
                      task.status === 'impedido' ? 'bg-amber-100 text-amber-700' :
                      task.status === 'cancelado' ? 'bg-rose-100 text-rose-700' :
                      'bg-slate-100 text-slate-500'
                    }`}>{task.status}</span>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-4 mt-3 text-[11px] font-semibold">
                    <span className="flex items-center gap-1.5 text-slate-400 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                      <Calendar className="w-3.5 h-3.5" /> 
                      {formatDateForDisplay(task.start_date)} - {formatDateForDisplay(task.end_date)}
                    </span>
                    <span className="flex items-center gap-1.5 text-brand-600 bg-brand-50 px-2 py-1 rounded-lg border border-brand-100">
                      <Users className="w-3.5 h-3.5" /> 
                      {task.responsible_name}
                    </span>
                    <a 
                      href={`https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(task.title)}&details=${encodeURIComponent(task.description || '')}&dates=${safeISODate(task.start_date)}/${safeISODate(task.end_date)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-2 py-1 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-all shadow-sm"
                      title="Adicionar à Agenda"
                    >
                      <Calendar className="w-3.5 h-3.5 text-brand-500" />
                      <span>Agenda</span>
                    </a>
                  </div>
                  
                  {/* Checklist Section: só aparece se a pessoa escolher */}
                  {((task.checklist && task.checklist.length > 0) || canManageTask(task, action)) && (
                    <button
                      type="button"
                      onClick={() => toggleChecklist(task.id)}
                      aria-expanded={openChecklists.has(task.id)}
                      className="mt-3 text-[11px] font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {openChecklists.has(task.id) ? 'Ocultar checklist' : 'Mostrar checklist'}
                      {(task.checklist || []).length > 0 && <span className="text-slate-400">({(task.checklist || []).filter(c => c.completed).length}/{(task.checklist || []).length})</span>}
                    </button>
                  )}
                  {openChecklists.has(task.id) && (
                    <div className="mt-4 space-y-3 bg-slate-50/50 p-4 rounded-2xl border border-slate-100">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Progresso do Checklist</span>
                        <span className="text-[10px] font-bold text-brand-600 bg-brand-50 px-2 py-0.5 rounded-full">
                          {Math.round(((task.checklist || []).filter(c => c.completed).length / Math.max(1, (task.checklist || []).length)) * 100)}%
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${((task.checklist || []).filter(c => c.completed).length / Math.max(1, (task.checklist || []).length)) * 100}%` }}
                          className="bg-brand-500 h-full"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {(task.checklist || []).map(item => (
                          <div key={item.id} className="flex items-center gap-3 group/item">
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                if (canManageTask(task, action)) {
                                  const newChecklist = task.checklist?.map(c => c.id === item.id ? { ...c, completed: !c.completed } : c);
                                  supabase.from('tasks').update({ checklist: JSON.stringify(newChecklist) }).eq('id', task.id).then(({ error }) => {
                                    if (error) handleDatabaseError(error, OperationType.UPDATE, `tasks/${task.id}`);
                                  });
                                }
                              }}
                              className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center transition-all ${
                                item.completed ? 'bg-brand-500 border-brand-500 text-white' : 'bg-white border-slate-200 text-transparent hover:border-brand-300'
                              } ${!canManageTask(task, action) ? 'cursor-default' : 'cursor-pointer'}`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                            </button>
                            <div className="flex-1 min-w-0">
                              <p className={`text-xs font-semibold ${item.completed ? 'line-through text-slate-300' : 'text-slate-700'}`}>{item.title}</p>
                              {item.date && (
                                <div className="flex items-center gap-1.5 mt-0.5 text-[9px] font-black text-slate-600 uppercase tracking-wider">
                                  <Calendar className="w-2.5 h-2.5 text-brand-500" />
                                  <span>{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                </div>
                              )}
                            </div>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                if (canManageTask(task, action)) {
                                  const newChecklist = task.checklist?.filter(c => c.id !== item.id);
                                  supabase.from('tasks').update({ checklist: JSON.stringify(newChecklist) }).eq('id', task.id).then(({ error }) => {
                                    if (error) handleDatabaseError(error, OperationType.UPDATE, `tasks/${task.id}`);
                                  });
                                }
                              }}
                              className="opacity-0 group-hover/item:opacity-100 p-1.5 text-slate-300 hover:text-rose-500 transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                      
                      {canManageTask(task, action) && (
                        <button 
                          onClick={() => {
                            const title = window.prompt('Título do item:');
                            if (title) {
                              const newChecklist = [...(task.checklist || []), { 
                                id: Math.random().toString(36).substr(2, 9), 
                                title, 
                                date: new Date().toLocaleDateString('en-CA'), // Formato YYYY-MM-DD local 
                                completed: false 
                              }];
                              supabase.from('tasks').update({ checklist: JSON.stringify(newChecklist) }).eq('id', task.id).then(({ error }) => {
                                if (error) handleDatabaseError(error, OperationType.UPDATE, `tasks/${task.id}`);
                              });
                            }
                          }}
                          className="text-[11px] font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1.5 mt-2"
                        >
                          <Plus className="w-3.5 h-3.5" /> Adicionar item
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {canManageTask(task, action) && (
                    <>
                      <button onClick={() => onEditTask(task)} className="p-2.5 text-slate-600 bg-white hover:bg-slate-50 rounded-xl transition-all shadow-sm border border-slate-200 active:scale-95" title="Editar Atividade"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => onDeleteTask(task.id)} className="p-2.5 text-rose-600 bg-white hover:bg-rose-50 rounded-xl transition-all shadow-sm border border-slate-200 active:scale-95" title="Excluir Atividade"><Trash2 className="w-4 h-4" /></button>
                    </>
                  )}
                </div>
              </motion.div>
            ))}
            {(action.tasks || []).length === 0 && (
              <div className="py-16 text-center text-slate-300 border-2 border-dashed border-slate-100 rounded-3xl bg-slate-50/30">
                <Inbox className="w-10 h-10 mx-auto mb-3 opacity-20" />
                <p className="text-sm font-bold">Nenhuma atividade vinculada a esta ação.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
