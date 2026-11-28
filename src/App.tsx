import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, parseISO } from 'date-fns';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Flame,
  History,
  Layers,
  LayoutDashboard,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CategoryFilter,
  CheckFormData,
  Equipment,
  EquipmentCategory,
  EquipmentFormData,
  GlobalEquipmentModel,
  MaintenanceLog,
  SheetSyncConfig,
  SortOption,
  StationSettings,
  StatusFilter,
  ToastMessage,
  User,
} from './types';
import { apiService } from './services/api';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  subscribeAuthState,
} from './services/googleAuth';
import {
  DEFAULT_SHEET_SYNC_CONFIG,
  extractSpreadsheetId,
  fetchLhunikFromGoogleSheet,
  isSheetSyncDue,
} from './services/sheetsSync';
import {
  STATUS_PRIORITY,
  computeEquipmentStatus,
  exportInventoryToCsv,
  formatCzechDate,
  formatIntervalDays,
  formatRelativeDue,
  getStatusLabel,
  getStatusTextClass,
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
import GlobalCatalog from './components/GlobalCatalog';
import QuickCheckModal from './components/QuickCheckModal';
import SettingsMenu from './components/SettingsMenu';
import SettingsModal from './components/SettingsModal';
import BulkCheckModal from './components/BulkCheckModal';

type View =
  | 'dashboard'
  | 'inventory'
  | 'catalog'
  | 'add'
  | 'edit'
  | 'check'
  | 'history'
  | 'all-history'
  | 'qr-labels';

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
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [view, setView] = useState<View>('dashboard');
  const [returnView, setReturnView] = useState<'dashboard' | 'inventory'>('inventory');
  const [categories, setCategories] = useState<EquipmentCategory[]>([]);
  const [models, setModels] = useState<GlobalEquipmentModel[]>([]);
  const [inventory, setInventory] = useState<Equipment[]>([]);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [selectedItem, setSelectedItem] = useState<Equipment | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<Equipment | null>(null);
  const [qrModalItem, setQrModalItem] = useState<Equipment | null>(null);
  const [prefillAddId, setPrefillAddId] = useState<string | undefined>(undefined);
  const [catalogEditModelId, setCatalogEditModelId] = useState<string | null>(null);

  const [showScanner, setShowScanner] = useState(false);
  const [showQuickCheckPicker, setShowQuickCheckPicker] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [selectedInventoryIds, setSelectedInventoryIds] = useState<string[]>([]);
  const [showBulkCheckModal, setShowBulkCheckModal] = useState(false);
  const [stationSettings, setStationSettings] = useState<StationSettings>({
    stationName: 'Centrální stanice 01',
    stationCode: 'JPO II · Stanice 01',
    stationAddress: '',
    warningDaysBeforeDue: 3,
    locations: [
      { id: 'loc-cas-30r', name: 'CAS 30R', sortOrder: 0 },
      { id: 'loc-da', name: 'DA (Dopravní automobil)', sortOrder: 1 },
      { id: 'loc-boat', name: 'Člun', sortOrder: 2 },
      { id: 'loc-garage', name: 'Stanice · Garáž', sortOrder: 3 },
      { id: 'loc-storage', name: 'Stanice · Sklad', sortOrder: 4 },
      { id: 'loc-trailer', name: 'Technický přívěs', sortOrder: 5 },
    ],
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [sortBy, setSortBy] = useState<SortOption>('priority');

  const [pendingDelete, setPendingDelete] = useState<Equipment | null>(null);
  const [unknownScannedId, setUnknownScannedId] = useState<string | null>(null);
  const [newlyCreatedModelPrompt, setNewlyCreatedModelPrompt] =
    useState<GlobalEquipmentModel | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Google Sheets "Lhůtník" sync state (persisted in PostgreSQL per station; OAuth token strictly in memory)
  const [sheetSyncConfig, setSheetSyncConfig] = useState<SheetSyncConfig>(() => ({
    ...DEFAULT_SHEET_SYNC_CONFIG,
  }));
  const sheetSyncConfigRef = useRef<SheetSyncConfig>(sheetSyncConfig);
  sheetSyncConfigRef.current = sheetSyncConfig;
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [sheetSyncing, setSheetSyncing] = useState(false);
  const [sheetSyncError, setSheetSyncError] = useState<string | null>(null);
  const autoSyncAttemptedRef = useRef(false);

  const isAdmin = user?.role === 'admin';

  const pushToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadData = useCallback(async () => {
    try {
      const data = await apiService.bootstrap();
      setUser(data.user);
      setStationSettings(data.stationSettings);
      setCategories(data.categories);
      setModels(data.models);
      setInventory(data.inventory);
      setLogs(data.logs);
      if (data.sheetSyncConfig) {
        const merged: SheetSyncConfig = {
          ...DEFAULT_SHEET_SYNC_CONFIG,
          ...data.sheetSyncConfig,
        };
        sheetSyncConfigRef.current = merged;
        setSheetSyncConfig(merged);
      }
      setDataError(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Nepodařilo se načíst data inventáře.';
      setDataError(msg);
      pushToast('error', msg);
    }
  }, [pushToast]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAuthState(async (fbUser, sheetsAccessToken) => {
      if (!active) return;

      if (!fbUser) {
        setUser(null);
        setCategories([]);
        setModels([]);
        setInventory([]);
        setLogs([]);
        setGoogleConnected(false);
        setGoogleUserEmail(null);
        setInitializing(false);
        return;
      }

      setGoogleConnected(Boolean(sheetsAccessToken));
      setGoogleUserEmail(fbUser.email ?? fbUser.displayName ?? null);

      try {
        const data = await apiService.bootstrap();
        if (!active) return;
        setUser(data.user);
        setStationSettings(data.stationSettings);
        setCategories(data.categories);
        setModels(data.models);
        setInventory(data.inventory);
        setLogs(data.logs);
        const mergedSync: SheetSyncConfig = {
          ...DEFAULT_SHEET_SYNC_CONFIG,
          ...(data.sheetSyncConfig ?? {}),
        };
        sheetSyncConfigRef.current = mergedSync;
        setSheetSyncConfig(mergedSync);
        setAuthError(null);
        setDataError(null);
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Nepodařilo se ověřit přihlášení a načíst data stanice.';
        setAuthError(msg);
        pushToast('error', msg);
      } finally {
        if (active) setInitializing(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [pushToast]);

  const persistSheetSyncConfig = useCallback(
    (nextConfig: SheetSyncConfig) => {
      sheetSyncConfigRef.current = nextConfig;
      setSheetSyncConfig(nextConfig);
      if (user?.role === 'admin') {
        void apiService.saveSheetSyncConfig(nextConfig).catch(() => {
          pushToast('error', 'Nepodařilo se uložit nastavení synchronizace.');
        });
      }
    },
    [pushToast, user?.role]
  );

  const handleUpdateSheetSyncConfig = useCallback(
    (patch: Partial<SheetSyncConfig>) => {
      setSheetSyncError(null);
      const next: SheetSyncConfig = {
        ...sheetSyncConfigRef.current,
        ...patch,
      };
      persistSheetSyncConfig(next);
      if (patch.spreadsheetId !== undefined || patch.checkInterval !== undefined) {
        autoSyncAttemptedRef.current = false;
      }
    },
    [persistSheetSyncConfig]
  );

  const handleCheckSheetNow = useCallback(
    async (override?: {
      spreadsheetUrlOrId?: string;
      sheetName?: string;
      forceApply?: boolean;
      accessTokenOverride?: string;
    }) => {
      const latestConfig = sheetSyncConfigRef.current;
      const token = override?.accessTokenOverride ?? getGoogleAccessToken();
      if (!token) {
        setGoogleConnected(false);
        setSheetSyncError(
          'Pro kontrolu tabulky Google Sheets se nejprve přihlaste účtem Google.'
        );
        return;
      }

      const rawSource = override?.spreadsheetUrlOrId ?? latestConfig.spreadsheetUrlOrId;
      const spreadsheetId = override?.spreadsheetUrlOrId
        ? extractSpreadsheetId(override.spreadsheetUrlOrId)
        : latestConfig.spreadsheetId || extractSpreadsheetId(rawSource);

      if (!spreadsheetId) {
        setSheetSyncError('Zadejte prosím platný odkaz nebo ID tabulky Google Sheets „Lhůtník“.');
        return;
      }

      const targetSheetName =
        override && 'sheetName' in override ? override.sheetName : latestConfig.sheetName;

      setSheetSyncing(true);
      setSheetSyncError(null);
      try {
        const result = await fetchLhunikFromGoogleSheet(spreadsheetId, targetSheetName, token);
        const nowIso = new Date().toISOString();
        const hasChanged =
          Boolean(override?.forceApply) ||
          !latestConfig.lastContentHash ||
          result.contentHash !== latestConfig.lastContentHash;

        if (hasChanged) {
          const summary = await apiService.syncGlobalCatalogFromSheet(result.categories);
          const updatedConfig: SheetSyncConfig = {
            ...latestConfig,
            spreadsheetUrlOrId: rawSource.trim() || spreadsheetId,
            spreadsheetId,
            spreadsheetTitle: result.spreadsheetTitle,
            sheetName: result.sheetName,
            availableSheets: result.availableSheets,
            lastCheckedAt: nowIso,
            lastUpdatedAt: nowIso,
            lastContentHash: result.contentHash,
            lastRowCount: summary.ruleCount,
            lastCategoryCount: summary.categoryCount,
          };
          await apiService.saveSheetSyncConfig(updatedConfig);
          sheetSyncConfigRef.current = updatedConfig;
          setSheetSyncConfig(updatedConfig);
          await loadData();
          pushToast(
            'success',
            `Globální seznam aktualizován ze zdroje „${result.spreadsheetTitle}“ (${summary.categoryCount} kategorií, ${summary.ruleCount} pravidel).`
          );
        } else {
          const checkedConfig: SheetSyncConfig = {
            ...latestConfig,
            spreadsheetUrlOrId: rawSource.trim() || spreadsheetId,
            spreadsheetId,
            spreadsheetTitle: result.spreadsheetTitle,
            sheetName: result.sheetName,
            availableSheets: result.availableSheets,
            lastCheckedAt: nowIso,
            lastRowCount: result.rules.length,
            lastCategoryCount: result.categories.length,
          };
          await apiService.saveSheetSyncConfig(checkedConfig);
          sheetSyncConfigRef.current = checkedConfig;
          setSheetSyncConfig(checkedConfig);
          pushToast(
            'info',
            `Tabulka „${result.spreadsheetTitle}“ je aktuální — žádné nové změny.`
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Synchronizace s Google Sheets selhala.';
        if (message === 'AUTH_EXPIRED') {
          clearGoogleAccessToken();
          setGoogleConnected(false);
          const expiredMsg =
            'Přihlášení k účtu Google vypršelo. Přihlaste se prosím znovu pro načtení tabulky.';
          setSheetSyncError(expiredMsg);
          pushToast('error', expiredMsg);
        } else {
          setSheetSyncError(message);
          pushToast('error', message);
        }
      } finally {
        setSheetSyncing(false);
      }
    },
    [loadData, pushToast]
  );

  const handleAppGoogleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { user: fbUser, accessToken } = await googleSignIn();
      setGoogleConnected(Boolean(accessToken));
      setGoogleUserEmail(fbUser.email ?? fbUser.displayName ?? null);
      const data = await apiService.bootstrap();
      setUser(data.user);
      setStationSettings(data.stationSettings);
      setCategories(data.categories);
      setModels(data.models);
      setInventory(data.inventory);
      setLogs(data.logs);
      const mergedSync: SheetSyncConfig = {
        ...DEFAULT_SHEET_SYNC_CONFIG,
        ...(data.sheetSyncConfig ?? {}),
      };
      sheetSyncConfigRef.current = mergedSync;
      setSheetSyncConfig(mergedSync);
      pushToast('success', `Přihlášeno ke stanici ${data.user.stationName}.`);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Přihlášení účtem Google bylo zrušeno nebo se nezdařilo.';
      setAuthError(message);
      throw new Error(message);
    } finally {
      setAuthLoading(false);
    }
  }, [pushToast]);

  const handleGoogleSignIn = useCallback(async () => {
    setGoogleAuthLoading(true);
    setSheetSyncError(null);
    try {
      const { user: fbUser, accessToken } = await googleSignIn();
      setGoogleConnected(Boolean(accessToken));
      setGoogleUserEmail(fbUser.email ?? fbUser.displayName ?? null);
      pushToast('success', 'Účet Google byl připojen ke čtení tabulek Google Sheets.');

      const currentCfg = sheetSyncConfigRef.current;
      if (accessToken && currentCfg.spreadsheetId && isSheetSyncDue(currentCfg)) {
        autoSyncAttemptedRef.current = true;
        await handleCheckSheetNow({ accessTokenOverride: accessToken });
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Přihlášení účtem Google bylo zrušeno nebo se nezdařilo.';
      setSheetSyncError(message);
    } finally {
      setGoogleAuthLoading(false);
    }
  }, [handleCheckSheetNow, pushToast]);

  const handleGoogleSignOut = useCallback(async () => {
    clearGoogleAccessToken();
    setGoogleConnected(false);
    setSheetSyncError(null);
    pushToast('info', 'Přístup ke čtení Google Sheets byl v této relaci odpojen.');
  }, [pushToast]);

  // Automatic weekly/monthly update check whenever due and Google Sheets token is active
  useEffect(() => {
    if (
      user &&
      isAdmin &&
      googleConnected &&
      sheetSyncConfig.spreadsheetId &&
      isSheetSyncDue(sheetSyncConfig) &&
      !sheetSyncing &&
      !autoSyncAttemptedRef.current
    ) {
      autoSyncAttemptedRef.current = true;
      void handleCheckSheetNow();
    }
  }, [user, isAdmin, googleConnected, sheetSyncConfig, sheetSyncing, handleCheckSheetNow]);

  // Periodic background check while app remains open so weekly/monthly interval triggers automatically
  useEffect(() => {
    if (!user || !isAdmin || !sheetSyncConfig.spreadsheetId) return;
    const intervalId = window.setInterval(() => {
      const cfg = sheetSyncConfigRef.current;
      if (getGoogleAccessToken() && isSheetSyncDue(cfg)) {
        autoSyncAttemptedRef.current = false;
        void handleCheckSheetNow();
      }
    }, 60 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [user, isAdmin, sheetSyncConfig.spreadsheetId, handleCheckSheetNow]);

  const handleLogout = async () => {
    await googleSignOut();
    setUser(null);
    setCategories([]);
    setModels([]);
    setInventory([]);
    setLogs([]);
    setSelectedItem(null);
    setQrModalItem(null);
    setShowSettingsModal(false);
    setGoogleConnected(false);
    setGoogleUserEmail(null);
    setView('dashboard');
  };

  const handleSaveSettings = async (payload: {
    userName: string;
    userEmail: string;
    stationSettings: StationSettings;
  }) => {
    const { user: updatedUser, stationSettings: updatedSettings } =
      await apiService.saveUserAndStationSettings(payload);
    setUser(updatedUser);
    setStationSettings(updatedSettings);
    await loadData();
    pushToast('success', 'Nastavení uživatele a stanice bylo uloženo.');
  };

  const categoryMap = useMemo(() => {
    const map: Record<string, EquipmentCategory> = {};
    for (const cat of categories) map[cat.id] = cat;
    return map;
  }, [categories]);

  const modelMap = useMemo(() => {
    const map: Record<string, GlobalEquipmentModel> = {};
    for (const mod of models) map[mod.id] = mod;
    return map;
  }, [models]);

  const equipmentMap = useMemo(() => {
    const map: Record<string, Equipment> = {};
    for (const item of inventory) map[item.id] = item;
    return map;
  }, [inventory]);

  const pendingReviewModels = useMemo(
    () => models.filter((m) => m.needsAdminReview),
    [models]
  );

  const stats = useMemo(() => {
    const total = inventory.length;
    const overdue = inventory.filter((i) => i.status === 'Overdue').length;
    const needsCheck = inventory.filter((i) => i.status === 'Needs Check').length;
    const needsRepair = inventory.filter((i) => i.status === 'Needs Repair').length;
    const outOfService = inventory.filter((i) => i.status === 'Out of Service').length;
    const good = inventory.filter((i) => i.status === 'Good').length;
    const readyRate =
      total > 0 ? Math.round(((total - outOfService - needsRepair) / total) * 100) : 100;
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
        if (categoryFilter !== 'All' && item.categoryId !== categoryFilter) return false;
        if (!q) return true;
        const catName = categoryMap[item.categoryId]?.name.toLowerCase() ?? '';
        const modName = modelMap[item.modelId]?.name.toLowerCase() ?? '';
        return (
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          (item.inventoryNumber?.toLowerCase().includes(q) ?? false) ||
          (item.serialNumber?.toLowerCase().includes(q) ?? false) ||
          item.location.toLowerCase().includes(q) ||
          catName.includes(q) ||
          modName.includes(q) ||
          (item.notes?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
          if (prioDiff !== 0) return prioDiff;
          const dateA = a.nextCheckDate
            ? new Date(a.nextCheckDate).getTime()
            : Number.MAX_SAFE_INTEGER;
          const dateB = b.nextCheckDate
            ? new Date(b.nextCheckDate).getTime()
            : Number.MAX_SAFE_INTEGER;
          return dateA - dateB;
        }
        if (sortBy === 'nextCheck') {
          const dateA = a.nextCheckDate
            ? new Date(a.nextCheckDate).getTime()
            : Number.MAX_SAFE_INTEGER;
          const dateB = b.nextCheckDate
            ? new Date(b.nextCheckDate).getTime()
            : Number.MAX_SAFE_INTEGER;
          return dateA - dateB;
        }
        if (sortBy === 'id') {
          return a.id.localeCompare(b.id, 'cs');
        }
        return a.name.localeCompare(b.name, 'cs');
      });
  }, [inventory, searchTerm, statusFilter, categoryFilter, sortBy, categoryMap, modelMap]);

  const selectedInventoryItems = useMemo(
    () => inventory.filter((item) => selectedInventoryIds.includes(item.id)),
    [inventory, selectedInventoryIds]
  );

  const selectedIntervals = useMemo(
    () =>
      Array.from(
        new Set<number>(selectedInventoryItems.map((item) => item.maintenanceFrequency))
      ).sort((a, b) => a - b),
    [selectedInventoryItems]
  );

  const canBulkCheck =
    selectedInventoryItems.length > 0 && selectedIntervals.length === 1;

  const allFilteredSelected =
    filteredInventory.length > 0 &&
    filteredInventory.every((item) => selectedInventoryIds.includes(item.id));

  const someFilteredSelected =
    !allFilteredSelected &&
    filteredInventory.some((item) => selectedInventoryIds.includes(item.id));

  const toggleSelectItem = (id: string) => {
    setSelectedInventoryIds((prev) =>
      prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredInventory.map((item) => item.id);
    if (allFilteredSelected) {
      setSelectedInventoryIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedInventoryIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkCheckSubmit = async (logData: CheckFormData) => {
    try {
      const count = await apiService.performBulkCheck(
        selectedInventoryItems.map((i) => i.id),
        logData
      );
      await loadData();
      setShowBulkCheckModal(false);
      setSelectedInventoryIds([]);
      pushToast(
        'success',
        `Hromadná kontrola byla zapsána pro ${count} ${
          count === 1 ? 'položku' : count <= 4 ? 'položky' : 'položek'
        }.`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se uložit hromadnou kontrolu.'
      );
    }
  };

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
    setDuplicateSource(null);
    setView('add');
  };

  const openDuplicateView = (item: Equipment) => {
    setPrefillAddId(undefined);
    setSelectedItem(null);
    setDuplicateSource(item);
    setView('add');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openModelInCatalog = (modelId: string) => {
    setCatalogEditModelId(modelId);
    setView('catalog');
  };

  const jumpToInventoryWithFilter = (filter: StatusFilter) => {
    setStatusFilter(filter);
    setCategoryFilter('All');
    setSearchTerm('');
    setView('inventory');
  };

  const resolveOrCreateGlobalModel = async (
    data: EquipmentFormData
  ): Promise<{ modelId: string; createdModel: GlobalEquipmentModel | null }> => {
    if (data.newModelName) {
      const created = await apiService.createModelFromCategoryDefaults({
        categoryId: data.categoryId,
        name: data.newModelName,
        manufacturer: data.newModelManufacturer,
        checkIntervalDays: data.maintenanceFrequency,
        createdByAdmin: false, // Flag for Admin review so exact checks can be entered
      });
      return { modelId: created.id, createdModel: created };
    }
    return { modelId: data.modelId, createdModel: null };
  };

  const handleAddEquipment = async (data: EquipmentFormData) => {
    try {
      const { modelId, createdModel } = await resolveOrCreateGlobalModel(data);
      const now = new Date();
      const newItem: Equipment = {
        id: data.id,
        name: data.name,
        inventoryNumber: data.inventoryNumber,
        serialNumber: data.serialNumber,
        categoryId: data.categoryId,
        modelId,
        locationId: data.locationId ?? null,
        location: data.location,
        maintenanceFrequency: data.maintenanceFrequency,
        notes: data.notes,
        lastCheckDate: null,
        nextCheckDate: addDays(now, data.maintenanceFrequency).toISOString(),
        status: 'Needs Check',
        createdAt: now.toISOString(),
      };

      await apiService.saveEquipment(newItem);
      await loadData();
      setPrefillAddId(undefined);
      setDuplicateSource(null);
      setView('inventory');

      if (createdModel) {
        const catName = categoryMap[createdModel.categoryId]?.name ?? 'kategorie';
        pushToast(
          'success',
          `Přidáno „${newItem.name}“ a založen nový globální model „${createdModel.name}“ (${catName}).`
        );
        if (isAdmin) {
          setNewlyCreatedModelPrompt(createdModel);
        }
      } else {
        pushToast('success', `Vybavení „${newItem.name}“ (${newItem.id}) bylo přidáno.`);
      }
    } catch {
      pushToast('error', 'Nepodařilo se uložit nové vybavení.');
    }
  };

  const handleUpdateEquipment = async (data: EquipmentFormData) => {
    if (!selectedItem) return;

    try {
      const { modelId, createdModel } = await resolveOrCreateGlobalModel(data);

      const frequencyChanged = data.maintenanceFrequency !== selectedItem.maintenanceFrequency;
      let nextCheckDate = selectedItem.nextCheckDate;
      if (frequencyChanged) {
        const baseDate = selectedItem.lastCheckDate
          ? parseISO(selectedItem.lastCheckDate)
          : new Date();
        nextCheckDate = addDays(baseDate, data.maintenanceFrequency).toISOString();
      }

      const draftItem: Equipment = {
        ...selectedItem,
        id: data.id,
        name: data.name,
        inventoryNumber: data.inventoryNumber,
        serialNumber: data.serialNumber,
        categoryId: data.categoryId,
        modelId,
        locationId: data.locationId ?? null,
        location: data.location,
        maintenanceFrequency: data.maintenanceFrequency,
        notes: data.notes,
        nextCheckDate,
      };
      const updatedItem: Equipment = {
        ...draftItem,
        status: computeEquipmentStatus(draftItem),
      };

      if (selectedItem.id !== updatedItem.id) {
        await apiService.renameEquipment(selectedItem.id, updatedItem);
      } else {
        await apiService.saveEquipment(updatedItem);
      }
      await loadData();
      setSelectedItem(null);
      setView('inventory');

      if (createdModel && isAdmin) {
        setNewlyCreatedModelPrompt(createdModel);
      }
      pushToast('success', `Položka „${updatedItem.name}“ byla aktualizována.`);
    } catch {
      pushToast('error', 'Nepodařilo se aktualizovat vybavení.');
    }
  };

  const handlePerformCheck = async (logData: CheckFormData) => {
    if (!selectedItem) return;

    const parsedCheckDate = logData.checkDate ? parseISO(logData.checkDate) : new Date();
    const effectiveDate = Number.isNaN(parsedCheckDate.getTime()) ? new Date() : parsedCheckDate;
    const checkDate = effectiveDate.toISOString();
    const nextCheck = addDays(effectiveDate, selectedItem.maintenanceFrequency).toISOString();

    const newLog: MaintenanceLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      equipmentId: selectedItem.id,
      checkDate,
      performedBy: logData.performedBy,
      notes: logData.notes,
      statusAfter: logData.statusAfter,
      completedTasks: logData.completedTasks,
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

  const handleSaveGlobalModel = async (
    model: GlobalEquipmentModel,
    syncToUnits: boolean
  ) => {
    try {
      await apiService.saveModel(model, syncToUnits);
      await loadData();
      pushToast(
        'success',
        `Globální model „${model.name}“ uložen (${model.periodicalChecks.length} kontrolních úkonů).`
      );
    } catch {
      pushToast('error', 'Nepodařilo se uložit globální model.');
    }
  };

  const handleDeleteGlobalModel = async (model: GlobalEquipmentModel) => {
    try {
      await apiService.deleteModel(model.id);
      await loadData();
      pushToast('info', `Model „${model.name}“ byl odstraněn z globálního katalogu.`);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Model nelze odstranit.'
      );
    }
  };

  const handleSaveCategory = async (category: EquipmentCategory) => {
    try {
      await apiService.saveCategory(category);
      await loadData();
      pushToast('success', `Kategorie „${category.name}“ byla uložena.`);
    } catch {
      pushToast('error', 'Nepodařilo se uložit kategorii.');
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
    exportInventoryToCsv(
      filteredInventory,
      user?.stationName || 'stanice',
      categoryMap,
      modelMap
    );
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
    return (
      <LoginForm
        onGoogleSignIn={handleAppGoogleSignIn}
        loading={authLoading}
        externalError={authError}
      />
    );
  }

  const pageMeta: Record<View, { title: string; breadcrumb: string }> = {
    dashboard: { title: 'Přehled stanice', breadcrumb: 'Přehled' },
    inventory: { title: 'Inventář vybavení', breadcrumb: 'Inventář' },
    catalog: { title: 'Globální katalog', breadcrumb: 'Globální katalog' },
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
    metaCount?: number;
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
      id: 'catalog',
      label: 'Globální katalog',
      icon: Layers,
      isActive: view === 'catalog',
      metaCount: isAdmin ? pendingReviewModels.length : 0,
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
                className={`flex min-h-[42px] w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  item.isActive
                    ? 'bg-red-50 font-semibold text-red-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.metaCount && item.metaCount > 0 ? (
                  <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                    {item.metaCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="px-2">
            <div className="truncate text-sm font-semibold text-slate-900">{user.name}</div>
            <div className="truncate text-xs text-slate-500">
              {user.stationName} · {isAdmin ? 'Správce' : 'Člen'}
            </div>
            {stationSettings.stationCode && (
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {stationSettings.stationCode}
              </div>
            )}
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="mt-3 flex min-h-[38px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Nastavení stanice</span>
            </button>
          )}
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

            <SettingsMenu
              user={user}
              isAdmin={isAdmin}
              onOpenSettings={() => setShowSettingsModal(true)}
              onOpenCatalog={() => {
                setSelectedItem(null);
                setView('catalog');
              }}
              onLogout={handleLogout}
            />
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:py-8">
          {dataError && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-900"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{dataError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Zkusit znovu</span>
              </button>
            </div>
          )}

          {/* DASHBOARD VIEW */}
          {view === 'dashboard' && (
            <div className="space-y-7">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-balance text-slate-900">
                  {stationSettings.stationName || user.stationName}
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Přehled provozuschopnosti a termínů pravidelných kontrol
                </p>
              </div>

              {/* Quick Actions Bar */}
              <section aria-label="Rychlé akce" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setShowQuickCheckPicker(true)}
                  className="flex min-h-[64px] items-center gap-3 rounded-2xl bg-red-600 px-4 py-3.5 text-left text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <ClipboardCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">Přidat novou kontrolu</div>
                    <div className="hidden truncate text-xs text-red-100 sm:block">
                      Vybrat kus a zapsat revizi
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-left text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <ScanLine className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">Skenovat QR</div>
                    <div className="hidden truncate text-xs text-slate-500 sm:block">
                      Fotoaparát nebo ruční ID
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openAddView()}
                  className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-left text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Plus className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">Přidat vybavení</div>
                    <div className="hidden truncate text-xs text-slate-500 sm:block">
                      Nový kus do inventáře
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setView('qr-labels')}
                  className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-left text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">QR štítky k tisku</div>
                    <div className="hidden truncate text-xs text-slate-500 sm:block">
                      Tiskový arch pro techniku
                    </div>
                  </div>
                </button>
              </section>

              {/* Admin notice for newly created global models awaiting exact periodical checks */}
              {isAdmin && pendingReviewModels.length > 0 && (
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-amber-950">
                      Nové globální modely čekají na přesné nastavení kontrol ({pendingReviewModels.length})
                    </div>
                    <p className="mt-0.5 truncate text-xs text-amber-800">
                      {pendingReviewModels.map((m) => m.name).join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModelInCatalog(pendingReviewModels[0].id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:self-auto"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Nastavit kontroly</span>
                  </button>
                </div>
              )}

              {/* Admin notice when scheduled weekly/monthly Google Sheets "Lhůtník" check is due */}
              {isAdmin &&
                sheetSyncConfig.spreadsheetId &&
                isSheetSyncDue(sheetSyncConfig) && (
                  <div className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-5 py-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                        <FileSpreadsheet className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-emerald-950">
                          Naplánovaná kontrola tabulky „{sheetSyncConfig.spreadsheetTitle || 'Lhůtník'}“
                        </div>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          {sheetSyncConfig.checkInterval === 'weekly'
                            ? 'Týdenní kontrola aktualizací globálního seznamu je připravena ke spuštění.'
                            : 'Měsíční kontrola aktualizací globálního seznamu je připravena ke spuštění.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
                      {googleConnected ? (
                        <button
                          type="button"
                          disabled={sheetSyncing}
                          onClick={() => void handleCheckSheetNow()}
                          className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${sheetSyncing ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {sheetSyncing ? 'Kontroluji...' : 'Zkontrolovat aktualizace'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={googleAuthLoading}
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${googleAuthLoading ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {googleAuthLoading
                              ? 'Přihlašování...'
                              : 'Přihlásit Google a zkontrolovat'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setView('catalog')}
                        className="inline-flex min-h-[38px] items-center whitespace-nowrap rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-50"
                      >
                        Nastavení
                      </button>
                    </div>
                  </div>
                )}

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
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {models.length} modelů v katalogu
                  </div>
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
                      {attentionItems.slice(0, 6).map((item) => {
                        const cat = categoryMap[item.categoryId];
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-3 px-6 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                  {item.id}
                                </span>
                                {item.inventoryNumber && (
                                  <>
                                    <span className="text-slate-300" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono text-slate-600">
                                      ev.č. {item.inventoryNumber}
                                    </span>
                                  </>
                                )}
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={`font-semibold ${getStatusTextClass(item.status)}`}
                                >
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
                                {item.location} · {cat?.name ?? 'Ostatní'}
                                {item.serialNumber ? ` · Výr. č.: ${item.serialNumber}` : ''}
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
                        );
                      })}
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
                      placeholder="Hledat podle názvu, modelu, ID, ev.č., výr. č., umístění..."
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 md:flex">
                    <select
                      aria-label="Filtrovat podle kategorie"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    >
                      <option value="All">Všechny kategorie</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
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

              {/* Contextual Bulk Action Bar */}
              {selectedInventoryItems.length > 0 && (
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-slate-900">
                      <span className="tabular-nums">
                        Vybráno {selectedInventoryItems.length}{' '}
                        {selectedInventoryItems.length === 1
                          ? 'položka'
                          : selectedInventoryItems.length <= 4
                            ? 'položky'
                            : 'položek'}
                      </span>
                      {canBulkCheck && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-medium text-emerald-700 tabular-nums">
                            Společný interval {formatIntervalDays(selectedIntervals[0])}
                          </span>
                        </>
                      )}
                    </div>
                    {!canBulkCheck && (
                      <div className="mt-1 flex items-start gap-1.5 text-xs text-amber-700">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Vybrané položky mají různé intervaly (
                          {selectedIntervals.map((d) => formatIntervalDays(d)).join(', ')}) — pro
                          hromadnou kontrolu vyberte kusy se stejným intervalem.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedInventoryIds([])}
                      className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Zrušit výběr</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canBulkCheck}
                      onClick={() => setShowBulkCheckModal(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      <ClipboardCheck className="h-4 w-4" />
                      <span>Zaznamenat kontrolu</span>
                    </button>
                  </div>
                </div>
              )}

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
                    {(searchTerm || statusFilter !== 'All' || categoryFilter !== 'All') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setStatusFilter('All');
                          setCategoryFilter('All');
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
                            <th className="w-11 py-3 pr-2 pl-5">
                              <input
                                type="checkbox"
                                checked={allFilteredSelected}
                                ref={(el) => {
                                  if (el) el.indeterminate = someFilteredSelected;
                                }}
                                onChange={toggleSelectAllFiltered}
                                aria-label="Vybrat všechny zobrazené položky"
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-red-600"
                              />
                            </th>
                            <th className="px-3 py-3">ID / ev.č.</th>
                            <th className="px-3 py-3">Vybavení a globální model</th>
                            <th className="px-3 py-3">Umístění</th>
                            <th className="px-3 py-3">Příští kontrola</th>
                            <th className="px-3 py-3">Stav</th>
                            <th className="py-3 pr-5 pl-3 text-right">Akce</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredInventory.map((item) => {
                            const cat = categoryMap[item.categoryId];
                            const model = modelMap[item.modelId];
                            const isSelected = selectedInventoryIds.includes(item.id);
                            return (
                              <tr
                                key={item.id}
                                className={`transition-colors ${
                                  isSelected ? 'bg-red-50/40' : 'hover:bg-slate-50/75'
                                }`}
                              >
                                <td className="w-11 py-3.5 pr-2 pl-5 align-middle">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleSelectItem(item.id)}
                                    aria-label={`Vybrat ${item.name}`}
                                    className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-red-600"
                                  />
                                </td>
                                <td className="px-3 py-3.5 align-middle">
                                  <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                                    {item.id}
                                  </div>
                                  {item.inventoryNumber && (
                                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                                      ev.č. {item.inventoryNumber}
                                    </div>
                                  )}
                                </td>
                                <td className="max-w-xs px-3 py-3.5 align-middle">
                                  <div className="truncate font-semibold text-slate-900">
                                    {item.name}
                                  </div>
                                  <div className="truncate text-xs text-slate-500">
                                    {cat?.name ?? 'Ostatní'}
                                    {model ? ` · ${model.name}` : ''} ·{' '}
                                    {formatIntervalDays(item.maintenanceFrequency)}
                                  </div>
                                  {item.serialNumber && (
                                    <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                                      Výr. č.: {item.serialNumber}
                                    </div>
                                  )}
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
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Cards List */}
                  <div className="space-y-3 md:hidden">
                    <div className="flex items-center justify-between px-1">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleSelectAllFiltered}
                          className="h-4 w-4 rounded border-slate-300 accent-red-600"
                        />
                        <span>Vybrat vše ({filteredInventory.length})</span>
                      </label>
                    </div>
                    {filteredInventory.map((item) => (
                      <EquipmentCard
                        key={item.id}
                        item={item}
                        categoryName={categoryMap[item.categoryId]?.name ?? 'Ostatní'}
                        modelName={modelMap[item.modelId]?.name}
                        selected={selectedInventoryIds.includes(item.id)}
                        onToggleSelect={toggleSelectItem}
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

          {/* GLOBAL CATALOG VIEW */}
          {view === 'catalog' && (
            <GlobalCatalog
              categories={categories}
              models={models}
              inventory={inventory}
              isAdmin={isAdmin}
              initialEditModelId={catalogEditModelId}
              onClearInitialEdit={() => setCatalogEditModelId(null)}
              onSaveModel={handleSaveGlobalModel}
              onDeleteModel={handleDeleteGlobalModel}
              onSaveCategory={handleSaveCategory}
              sheetSyncConfig={sheetSyncConfig}
              googleConnected={googleConnected}
              googleUserEmail={googleUserEmail}
              googleAuthLoading={googleAuthLoading}
              sheetSyncing={sheetSyncing}
              sheetSyncError={sheetSyncError}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onUpdateSheetSyncConfig={handleUpdateSheetSyncConfig}
              onCheckSheetNow={handleCheckSheetNow}
            />
          )}

          {/* ADD VIEW */}
          {view === 'add' && (
            <EquipmentForm
              key={duplicateSource ? `dup-${duplicateSource.id}` : `add-${prefillAddId ?? 'new'}`}
              duplicateFrom={duplicateSource ?? undefined}
              initialId={prefillAddId}
              existingIds={inventory.map((i) => i.id)}
              categories={categories}
              models={models}
              stationLocations={stationSettings.locations}
              isAdmin={isAdmin}
              onSubmit={handleAddEquipment}
              onCancel={() => {
                setPrefillAddId(undefined);
                setDuplicateSource(null);
                setView('inventory');
              }}
              onEditModelInCatalog={openModelInCatalog}
              onManageLocations={isAdmin ? () => setShowSettingsModal(true) : undefined}
            />
          )}

          {/* EDIT VIEW */}
          {view === 'edit' && selectedItem && (
            <EquipmentForm
              key={`edit-${selectedItem.id}`}
              initialData={selectedItem}
              existingIds={inventory.map((i) => i.id)}
              categories={categories}
              models={models}
              stationLocations={stationSettings.locations}
              isAdmin={isAdmin}
              onSubmit={handleUpdateEquipment}
              onCancel={() => {
                setSelectedItem(null);
                setView('inventory');
              }}
              onDelete={(item) => setPendingDelete(item)}
              onDuplicate={openDuplicateView}
              onEditModelInCatalog={openModelInCatalog}
              onManageLocations={isAdmin ? () => setShowSettingsModal(true) : undefined}
            />
          )}

          {/* CHECK VIEW */}
          {view === 'check' && selectedItem && (
            <CheckForm
              equipment={selectedItem}
              category={categoryMap[selectedItem.categoryId]}
              model={modelMap[selectedItem.modelId]}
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
              categoryMap={categoryMap}
              modelMap={modelMap}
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
            <MaintenanceHistory
              logs={logs}
              equipmentMap={equipmentMap}
              categoryMap={categoryMap}
              modelMap={modelMap}
            />
          )}

          {/* QR LABELS PRINT SHEET VIEW */}
          {view === 'qr-labels' && (
            <QRLabelsSheet
              items={inventory}
              categoryMap={categoryMap}
              modelMap={modelMap}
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
        <div className="grid h-16 grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              view === 'dashboard' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span className="text-[10px] font-medium">Přehled</span>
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
            <span className="text-[10px] font-medium">Inventář</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="flex h-full flex-col items-center justify-center gap-1 text-slate-500 transition-colors hover:text-red-600"
          >
            <ScanLine className="h-5 w-5" />
            <span className="text-[10px] font-medium">Skenovat</span>
          </button>

          <button
            type="button"
            onClick={() => setView('catalog')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              view === 'catalog' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <Layers className="h-5 w-5" />
            <span className="text-[10px] font-medium">Katalog</span>
          </button>

          <button
            type="button"
            onClick={() => setView('all-history')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              view === 'all-history' || view === 'qr-labels' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <History className="h-5 w-5" />
            <span className="text-[10px] font-medium">Protokol</span>
          </button>
        </div>
      </nav>

      {/* Modals & Overlays */}
      {showScanner && (
        <Scanner onScan={handleScan} onClose={() => setShowScanner(false)} />
      )}

      <QuickCheckModal
        open={showQuickCheckPicker}
        inventory={inventory}
        categoryMap={categoryMap}
        modelMap={modelMap}
        onSelectEquipment={(item) => {
          setShowQuickCheckPicker(false);
          openCheckView(item, 'dashboard');
        }}
        onOpenScanner={() => {
          setShowQuickCheckPicker(false);
          setShowScanner(true);
        }}
        onAddEquipment={() => {
          setShowQuickCheckPicker(false);
          openAddView();
        }}
        onClose={() => setShowQuickCheckPicker(false)}
      />

      <QRCodeModal
        equipment={qrModalItem}
        categoryName={qrModalItem ? categoryMap[qrModalItem.categoryId]?.name : undefined}
        modelName={qrModalItem ? modelMap[qrModalItem.modelId]?.name : undefined}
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

      <ConfirmDialog
        open={Boolean(newlyCreatedModelPrompt)}
        title="Nastavit přesné kontroly nového modelu?"
        description={
          newlyCreatedModelPrompt
            ? `V globálním katalogu vznikl nový model „${newlyCreatedModelPrompt.name}“ s výchozími kontrolami kategorie. Chcete nyní jako správce zadat přesné periodické kontroly a údržbu pro tento model?`
            : ''
        }
        confirmLabel="Nastavit model"
        cancelLabel="Později"
        onConfirm={() => {
          const modelId = newlyCreatedModelPrompt?.id;
          setNewlyCreatedModelPrompt(null);
          if (modelId) openModelInCatalog(modelId);
        }}
        onCancel={() => setNewlyCreatedModelPrompt(null)}
      />

      {isAdmin && (
        <SettingsModal
          open={showSettingsModal}
          user={user}
          stationSettings={stationSettings}
          locationUsageCounts={inventory.reduce<Record<string, number>>((acc, item) => {
            if (item.locationId) {
              acc[item.locationId] = (acc[item.locationId] ?? 0) + 1;
            }
            return acc;
          }, {})}
          onSave={handleSaveSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      <BulkCheckModal
        open={showBulkCheckModal && canBulkCheck}
        items={selectedInventoryItems}
        categoryMap={categoryMap}
        modelMap={modelMap}
        defaultPerformer={user.name}
        onSubmit={handleBulkCheckSubmit}
        onClose={() => setShowBulkCheckModal(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
