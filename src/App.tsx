import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, parseISO } from 'date-fns';
import {
  ArrowRight,
  Boxes,
  ClipboardCheck,
  Download,
  Flame,
  History,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  ScanLine,
  Search,
} from 'lucide-react';
import {
  CheckFormData,
  Equipment,
  EquipmentFormData,
  MaintenanceLog,
  SortOption,
  StatusFilter,
  ToastMessage,
  TypeFilter,
  User,
} from './types';
import { apiService } from './services/api';
import {
  STATUS_PRIORITY,
  computeEquipmentStatus,
  exportInventoryToCsv,
  formatCzechDate,
  formatRelativeDue,
  getStatusLabel,
  getStatusTextClass,
  getTypeLabel,
  isValidEquipmentId,
} from './utils';
import EquipmentCard from './components/EquipmentCard';
import EquipmentForm from './components/EquipmentForm';
import CheckForm from './components/CheckForm';
import Scanner from './components/Scanner';
import MaintenanceHistory from './components/MaintenanceHistory';
import LoginForm from './components/LoginForm';
import { QRCodeModal, QRLabelsSheet } from './components/QRCodeModal';
import ConfirmDialog from './components/ConfirmDialog';
import ToastContainer from './components/ToastContainer';

type View = 'dashboard' | 'inventory' | 'add' | 'edit' | 'check' | 'history' | 'all-history' | 'qr-labels';

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'All', label: 'Vše' },
  { value: 'Overdue', label: 'Po termínu' },
  { value: 'Needs Check', label: 'Ke kontrole' },
  { value: 'Needs Repair', label: 'K opravě' },
  { value: 'Good', label: 'V pořádku' },
  { value: 'Out of Service', label: 'Mimo provoz' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);

  const [view, setView] = useState<View>('dashboard');
  const [returnView, setReturnView] = useState<'dashboard' | 'inventory'>('inventory');
  const [inventory, setInventory] = useState<Equipment[]>([]);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [selectedItem, setSelectedItem] = useState<Equipment | null>(null);
  const [qrModalItem, setQrModalItem] = useState<Equipment | null>(null);
  const [prefillAddId, setPrefillAddId] = useState<string | undefined>(undefined);

  const [showScanner, setShowScanner] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [sortBy, setSortBy] = useState<SortOption>('priority');

  const [pendingDelete, setPendingDelete] = useState<Equipment | null>(null);
  const [unknownScannedId, setUnknownScannedId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [invData, logsData] = await Promise.all([
        apiService.getInventory(),
        apiService.getLogs(),
      ]);
      setInventory(invData);
      setLogs(logsData);
    } catch {
      pushToast('error', 'Nepodařilo se načíst data inventáře.');
    }
  }, [pushToast]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const currentUser = await apiService.getCurrentUser();
        if (mounted && currentUser) {
          setUser(currentUser);
          await loadData();
        }
      } finally {
        if (mounted) setInitializing(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadData]);

  const handleLogin = async (email: string, pass: string, stationName?: string) => {
    setAuthLoading(true);
    try {
      const loggedInUser = await apiService.login(email, pass, stationName);
      setUser(loggedInUser);
      await loadData();
      pushToast('success', `Přihlášeno ke stanici ${loggedInUser.stationName}.`);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await apiService.logout();
    setUser(null);
    setInventory([]);
    setLogs([]);
    setSelectedItem(null);
    setQrModalItem(null);
    setView('dashboard');
  };

  const equipmentMap = useMemo(() => {
    const map: Record<string, Equipment> = {};
    for (const item of inventory) {
      map[item.id] = item;
    }
    return map;
  }, [inventory]);

  const stats = useMemo(() => {
    const total = inventory.length;
    const overdue = inventory.filter((i) => i.status === 'Overdue').length;
    const needsCheck = inventory.filter((i) => i.status === 'Needs Check').length;
    const needsRepair = inventory.filter((i) => i.status === 'Needs Repair').length;
    const outOfService = inventory.filter((i) => i.status === 'Out of Service').length;
    const good = inventory.filter((i) => i.status === 'Good').length;
    const readyRate = total > 0 ? Math.round(((total - outOfService - needsRepair) / total) * 100) : 100;
    return { total, overdue, needsCheck, needsRepair, outOfService, good, readyRate };
  }, [inventory]);

  const attentionItems = useMemo(() => {
    return [...inventory]
      .filter((item) => item.status !== 'Good')
      .sort((a, b) => {
        const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
        if (prioDiff !== 0) return prioDiff;
        const dateA = a.nextCheckDate ? new Date(a.nextCheckDate).getTime() : 0;
        const dateB = b.nextCheckDate ? new Date(b.nextCheckDate).getTime() : 0;
        return dateA - dateB;
      });
  }, [inventory]);

  const filteredInventory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...inventory]
      .filter((item) => {
        if (statusFilter !== 'All' && item.status !== statusFilter) return false;
        if (typeFilter !== 'All' && item.type !== typeFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.location.toLowerCase().includes(q) ||
          (item.notes?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
          if (prioDiff !== 0) return prioDiff;
          const dateA = a.nextCheckDate ? new Date(a.nextCheckDate).getTime() : Number.MAX_SAFE_INTEGER;
          const dateB = b.nextCheckDate ? new Date(b.nextCheckDate).getTime() : Number.MAX_SAFE_INTEGER;
          return dateA - dateB;
        }
        if (sortBy === 'nextCheck') {
          const dateA = a.nextCheckDate ? new Date(a.nextCheckDate).getTime() : Number.MAX_SAFE_INTEGER;
          const dateB = b.nextCheckDate ? new Date(b.nextCheckDate).getTime() : Number.MAX_SAFE_INTEGER;
          return dateA - dateB;
        }
        if (sortBy === 'id') {
          return a.id.localeCompare(b.id, 'cs');
        }
        return a.name.localeCompare(b.name, 'cs');
      });
  }, [inventory, searchTerm, statusFilter, typeFilter, sortBy]);

  const openCheckView = (item: Equipment, from: 'dashboard' | 'inventory' = 'inventory') => {
    setSelectedItem(item);
    setReturnView(from);
    setView('check');
  };

  const openEditView = (item: Equipment) => {
    setSelectedItem(item);
    setReturnView('inventory');
    setView('edit');
  };

  const openHistoryView = (item: Equipment) => {
    setSelectedItem(item);
    setReturnView('inventory');
    setView('history');
  };

  const openAddView = (initialId?: string) => {
    setPrefillAddId(initialId);
    setSelectedItem(null);
    setView('add');
  };

  const jumpToInventoryWithFilter = (filter: StatusFilter) => {
    setStatusFilter(filter);
    setTypeFilter('All');
    setSearchTerm('');
    setView('inventory');
  };

  const handleAddEquipment = async (data: EquipmentFormData) => {
    const now = new Date();
    const newItem: Equipment = {
      ...data,
      lastCheckDate: null,
      nextCheckDate: addDays(now, data.maintenanceFrequency).toISOString(),
      status: 'Needs Check',
      createdAt: now.toISOString(),
    };

    try {
      await apiService.saveEquipment(newItem);
      await loadData();
      setPrefillAddId(undefined);
      setView('inventory');
      pushToast('success', `Vybavení „${newItem.name}“ (${newItem.id}) bylo přidáno.`);
    } catch {
      pushToast('error', 'Nepodařilo se uložit nové vybavení.');
    }
  };

  const handleUpdateEquipment = async (data: EquipmentFormData) => {
    if (!selectedItem) return;

    const frequencyChanged = data.maintenanceFrequency !== selectedItem.maintenanceFrequency;
    let nextCheckDate = selectedItem.nextCheckDate;
    if (frequencyChanged) {
      const baseDate = selectedItem.lastCheckDate ? parseISO(selectedItem.lastCheckDate) : new Date();
      nextCheckDate = addDays(baseDate, data.maintenanceFrequency).toISOString();
    }

    const draftItem: Equipment = {
      ...selectedItem,
      ...data,
      nextCheckDate,
    };
    const updatedItem: Equipment = {
      ...draftItem,
      status: computeEquipmentStatus(draftItem),
    };

    try {
      if (selectedItem.id !== updatedItem.id) {
        await apiService.renameEquipment(selectedItem.id, updatedItem);
      } else {
        await apiService.saveEquipment(updatedItem);
      }
      await loadData();
      setSelectedItem(null);
      setView('inventory');
      pushToast('success', `Položka „${updatedItem.name}“ byla aktualizována.`);
    } catch {
      pushToast('error', 'Nepodařilo se aktualizovat vybavení.');
    }
  };

  const handlePerformCheck = async (logData: CheckFormData) => {
    if (!selectedItem) return;

    const now = new Date();
    const checkDate = now.toISOString();
    const nextCheck = addDays(now, selectedItem.maintenanceFrequency).toISOString();

    const newLog: MaintenanceLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      equipmentId: selectedItem.id,
      checkDate,
      performedBy: logData.performedBy,
      notes: logData.notes,
      statusAfter: logData.statusAfter,
    };

    const updatedItem: Equipment = {
      ...selectedItem,
      lastCheckDate: checkDate,
      nextCheckDate: nextCheck,
      status: logData.statusAfter,
    };

    try {
      await Promise.all([apiService.saveLog(newLog), apiService.saveEquipment(updatedItem)]);
      await loadData();
      setSelectedItem(null);
      setView(returnView);
      pushToast(
        'success',
        `Kontrola pro „${updatedItem.name}“ uložena (${getStatusLabel(logData.statusAfter)}).`
      );
    } catch {
      pushToast('error', 'Nepodařilo se uložit záznam kontroly.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const itemToDelete = pendingDelete;
    setPendingDelete(null);

    try {
      await apiService.deleteEquipment(itemToDelete.id);
      await loadData();
      setSelectedItem(null);
      setView('inventory');
      pushToast('info', `Položka „${itemToDelete.name}“ byla odstraněna z inventáře.`);
    } catch {
      pushToast('error', 'Nepodařilo se odstranit vybavení.');
    }
  };

  const handleScan = useCallback(
    (scannedId: string) => {
      setShowScanner(false);
      const normalized = scannedId.trim().toUpperCase();
      const found = inventory.find((i) => i.id.toUpperCase() === normalized);
      if (found) {
        setSelectedItem(found);
        setReturnView('inventory');
        setView('check');
        pushToast('info', `Načteno vybavení ${found.id} — ${found.name}.`);
      } else if (isValidEquipmentId(normalized)) {
        setUnknownScannedId(normalized);
      } else {
        pushToast('error', `Kód „${scannedId}“ neodpovídá žádné položce v inventáři.`);
      }
    },
    [inventory, pushToast]
  );

  const handleExportCsv = () => {
    if (filteredInventory.length === 0) {
      pushToast('info', 'Žádné položky k exportu.');
      return;
    }
    exportInventoryToCsv(filteredInventory, user?.stationName || 'stanice');
    pushToast('success', `Exportováno ${filteredInventory.length} položek do souboru CSV.`);
  };

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-red-600" />
          <span>Načítání evidence FireGuard...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginForm onLogin={handleLogin} loading={authLoading} />;
  }

  const pageMeta: Record<View, { title: string; breadcrumb: string }> = {
    dashboard: { title: 'Přehled stanice', breadcrumb: 'Přehled' },
    inventory: { title: 'Inventář vybavení', breadcrumb: 'Inventář' },
    add: { title: 'Nové vybavení', breadcrumb: 'Inventář / Přidat' },
    edit: { title: 'Úprava vybavení', breadcrumb: 'Inventář / Upravit' },
    check: { title: 'Záznam kontroly', breadcrumb: 'Inventář / Kontrola' },
    history: { title: 'Historie položky', breadcrumb: 'Inventář / Historie' },
    'all-history': { title: 'Protokol kontrol', breadcrumb: 'Protokol kontrol' },
    'qr-labels': { title: 'QR štítky k tisku', breadcrumb: 'QR štítky' },
  };

  const navItems: {
    id: View;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    isActive: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: 'Přehled',
      icon: LayoutDashboard,
      isActive: view === 'dashboard',
    },
    {
      id: 'inventory',
      label: 'Inventář',
      icon: Boxes,
      isActive: ['inventory', 'add', 'edit', 'check', 'history'].includes(view),
    },
    {
      id: 'all-history',
      label: 'Protokol kontrol',
      icon: History,
      isActive: view === 'all-history',
    },
    {
      id: 'qr-labels',
      label: 'QR štítky',
      icon: QrCode,
      isActive: view === 'qr-labels',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
            <Flame className="h-4 w-4" />
          </div>
          <span className="whitespace-nowrap text-base font-bold tracking-tight text-slate-900">
            FireGuard
          </span>
        </div>

        <nav aria-label="Hlavní navigace" className="flex-1 space-y-1 px-3 py-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedItem(null);
                  setView(item.id);
                }}
                className={`flex min-h-[42px] w-full items-center gap-3 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  item.isActive
                    ? 'bg-red-50 font-semibold text-red-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="px-2">
            <div className="truncate text-sm font-semibold text-slate-900">{user.name}</div>
            <div className="truncate text-xs text-slate-500">{user.stationName}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Odhlásit se</span>
          </button>
        </div>
      </aside>

      {/* Main layout area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile Brand */}
            <button
              type="button"
              onClick={() => setView('dashboard')}
              className="flex shrink-0 items-center gap-2 lg:hidden"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white">
                <Flame className="h-4 w-4" />
              </div>
              <span className="whitespace-nowrap text-base font-bold tracking-tight text-slate-900">
                FireGuard
              </span>
            </button>

            {/* Desktop Breadcrumb */}
            <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
              <span className="truncate text-slate-500">{user.stationName}</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900">
                {pageMeta[view].breadcrumb}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
            >
              <ScanLine className="h-4 w-4 text-red-600" />
              <span className="hidden sm:inline">Skenovat QR</span>
              <span className="sm:hidden">Sken</span>
            </button>

            <button
              type="button"
              onClick={() => openAddView()}
              className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              <span>Přidat vybavení</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Odhlásit se"
              aria-label="Odhlásit se"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:py-8">
          {/* DASHBOARD VIEW */}
          {view === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-balance text-slate-900">
                    Přehled stanice
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    {user.stationName} · Přehled provozuschopnosti a termínů pravidelných kontrol
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAddView()}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:hidden"
                >
                  <Plus className="h-4 w-4" />
                  <span>Přidat vybavení</span>
                </button>
              </div>

              {/* 4-column KPI strip */}
              <section
                aria-label="Souhrnné statistiky"
                className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0"
              >
                <button
                  type="button"
                  onClick={() => jumpToInventoryWithFilter('All')}
                  className="p-5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-red-600"
                >
                  <div className="text-xs font-medium text-slate-500">Celkem položek</div>
                  <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {stats.total}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Evidováno na stanici</div>
                </button>

                <button
                  type="button"
                  onClick={() => jumpToInventoryWithFilter('Overdue')}
                  className="border-l border-slate-200 p-5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-red-600 sm:border-l-0"
                >
                  <div className="text-xs font-medium text-slate-500">Po termínu</div>
                  <div
                    className={`mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums ${
                      stats.overdue > 0 ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {stats.overdue}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Okamžitá revize</div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    jumpToInventoryWithFilter(
                      stats.needsRepair > 0 ? 'Needs Repair' : 'Needs Check'
                    )
                  }
                  className="p-5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-red-600"
                >
                  <div className="text-xs font-medium text-slate-500">Ke kontrole a opravě</div>
                  <div
                    className={`mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums ${
                      stats.needsCheck + stats.needsRepair > 0 ? 'text-amber-600' : 'text-slate-900'
                    }`}
                  >
                    {stats.needsCheck + stats.needsRepair}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {stats.needsCheck} kontrol · {stats.needsRepair} oprav
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => jumpToInventoryWithFilter('Good')}
                  className="border-l border-slate-200 p-5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-red-600 sm:border-l-0"
                >
                  <div className="text-xs font-medium text-slate-500">Akceschopnost</div>
                  <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
                    {stats.readyRate}%
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {stats.good} v pořádku · {stats.outOfService} mimo provoz
                  </div>
                </button>
              </section>

              {/* Two-column operational workspace */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Priority attention queue */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Vyžaduje pozornost</h2>
                      <p className="text-xs text-slate-500">
                        Seřazeno podle naléhavosti a nejbližšího termínu kontroly
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToInventoryWithFilter('All')}
                      className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      <span>Celý inventář</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {attentionItems.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                      <p className="text-sm font-medium text-slate-900">
                        Veškeré vybavení je v pořádku
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Aktuálně není žádná položka po termínu ani nevyžaduje opravu.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {attentionItems.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between gap-3 px-6 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                {item.id}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className={`font-semibold ${getStatusTextClass(item.status)}`}>
                                {getStatusLabel(item.status)}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {formatRelativeDue(item.nextCheckDate)}
                              </span>
                            </div>
                            <div className="mt-1 truncate text-sm font-semibold text-slate-900">
                              {item.name}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-slate-500">
                              {item.location} · {getTypeLabel(item.type)}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setQrModalItem(item)}
                              title="QR štítek"
                              aria-label={`QR štítek pro ${item.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                            >
                              <QrCode className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openCheckView(item, 'dashboard')}
                              className="min-h-[36px] whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
                            >
                              Kontrola
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Recent inspection feed */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-5">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Poslední kontroly</h2>
                      <p className="text-xs text-slate-500">Nedávno zapsané revize jednotky</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setView('all-history')}
                      className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      <span>Protokol</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {logs.length === 0 ? (
                    <div className="px-6 py-12 text-center text-sm text-slate-500">
                      Zatím nebyly provedeny žádné kontroly.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {logs.slice(0, 5).map((log) => {
                        const eq = equipmentMap[log.equipmentId];
                        return (
                          <div key={log.id} className="px-6 py-4">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-semibold text-slate-900">
                                {eq ? eq.name : log.equipmentId}
                              </span>
                              <span
                                className={`shrink-0 whitespace-nowrap text-xs font-semibold ${getStatusTextClass(log.statusAfter)}`}
                              >
                                {getStatusLabel(log.statusAfter)}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                              <span>{log.performedBy}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatCzechDate(log.checkDate, 'd. M. yyyy')}
                              </span>
                            </div>
                            {log.notes && (
                              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                                {log.notes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* INVENTORY VIEW */}
          {view === 'inventory' && (
            <div className="space-y-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Inventář vybavení
                  </h1>
                  <p className="mt-1 text-sm text-slate-500 tabular-nums">
                    Zobrazeno {filteredInventory.length} z {inventory.length} evidovaných položek
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('qr-labels')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Tisk QR štítků</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddView()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 sm:hidden"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Přidat</span>
                  </button>
                </div>
              </div>

              {/* Search, Category & Sort Bar */}
              <div className="space-y-3">
                <div className="flex flex-col gap-2.5 md:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Hledat podle názvu, ID, umístění nebo poznámky..."
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 md:flex">
                    <select
                      aria-label="Filtrovat podle kategorie"
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    >
                      <option value="All">Všechny kategorie</option>
                      <option value="Vehicle">Vozidlo</option>
                      <option value="Personal">Osobní výstroj</option>
                      <option value="Tool">Nářadí</option>
                      <option value="Medical">Zdravotnické vybavení</option>
                      <option value="Other">Jiné</option>
                    </select>

                    <select
                      aria-label="Řazení inventáře"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    >
                      <option value="priority">Řadit: Naléhavost</option>
                      <option value="nextCheck">Řadit: Termín kontroly</option>
                      <option value="name">Řadit: Název A–Z</option>
                      <option value="id">Řadit: ID</option>
                    </select>
                  </div>
                </div>

                {/* Segmented status filter bar */}
                <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
                  {STATUS_TABS.map((tab) => {
                    const active = statusFilter === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        onClick={() => setStatusFilter(tab.value)}
                        className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Empty state */}
              {filteredInventory.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
                  <Boxes className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-slate-900">
                    Nebylo nalezeno žádné vybavení
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {inventory.length === 0
                      ? 'Začněte přidáním první položky do evidence stanice.'
                      : 'Zkuste zrušit aktivní filtry nebo upravit vyhledávací dotaz.'}
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-2.5">
                    {(searchTerm || statusFilter !== 'All' || typeFilter !== 'All') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setStatusFilter('All');
                          setTypeFilter('All');
                        }}
                        className="min-h-[40px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Zrušit filtry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddView()}
                      className="min-h-[40px] whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Přidat vybavení
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop High-Density Table */}
                  <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            <th className="py-3 pr-3 pl-5">ID</th>
                            <th className="px-3 py-3">Vybavení</th>
                            <th className="px-3 py-3">Umístění</th>
                            <th className="px-3 py-3">Příští kontrola</th>
                            <th className="px-3 py-3">Stav</th>
                            <th className="py-3 pr-5 pl-3 text-right">Akce</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredInventory.map((item) => (
                            <tr
                              key={item.id}
                              className="transition-colors hover:bg-slate-50/75"
                            >
                              <td className="py-3.5 pr-3 pl-5 align-middle font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                {item.id}
                              </td>
                              <td className="max-w-xs px-3 py-3.5 align-middle">
                                <div className="truncate font-semibold text-slate-900">
                                  {item.name}
                                </div>
                                <div className="truncate text-xs text-slate-500">
                                  {getTypeLabel(item.type)} · Interval {item.maintenanceFrequency}{' '}
                                  dní
                                </div>
                              </td>
                              <td className="px-3 py-3.5 align-middle text-xs text-slate-600">
                                {item.location}
                              </td>
                              <td className="px-3 py-3.5 align-middle">
                                <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                                  {formatCzechDate(item.nextCheckDate, 'd. M. yyyy')}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {formatRelativeDue(item.nextCheckDate)}
                                </div>
                              </td>
                              <td className="px-3 py-3.5 align-middle">
                                <span
                                  className={`whitespace-nowrap text-xs font-semibold ${getStatusTextClass(item.status)}`}
                                >
                                  {getStatusLabel(item.status)}
                                </span>
                              </td>
                              <td className="py-3.5 pr-5 pl-3 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openCheckView(item, 'inventory')}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                                  >
                                    <ClipboardCheck className="h-3.5 w-3.5" />
                                    <span>Kontrola</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQrModalItem(item)}
                                    title="QR štítek"
                                    aria-label={`QR štítek pro ${item.name}`}
                                    className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                                  >
                                    <QrCode className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openHistoryView(item)}
                                    title="Historie kontrol"
                                    aria-label={`Historie kontrol pro ${item.name}`}
                                    className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                                  >
                                    <History className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditView(item)}
                                    title="Upravit vybavení"
                                    aria-label={`Upravit ${item.name}`}
                                    className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Cards List */}
                  <div className="space-y-3 md:hidden">
                    {filteredInventory.map((item) => (
                      <EquipmentCard
                        key={item.id}
                        item={item}
                        onEdit={openEditView}
                        onCheck={(eq) => openCheckView(eq, 'inventory')}
                        onHistory={openHistoryView}
                        onShowQr={setQrModalItem}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ADD VIEW */}
          {view === 'add' && (
            <EquipmentForm
              initialId={prefillAddId}
              existingIds={inventory.map((i) => i.id)}
              onSubmit={handleAddEquipment}
              onCancel={() => {
                setPrefillAddId(undefined);
                setView('inventory');
              }}
            />
          )}

          {/* EDIT VIEW */}
          {view === 'edit' && selectedItem && (
            <EquipmentForm
              initialData={selectedItem}
              existingIds={inventory.map((i) => i.id)}
              onSubmit={handleUpdateEquipment}
              onCancel={() => {
                setSelectedItem(null);
                setView('inventory');
              }}
              onDelete={(item) => setPendingDelete(item)}
            />
          )}

          {/* CHECK VIEW */}
          {view === 'check' && selectedItem && (
            <CheckForm
              equipment={selectedItem}
              defaultPerformer={user.name}
              onSubmit={handlePerformCheck}
              onCancel={() => {
                setSelectedItem(null);
                setView(returnView);
              }}
            />
          )}

          {/* SINGLE ITEM HISTORY VIEW */}
          {view === 'history' && selectedItem && (
            <MaintenanceHistory
              logs={logs.filter((l) => l.equipmentId === selectedItem.id)}
              equipmentMap={equipmentMap}
              equipment={selectedItem}
              onClose={() => {
                setSelectedItem(null);
                setView('inventory');
              }}
              onSelectEquipmentCheck={(eq) => openCheckView(eq, 'inventory')}
            />
          )}

          {/* GLOBAL HISTORY VIEW */}
          {view === 'all-history' && (
            <MaintenanceHistory logs={logs} equipmentMap={equipmentMap} />
          )}

          {/* QR LABELS PRINT SHEET VIEW */}
          {view === 'qr-labels' && (
            <QRLabelsSheet
              items={inventory}
              stationName={user.stationName}
              onSelectEquipment={(item) => setQrModalItem(item)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobilní navigace"
        className="no-print fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              view === 'dashboard' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span className="text-[11px] font-medium">Přehled</span>
          </button>

          <button
            type="button"
            onClick={() => setView('inventory')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              ['inventory', 'add', 'edit', 'check', 'history'].includes(view)
                ? 'text-red-600'
                : 'text-slate-500'
            }`}
          >
            <Boxes className="h-5 w-5" />
            <span className="text-[11px] font-medium">Inventář</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="flex h-full flex-col items-center justify-center gap-1 text-slate-500 transition-colors hover:text-red-600"
          >
            <ScanLine className="h-5 w-5" />
            <span className="text-[11px] font-medium">Skenovat</span>
          </button>

          <button
            type="button"
            onClick={() => setView('all-history')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              view === 'all-history' || view === 'qr-labels' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <History className="h-5 w-5" />
            <span className="text-[11px] font-medium">Protokol</span>
          </button>
        </div>
      </nav>

      {/* Modals & Overlays */}
      {showScanner && (
        <Scanner onScan={handleScan} onClose={() => setShowScanner(false)} />
      )}

      <QRCodeModal
        equipment={qrModalItem}
        stationName={user.stationName}
        onClose={() => setQrModalItem(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Odstranit vybavení?"
        description={
          pendingDelete
            ? `Položka „${pendingDelete.name}“ (${pendingDelete.id}) a celá její historie kontrol budou trvale odstraněny.`
            : ''
        }
        confirmLabel="Odstranit"
        cancelLabel="Zrušit"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(unknownScannedId)}
        title="Vybavení nebylo nalezeno"
        description={
          unknownScannedId
            ? `Kód ${unknownScannedId} zatím není v inventáři evidován. Chcete s tímto ID založit novou položku?`
            : ''
        }
        confirmLabel="Přidat položku"
        cancelLabel="Zavřít"
        onConfirm={() => {
          const idToUse = unknownScannedId || undefined;
          setUnknownScannedId(null);
          openAddView(idToUse);
        }}
        onCancel={() => setUnknownScannedId(null)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
