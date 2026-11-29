import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, parseISO } from 'date-fns';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  ClipboardCheck,
  Download,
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
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  CategoryFilter,
  CheckFormData,
  Equipment,
  EquipmentCategory,
  EquipmentFormData,
  GlobalEquipmentModel,
  InvitePreview,
  MaintenanceLog,
  SortOption,
  StationInvitation,
  StationSettings,
  StatusFilter,
  ToastMessage,
  User,
} from './types';
import { apiService } from './services/api';
import {
  googleSignIn,
  hasPasswordSession,
  signOutAll,
  subscribeAuthState,
} from './services/googleAuth';
import {
  STATUS_PRIORITY,
  canChangeEquipmentCodeRole,
  canEditEquipmentRole,
  canManageStationRole,
  computeEquipmentStatus,
  diagnoseEquipmentId,
  exportInventoryToCsv,
  extractEquipmentIdFromUrl,
  formatCzechDate,
  formatIntervalDays,
  formatRelativeDue,
  getRoleLabel,
  getStatusLabel,
  getStatusTextClass,
  isValidEquipmentId,
} from './utils';
import EquipmentCard from './components/EquipmentCard';
import EquipmentForm from './components/EquipmentForm';
import CheckForm from './components/CheckForm';
import LoginForm from './components/LoginForm';
import ConfirmDialog from './components/ConfirmDialog';
import ToastContainer from './components/ToastContainer';
import QuickCheckModal from './components/QuickCheckModal';
import SettingsMenu from './components/SettingsMenu';
import StationOnboarding from './components/StationOnboarding';
import UnassignedStationView from './components/UnassignedStationView';

import { lazyWithRetry } from './lib/lazyWithRetry';

const Scanner = lazyWithRetry(() => import('./components/Scanner'));
const MaintenanceHistory = lazyWithRetry(() => import('./components/MaintenanceHistory'));
const GlobalCatalog = lazyWithRetry(() => import('./components/GlobalCatalog'));
const SettingsModal = lazyWithRetry(() => import('./components/SettingsModal'));
const ChangePasswordModal = lazyWithRetry(() => import('./components/ChangePasswordModal'));
const BulkCheckModal = lazyWithRetry(() => import('./components/BulkCheckModal'));
const StationTeamView = lazyWithRetry(() => import('./components/StationTeamView'));
const AdminUsersView = lazyWithRetry(() => import('./components/AdminUsersView'));
const QRCodeModal = lazyWithRetry(() =>
  import('./components/QRCodeModal').then((m) => ({ default: m.QRCodeModal }))
);
const QRLabelsSheet = lazyWithRetry(() =>
  import('./components/QRCodeModal').then((m) => ({ default: m.QRLabelsSheet }))
);

type View =
  | 'dashboard'
  | 'inventory'
  | 'catalog'
  | 'team'
  | 'admin-users'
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
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [selectedInventoryIds, setSelectedInventoryIds] = useState<string[]>([]);
  const [showBulkCheckModal, setShowBulkCheckModal] = useState(false);
  const [stationSettings, setStationSettings] = useState<StationSettings>({
    stationName: '',
    stationCode: '',
    stationAddress: '',
    warningDaysBeforeDue: 3,
    onboardingCompleted: true,
    locations: [],
  });
  const [pendingInvitationsForUser, setPendingInvitationsForUser] = useState<StationInvitation[]>(
    []
  );
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('invite');
    return t && t.trim() ? t.trim() : null;
  });
  const [dataLoaded, setDataLoaded] = useState(false);
  const [pendingDeepLinkId, setPendingDeepLinkId] = useState<string | null>(() => {
    const fromUrl = extractEquipmentIdFromUrl(window.location.pathname, window.location.search);
    if (fromUrl) {
      try {
        window.sessionStorage.setItem('fireguard_pending_item_id', fromUrl);
      } catch {
        // Ignore storage restrictions
      }
      return fromUrl;
    }
    try {
      const fromStorage = window.sessionStorage.getItem('fireguard_pending_item_id')?.trim().toUpperCase();
      return fromStorage && isValidEquipmentId(fromStorage) ? fromStorage : null;
    } catch {
      return null;
    }
  });
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [sortBy, setSortBy] = useState<SortOption>('priority');

  const [pendingDelete, setPendingDelete] = useState<Equipment | null>(null);
  const [unknownScannedId, setUnknownScannedId] = useState<string | null>(null);
  const [newlyCreatedModelPrompt, setNewlyCreatedModelPrompt] =
    useState<GlobalEquipmentModel | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const isAdmin = user?.role === 'admin';
  const canManageStation = canManageStationRole(user?.role);
  const canEditEquipment = canEditEquipmentRole(user?.role);
  const canChangeEquipmentCode = canChangeEquipmentCodeRole(user?.role);

  // Strip sensitive ?invite= token from URL bar immediately on load (preserve /item/:id deep link)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('invite')) {
      params.delete('invite');
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
      );
    }
  }, []);

  const clearInviteFromUrl = useCallback(() => {
    setInviteToken(null);
    setInvitePreview(null);
    if (window.location.search.includes('invite=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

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

  // Load invite preview if URL contains ?invite=<token>
  useEffect(() => {
    if (!inviteToken) {
      setInvitePreview(null);
      return;
    }
    let active = true;
    apiService
      .previewInvitation(inviteToken)
      .then((preview) => {
        if (active) setInvitePreview(preview);
      })
      .catch(() => {
        if (active) setInvitePreview({ valid: false, reason: 'Pozvánku se nepodařilo ověřit.' });
      });
    return () => {
      active = false;
    };
  }, [inviteToken]);

  const applyBootstrapPayload = useCallback(
    (data: Awaited<ReturnType<typeof apiService.bootstrap>>) => {
      setUser(data.user);
      setStationSettings(data.stationSettings);
      setCategories(data.categories);
      setModels(data.models);
      setInventory(data.inventory);
      setLogs(data.logs);
      setPendingInvitationsForUser(data.pendingInvitationsForUser ?? []);
      setDataError(null);
      setDataLoaded(true);
    },
    []
  );

  const loadData = useCallback(
    async (explicitInviteToken?: string) => {
      try {
        const data = await apiService.bootstrap(explicitInviteToken);
        applyBootstrapPayload(data);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Nepodařilo se načíst data inventáře.';
        setDataError(msg);
        pushToast('error', msg);
      }
    },
    [applyBootstrapPayload, pushToast]
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAuthState(async (fbUser) => {
      if (!active) return;

      // Never wipe out an active email+password session when Firebase reports no Google user
      if (!fbUser) {
        if (!hasPasswordSession()) {
          setUser(null);
          setCategories([]);
          setModels([]);
          setInventory([]);
          setLogs([]);
          setPendingInvitationsForUser([]);
          setDataLoaded(false);
        }
        setInitializing(false);
        return;
      }

      try {
        const data = await apiService.bootstrap(inviteToken || undefined);
        if (!active) return;
        applyBootstrapPayload(data);
        setAuthError(null);
        if (inviteToken && data.user.stationId) {
          clearInviteFromUrl();
        }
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
  }, [applyBootstrapPayload, clearInviteFromUrl, inviteToken, pushToast]);

  const handlePasswordLogin = useCallback(
    async (params: { email: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        await apiService.login(params);
        const data = await apiService.bootstrap();
        applyBootstrapPayload(data);
        if (inviteToken && data.user.stationId) {
          clearInviteFromUrl();
        }
        pushToast(
          'success',
          data.user.stationName
            ? `Přihlášeno ke stanici ${data.user.stationName}.`
            : 'Úspěšně přihlášeno.'
        );
      } catch (err) {
        const message =
          err instanceof Error && err.message ? err.message : 'Přihlášení se nezdařilo.';
        setAuthError(message);
        throw new Error(message);
      } finally {
        setAuthLoading(false);
      }
    },
    [applyBootstrapPayload, clearInviteFromUrl, inviteToken, pushToast]
  );

  const handlePasswordRegister = useCallback(
    async (params: { name: string; email: string; password: string; inviteToken?: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        await apiService.register(params);
        const data = await apiService.bootstrap();
        applyBootstrapPayload(data);
        clearInviteFromUrl();
        pushToast(
          'success',
          data.stationSettings.onboardingCompleted
            ? `Účet vytvořen a připojen ke stanici ${data.user.stationName}.`
            : 'Účet vytvořen. Nastavte nyní údaje své nové hasičské stanice.'
        );
      } catch (err) {
        const message =
          err instanceof Error && err.message ? err.message : 'Registrace se nezdařila.';
        setAuthError(message);
        throw new Error(message);
      } finally {
        setAuthLoading(false);
      }
    },
    [applyBootstrapPayload, clearInviteFromUrl, pushToast]
  );

  const handleAppGoogleSignIn = useCallback(
    async (tokenFromForm?: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        await googleSignIn();
        const effectiveInvite = tokenFromForm || inviteToken || undefined;
        const data = await apiService.bootstrap(effectiveInvite);
        applyBootstrapPayload(data);
        if (effectiveInvite && data.user.stationId) {
          clearInviteFromUrl();
        }
        pushToast(
          'success',
          data.user.stationName
            ? `Přihlášeno ke stanici ${data.user.stationName}.`
            : 'Přihlášeno účtem Google.'
        );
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
    },
    [applyBootstrapPayload, clearInviteFromUrl, inviteToken, pushToast]
  );

  const handleLogout = async () => {
    await signOutAll();
    setUser(null);
    setCategories([]);
    setModels([]);
    setInventory([]);
    setLogs([]);
    setPendingInvitationsForUser([]);
    setDataLoaded(false);
    setSelectedItem(null);
    setQrModalItem(null);
    setShowSettingsModal(false);
    setShowChangePasswordModal(false);
    setSelectedInventoryIds([]);
    setView('dashboard');
  };

  const handleChangePassword = async (params: {
    currentPassword: string;
    newPassword: string;
  }) => {
    const res = await apiService.changePassword(params);
    setUser(res.user);
    setStationSettings(res.stationSettings);
    pushToast('success', 'Heslo bylo úspěšně změněno. Ostatní aktivní relace byly odhlášeny.');
  };

  const handleAcceptPendingInvitation = async (token: string) => {
    try {
      const res = await apiService.acceptInvitation(token);
      clearInviteFromUrl();
      await loadData();
      pushToast(
        'success',
        `Byli jste připojeni ke stanici ${res.user.stationName ?? ''}.`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se přijmout pozvánku.'
      );
    }
  };

  const handleCreateOwnStation = async () => {
    try {
      await apiService.createStationForSelf();
      await loadData();
      pushToast('success', 'Nová stanice byla založena. Dokončete prosím její nastavení.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se založit novou stanici.'
      );
    }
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
    if (!canEditEquipment) return;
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
    if (!canEditEquipment) return;
    setPrefillAddId(initialId);
    setSelectedItem(null);
    setDuplicateSource(null);
    setView('add');
  };

  const openDuplicateView = (item: Equipment) => {
    if (!canEditEquipment) return;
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
    if (data.newModelName && isAdmin) {
      const created = await apiService.createModelFromCategoryDefaults({
        categoryId: data.categoryId,
        name: data.newModelName,
        manufacturer: data.newModelManufacturer,
        checkIntervalDays: data.maintenanceFrequency,
        createdByAdmin: true,
      });
      return { modelId: created.id, createdModel: created };
    }
    return { modelId: data.modelId, createdModel: null };
  };

  const handleAddEquipment = async (data: EquipmentFormData) => {
    if (!canEditEquipment) return;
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
        customChecks: data.customChecks ?? null,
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
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se uložit nové vybavení.'
      );
    }
  };

  const handleUpdateEquipment = async (data: EquipmentFormData) => {
    if (!selectedItem || !canEditEquipment) return;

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
        customChecks: data.customChecks ?? null,
        nextCheckDate,
      };
      const updatedItem: Equipment = {
        ...draftItem,
        status: computeEquipmentStatus(draftItem),
      };

      const idWasRenamed = selectedItem.id !== updatedItem.id;
      if (idWasRenamed) {
        if (!canChangeEquipmentCode) {
          pushToast(
            'error',
            'Změnu kódu (QR štítku) existujícího vybavení může provést pouze Technik nebo Admin.'
          );
          return;
        }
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
      if (idWasRenamed) {
        pushToast(
          'success',
          `Položka „${updatedItem.name}“ byla aktualizována s novým kódem ${updatedItem.id} — nezapomeňte vytisknout nový QR štítek.`
        );
      } else {
        pushToast('success', `Položka „${updatedItem.name}“ byla aktualizována.`);
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se aktualizovat vybavení.'
      );
    }
  };

  const handlePerformCheck = async (logData: CheckFormData) => {
    if (!selectedItem) return;

    try {
      const { equipment: updatedItem } = await apiService.recordEquipmentCheck(
        selectedItem.id,
        logData
      );
      await loadData();
      setSelectedItem(null);
      setView(returnView);
      pushToast(
        'success',
        `Kontrola pro „${updatedItem.name}“ uložena (${getStatusLabel(logData.statusAfter)}).`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Nepodařilo se uložit záznam kontroly.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !canEditEquipment) return;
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

  const handleImportCatalogCsv = async (
    incomingCategories: EquipmentCategory[],
    fileName: string
  ) => {
    try {
      const summary = await apiService.importGlobalCatalogCsv(incomingCategories);
      await loadData();
      pushToast(
        'success',
        `Katalog aktualizován z „${fileName}“ (${summary.categoryCount} kategorií, ${summary.ruleCount} pravidel).`
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Nepodařilo se importovat globální katalog z CSV.';
      pushToast('error', msg);
      throw new Error(msg);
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
        return;
      }

      const diag = diagnoseEquipmentId(normalized);
      if (diag.validStructured && canEditEquipment) {
        setUnknownScannedId(normalized);
      } else if (isValidEquipmentId(normalized) && !diag.validStructured) {
        pushToast(
          'error',
          `Kód „${normalized}“ nebyl v inventáři nalezen a neprošel kontrolou formátu (možný překlep).`
        );
      } else {
        pushToast('error', `Kód „${scannedId}“ neodpovídá žádné položce v inventáři.`);
      }
    },
    [inventory, canEditEquipment, pushToast]
  );

  // Resolve QR deep-link (/item/XXXXXX or /?id=XXXXXX) once authenticated, onboarded, and data is loaded
  useEffect(() => {
    if (!pendingDeepLinkId || !user?.stationId || !dataLoaded) return;
    if (!stationSettings.onboardingCompleted && canManageStation) return;

    const targetId = pendingDeepLinkId;
    setPendingDeepLinkId(null);
    try {
      window.sessionStorage.removeItem('fireguard_pending_item_id');
    } catch {
      // Ignore storage restrictions
    }
    handleScan(targetId);
  }, [
    pendingDeepLinkId,
    user?.stationId,
    dataLoaded,
    stationSettings.onboardingCompleted,
    canManageStation,
    handleScan,
  ]);

  // Keep browser URL synchronized with /item/<ID> while viewing an item's detail & Kontrola screen
  useEffect(() => {
    if (!user?.stationId) return;
    if (view === 'check' && selectedItem) {
      const targetPath = `/item/${encodeURIComponent(selectedItem.id)}`;
      if (window.location.pathname !== targetPath || window.location.search) {
        window.history.replaceState({}, '', targetPath);
      }
    } else if (
      !pendingDeepLinkId &&
      (window.location.pathname.startsWith('/item/') || window.location.search.includes('id='))
    ) {
      window.history.replaceState({}, '', '/');
    }
  }, [user?.stationId, view, selectedItem, pendingDeepLinkId]);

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
        onPasswordLogin={handlePasswordLogin}
        onPasswordRegister={handlePasswordRegister}
        onGoogleSignIn={handleAppGoogleSignIn}
        loading={authLoading}
        externalError={authError}
        inviteToken={inviteToken}
        invitePreview={invitePreview}
        pendingItemId={pendingDeepLinkId}
      />
    );
  }

  if (!user.stationId) {
    return (
      <>
        <UnassignedStationView
          user={user}
          pendingInvitations={pendingInvitationsForUser}
          onAcceptInvitation={handleAcceptPendingInvitation}
          onCreateOwnStation={handleCreateOwnStation}
          onLogout={handleLogout}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!stationSettings.onboardingCompleted && canManageStation) {
    return (
      <>
        <StationOnboarding
          user={user}
          initialSettings={stationSettings}
          onComplete={handleSaveSettings}
          onLogout={handleLogout}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const pageMeta: Record<View, { title: string; breadcrumb: string }> = {
    dashboard: { title: 'Přehled stanice', breadcrumb: 'Přehled' },
    inventory: { title: 'Inventář vybavení', breadcrumb: 'Inventář' },
    catalog: { title: 'Globální katalog', breadcrumb: 'Globální katalog' },
    team: { title: 'Tým stanice', breadcrumb: 'Tým stanice' },
    'admin-users': { title: 'Správa uživatelů', breadcrumb: 'Správa uživatelů' },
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
    ...(canManageStation
      ? [
          {
            id: 'team' as View,
            label: 'Tým stanice',
            icon: Users,
            isActive: view === 'team',
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'admin-users' as View,
            label: 'Správa uživatelů',
            icon: Shield,
            isActive: view === 'admin-users',
          },
        ]
      : []),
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
              {user.stationName} · {getRoleLabel(user.role)}
            </div>
            {stationSettings.stationCode && (
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {stationSettings.stationCode}
              </div>
            )}
          </div>
          {canManageStation && (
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

            {canEditEquipment && (
              <button
                type="button"
                onClick={() => openAddView()}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:inline-flex"
              >
                <Plus className="h-4 w-4" />
                <span>Přidat vybavení</span>
              </button>
            )}

            <SettingsMenu
              user={user}
              isAdmin={isAdmin}
              canManageStation={canManageStation}
              onOpenSettings={() => setShowSettingsModal(true)}
              onOpenChangePassword={() => setShowChangePasswordModal(true)}
              onOpenTeam={() => {
                setSelectedItem(null);
                setView('team');
              }}
              onOpenAdminUsers={() => {
                setSelectedItem(null);
                setView('admin-users');
              }}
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
              <section
                aria-label="Rychlé akce"
                className={`grid grid-cols-2 gap-3 ${canEditEquipment ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}
              >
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

                {canEditEquipment && (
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
                )}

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
                  {canEditEquipment && (
                    <button
                      type="button"
                      onClick={() => openAddView()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 sm:hidden"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Přidat</span>
                    </button>
                  )}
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

              {/* Contextual Bulk Action Bar (Specialist / Manager / Admin only) */}
              {canEditEquipment && selectedInventoryItems.length > 0 && (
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
                      ? canEditEquipment
                        ? 'Začněte přidáním první položky do evidence stanice.'
                        : 'Stanice zatím nemá evidované žádné vybavení. Přidat jej může Správce, Technik nebo Admin.'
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
                    {canEditEquipment && (
                      <button
                        type="button"
                        onClick={() => openAddView()}
                        className="min-h-[40px] whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        Přidat vybavení
                      </button>
                    )}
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
                            {canEditEquipment && (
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
                            )}
                            <th className={`px-3 py-3 ${!canEditEquipment ? 'pl-5' : ''}`}>ID / ev.č.</th>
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
                            const isSelected = canEditEquipment && selectedInventoryIds.includes(item.id);
                            return (
                              <tr
                                key={item.id}
                                className={`transition-colors ${
                                  isSelected ? 'bg-red-50/40' : 'hover:bg-slate-50/75'
                                }`}
                              >
                                {canEditEquipment && (
                                  <td className="w-11 py-3.5 pr-2 pl-5 align-middle">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleSelectItem(item.id)}
                                      aria-label={`Vybrat ${item.name}`}
                                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-red-600"
                                    />
                                  </td>
                                )}
                                <td className={`px-3 py-3.5 align-middle ${!canEditEquipment ? 'pl-5' : ''}`}>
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
                                    {canEditEquipment && (
                                      <button
                                        type="button"
                                        onClick={() => openEditView(item)}
                                        title="Upravit vybavení"
                                        aria-label={`Upravit ${item.name}`}
                                        className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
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
                    {canEditEquipment && (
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
                    )}
                    {filteredInventory.map((item) => (
                      <EquipmentCard
                        key={item.id}
                        item={item}
                        categoryName={categoryMap[item.categoryId]?.name ?? 'Ostatní'}
                        modelName={modelMap[item.modelId]?.name}
                        selected={canEditEquipment && selectedInventoryIds.includes(item.id)}
                        onToggleSelect={canEditEquipment ? toggleSelectItem : undefined}
                        onEdit={canEditEquipment ? openEditView : undefined}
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
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání globálního katalogu...
                </div>
              }
            >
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
                onImportCatalogCsv={handleImportCatalogCsv}
              />
            </Suspense>
          )}

          {/* STATION TEAM VIEW (Manager / Admin) */}
          {view === 'team' && canManageStation && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání týmu stanice...
                </div>
              }
            >
              <StationTeamView
                currentUser={user}
                stationName={stationSettings.stationName || user.stationName || ''}
                onNotify={pushToast}
              />
            </Suspense>
          )}

          {/* ADMIN USERS VIEW (Admin only) */}
          {view === 'admin-users' && isAdmin && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání správy uživatelů...
                </div>
              }
            >
              <AdminUsersView
                currentUser={user}
                onNotify={pushToast}
                onSelfUpdated={async () => {
                  await loadData();
                }}
              />
            </Suspense>
          )}

          {/* ADD VIEW */}
          {view === 'add' && canEditEquipment && (
            <EquipmentForm
              key={duplicateSource ? `dup-${duplicateSource.id}` : `add-${prefillAddId ?? 'new'}`}
              duplicateFrom={duplicateSource ?? undefined}
              initialId={prefillAddId}
              existingIds={inventory.map((i) => i.id)}
              categories={categories}
              models={models}
              stationLocations={stationSettings.locations}
              isAdmin={isAdmin}
              canManageLocations={canManageStation}
              canChangeCode={canChangeEquipmentCode}
              onSubmit={handleAddEquipment}
              onCancel={() => {
                setPrefillAddId(undefined);
                setDuplicateSource(null);
                setView('inventory');
              }}
              onEditModelInCatalog={openModelInCatalog}
              onManageLocations={canManageStation ? () => setShowSettingsModal(true) : undefined}
            />
          )}

          {/* EDIT VIEW */}
          {view === 'edit' && canEditEquipment && selectedItem && (
            <EquipmentForm
              key={`edit-${selectedItem.id}`}
              initialData={selectedItem}
              existingIds={inventory.map((i) => i.id)}
              categories={categories}
              models={models}
              stationLocations={stationSettings.locations}
              isAdmin={isAdmin}
              canManageLocations={canManageStation}
              canChangeCode={canChangeEquipmentCode}
              onSubmit={handleUpdateEquipment}
              onCancel={() => {
                setSelectedItem(null);
                setView('inventory');
              }}
              onDelete={(item) => setPendingDelete(item)}
              onDuplicate={openDuplicateView}
              onEditModelInCatalog={openModelInCatalog}
              onManageLocations={canManageStation ? () => setShowSettingsModal(true) : undefined}
            />
          )}

          {/* CHECK VIEW (Detail položky a záznam kontroly — direct QR link landing view) */}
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
              onOpenHistory={() => openHistoryView(selectedItem)}
              onEdit={canEditEquipment ? () => openEditView(selectedItem) : undefined}
            />
          )}

          {/* SINGLE ITEM HISTORY VIEW */}
          {view === 'history' && selectedItem && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání historie kontrol...
                </div>
              }
            >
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
            </Suspense>
          )}

          {/* GLOBAL HISTORY VIEW */}
          {view === 'all-history' && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání protokolu kontrol...
                </div>
              }
            >
              <MaintenanceHistory
                logs={logs}
                equipmentMap={equipmentMap}
                categoryMap={categoryMap}
                modelMap={modelMap}
              />
            </Suspense>
          )}

          {/* QR LABELS PRINT SHEET VIEW */}
          {view === 'qr-labels' && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-500">
                  Načítání archu QR štítků...
                </div>
              }
            >
              <QRLabelsSheet
                items={inventory}
                categoryMap={categoryMap}
                modelMap={modelMap}
                stationName={user.stationName || ''}
                onSelectEquipment={(item) => setQrModalItem(item)}
              />
            </Suspense>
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
        <Suspense fallback={null}>
          <Scanner
            existingIds={inventory.map((i) => i.id)}
            onScan={handleScan}
            onClose={() => setShowScanner(false)}
          />
        </Suspense>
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
        onAddEquipment={
          canEditEquipment
            ? () => {
                setShowQuickCheckPicker(false);
                openAddView();
              }
            : undefined
        }
        onClose={() => setShowQuickCheckPicker(false)}
      />

      {qrModalItem && (
        <Suspense fallback={null}>
          <QRCodeModal
            equipment={qrModalItem}
            categoryName={categoryMap[qrModalItem.categoryId]?.name}
            modelName={modelMap[qrModalItem.modelId]?.name}
            stationName={user.stationName || ''}
            onClose={() => setQrModalItem(null)}
          />
        </Suspense>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete) && canEditEquipment}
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
        open={Boolean(unknownScannedId) && canEditEquipment}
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

      {canManageStation && showSettingsModal && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {showChangePasswordModal && (
        <Suspense fallback={null}>
          <ChangePasswordModal
            open={showChangePasswordModal}
            onSubmit={handleChangePassword}
            onClose={() => setShowChangePasswordModal(false)}
          />
        </Suspense>
      )}

      {canEditEquipment && showBulkCheckModal && canBulkCheck && (
        <Suspense fallback={null}>
          <BulkCheckModal
            open={showBulkCheckModal && canBulkCheck}
            items={selectedInventoryItems}
            categoryMap={categoryMap}
            modelMap={modelMap}
            defaultPerformer={user.name}
            onSubmit={handleBulkCheckSubmit}
            onClose={() => setShowBulkCheckModal(false)}
          />
        </Suspense>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
