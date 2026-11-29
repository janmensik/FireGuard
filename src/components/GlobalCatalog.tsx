import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FolderCog,
  Layers,
  Lock,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { COMMON_PERFORMER_ROLES } from '../data/performerRoles';
import { exportCatalogToCsv, parseCatalogCsv } from '../services/catalogCsv';
import {
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  PeriodicalCheckTask,
} from '../types';
import { formatIntervalDays, formatTaskPrimaryInterval } from '../utils';

interface GlobalCatalogProps {
  categories: EquipmentCategory[];
  models: GlobalEquipmentModel[];
  inventory: Equipment[];
  isAdmin: boolean;
  initialEditModelId?: string | null;
  onClearInitialEdit?: () => void;
  onSaveModel: (model: GlobalEquipmentModel, syncToUnits: boolean) => Promise<void>;
  onDeleteModel: (model: GlobalEquipmentModel) => Promise<void>;
  onSaveCategory: (category: EquipmentCategory) => Promise<void>;
  onImportCatalogCsv: (categories: EquipmentCategory[], fileName: string) => Promise<void>;
}

const createEmptyTask = (defaultInterval = 30): PeriodicalCheckTask => ({
  id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  title: '',
  intervalDays: defaultInterval,
  kind: 'check',
  afterEachUsage: false,
  performedByRole: '',
  instructions: '',
});

const GlobalCatalog: React.FC<GlobalCatalogProps> = ({
  categories,
  models,
  inventory,
  isAdmin,
  initialEditModelId,
  onClearInitialEdit,
  onSaveModel,
  onDeleteModel,
  onSaveCategory,
  onImportCatalogCsv,
}) => {
  const [tab, setTab] = useState<'models' | 'categories'>('models');
  const [searchTerm, setSearchTerm] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [onlyPendingReview, setOnlyPendingReview] = useState(false);

  // Model editor state
  const [editingModel, setEditingModel] = useState<GlobalEquipmentModel | null>(null);
  const [isNewModel, setIsNewModel] = useState(false);
  const [syncToUnits, setSyncToUnits] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);

  // Category editor state
  const [editingCategory, setEditingCategory] = useState<EquipmentCategory | null>(null);
  const [isNewCategory, setIsNewCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const categoryMap = useMemo(() => {
    const map: Record<string, EquipmentCategory> = {};
    for (const c of categories) map[c.id] = c;
    return map;
  }, [categories]);

  const unitCountsByModel = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of inventory) {
      counts[item.modelId] = (counts[item.modelId] || 0) + 1;
    }
    return counts;
  }, [inventory]);

  const modelCountsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of models) {
      counts[m.categoryId] = (counts[m.categoryId] || 0) + 1;
    }
    return counts;
  }, [models]);

  const pendingReviewCount = useMemo(
    () => models.filter((m) => m.needsAdminReview).length,
    [models]
  );

  // Allow deep-linking straight into a specific model editor (e.g. right after creating ECHO CS-281WES)
  useEffect(() => {
    if (!initialEditModelId) return;
    const found = models.find((m) => m.id === initialEditModelId);
    if (found) {
      setTab('models');
      setEditingModel({
        ...found,
        periodicalChecks: found.periodicalChecks.map((t) => ({ ...t })),
      });
      setIsNewModel(false);
      setSyncToUnits(true);
      setModelError(null);
    }
    onClearInitialEdit?.();
  }, [initialEditModelId, models, onClearInitialEdit]);

  const filteredModels = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...models]
      .filter((m) => {
        if (categoryFilter !== 'All' && m.categoryId !== categoryFilter) return false;
        if (onlyPendingReview && !m.needsAdminReview) return false;
        if (!q) return true;
        const catName = categoryMap[m.categoryId]?.name.toLowerCase() ?? '';
        return (
          m.name.toLowerCase().includes(q) ||
          (m.manufacturer?.toLowerCase().includes(q) ?? false) ||
          catName.includes(q)
        );
      })
      .sort((a, b) => {
        if (a.needsAdminReview !== b.needsAdminReview) {
          return a.needsAdminReview ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'cs');
      });
  }, [models, categoryFilter, onlyPendingReview, searchTerm, categoryMap]);

  // --- Model Editor Handlers ---

  const openNewModelEditor = () => {
    const baseCategory =
      (categoryFilter !== 'All' ? categoryMap[categoryFilter] : categories[0]) || categories[0];
    const now = new Date().toISOString();
    setEditingModel({
      id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      categoryId: baseCategory?.id || '',
      name: '',
      manufacturer: '',
      checkIntervalDays: baseCategory?.defaultCheckIntervalDays ?? 30,
      periodicalChecks: (baseCategory?.defaultTasks ?? [createEmptyTask(30)]).map((t, i) => ({
        ...t,
        id: `task-${Date.now()}-${i}`,
      })),
      maintenanceNotes: baseCategory?.defaultMaintenanceNotes ?? '',
      needsAdminReview: false,
      createdAt: now,
      updatedAt: now,
    });
    setIsNewModel(true);
    setSyncToUnits(false);
    setModelError(null);
  };

  const openExistingModelEditor = (model: GlobalEquipmentModel) => {
    setEditingModel({
      ...model,
      periodicalChecks: model.periodicalChecks.map((t) => ({ ...t })),
    });
    setIsNewModel(false);
    setSyncToUnits(true);
    setModelError(null);
  };

  const handleModelCategorySwitch = (nextCategoryId: string) => {
    if (!editingModel) return;
    const nextCat = categoryMap[nextCategoryId];
    setEditingModel({
      ...editingModel,
      categoryId: nextCategoryId,
      ...(isNewModel && nextCat
        ? {
            checkIntervalDays: nextCat.defaultCheckIntervalDays,
            periodicalChecks: nextCat.defaultTasks.map((t, i) => ({
              ...t,
              id: `task-${Date.now()}-${i}`,
            })),
            maintenanceNotes: nextCat.defaultMaintenanceNotes,
          }
        : {}),
    });
  };

  const handleUpdateModelTask = (
    taskId: string,
    patch: Partial<PeriodicalCheckTask>
  ) => {
    if (!editingModel) return;
    setEditingModel({
      ...editingModel,
      periodicalChecks: editingModel.periodicalChecks.map((t) =>
        t.id === taskId ? { ...t, ...patch } : t
      ),
    });
  };

  const handleAddModelTask = () => {
    if (!editingModel) return;
    setEditingModel({
      ...editingModel,
      periodicalChecks: [
        ...editingModel.periodicalChecks,
        createEmptyTask(editingModel.checkIntervalDays || 30),
      ],
    });
  };

  const handleRemoveModelTask = (taskId: string) => {
    if (!editingModel) return;
    setEditingModel({
      ...editingModel,
      periodicalChecks: editingModel.periodicalChecks.filter((t) => t.id !== taskId),
    });
  };

  const handleModelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModel) return;
    setModelError(null);

    const trimmedName = editingModel.name.trim();
    if (!trimmedName) {
      setModelError('Vyplňte přesný název modelu.');
      return;
    }
    if (!editingModel.categoryId) {
      setModelError('Vyberte kategorii modelu.');
      return;
    }
    if (
      !Number.isFinite(editingModel.checkIntervalDays) ||
      editingModel.checkIntervalDays < 1 ||
      editingModel.checkIntervalDays > 3650
    ) {
      setModelError('Základní interval kontroly musí být 1 až 3650 dní.');
      return;
    }

    const cleanedTasks = editingModel.periodicalChecks
      .map((t) => {
        const parsedDays = Number(t.intervalDays);
        const safeDays = Number.isFinite(parsedDays)
          ? Math.max(0, Math.min(3650, Math.round(parsedDays)))
          : 0;
        return {
          ...t,
          title: t.title.trim(),
          afterEachUsage: Boolean(t.afterEachUsage),
          performedByRole: t.performedByRole?.trim() || undefined,
          instructions: t.instructions?.trim() || undefined,
          intervalDays: safeDays,
        };
      })
      .filter((t) => t.title.length > 0);

    const duplicate = models.some(
      (m) =>
        m.id !== editingModel.id &&
        m.categoryId === editingModel.categoryId &&
        m.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setModelError('Model se stejným názvem již v této kategorii existuje.');
      return;
    }

    await onSaveModel(
      {
        ...editingModel,
        name: trimmedName,
        manufacturer: editingModel.manufacturer?.trim() || undefined,
        maintenanceNotes: editingModel.maintenanceNotes.trim(),
        periodicalChecks: cleanedTasks,
        needsAdminReview: false,
      },
      syncToUnits
    );
    setEditingModel(null);
  };

  // --- Category Editor Handlers ---

  const openNewCategoryEditor = () => {
    setEditingCategory({
      id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      defaultCheckIntervalDays: 30,
      defaultTasks: [createEmptyTask(30)],
      defaultMaintenanceNotes: '',
    });
    setIsNewCategory(true);
    setCategoryError(null);
  };

  const openExistingCategoryEditor = (cat: EquipmentCategory) => {
    setEditingCategory({
      ...cat,
      defaultTasks: cat.defaultTasks.map((t) => ({ ...t })),
    });
    setIsNewCategory(false);
    setCategoryError(null);
  };

  const handleCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setCategoryError(null);

    const trimmedName = editingCategory.name.trim();
    if (!trimmedName) {
      setCategoryError('Vyplňte název kategorie (např. Motorová pila).');
      return;
    }

    if (
      !Number.isFinite(editingCategory.defaultCheckIntervalDays) ||
      editingCategory.defaultCheckIntervalDays < 1 ||
      editingCategory.defaultCheckIntervalDays > 3650
    ) {
      setCategoryError('Výchozí interval musí být 1 až 3650 dní.');
      return;
    }

    const cleanedTasks = editingCategory.defaultTasks
      .map((t) => {
        const parsedDays = Number(t.intervalDays);
        const safeDays = Number.isFinite(parsedDays)
          ? Math.max(0, Math.min(3650, Math.round(parsedDays)))
          : 0;
        return {
          ...t,
          title: t.title.trim(),
          afterEachUsage: Boolean(t.afterEachUsage),
          performedByRole: t.performedByRole?.trim() || undefined,
          instructions: t.instructions?.trim() || undefined,
          intervalDays: safeDays,
        };
      })
      .filter((t) => t.title.length > 0);

    await onSaveCategory({
      ...editingCategory,
      name: trimmedName,
      defaultMaintenanceNotes: editingCategory.defaultMaintenanceNotes.trim(),
      defaultTasks: cleanedTasks,
    });
    setEditingCategory(null);
  };

  // --- RENDER: MODEL EDITOR VIEW ---
  if (editingModel) {
    const linkedUnits = unitCountsByModel[editingModel.id] || 0;
    return (
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={() => setEditingModel(null)}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Zpět do globálního katalogu</span>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                {isNewModel
                  ? 'Nový globální model'
                  : isAdmin
                    ? `Nastavení modelu — ${editingModel.name}`
                    : `Specifikace modelu — ${editingModel.name}`}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {isAdmin
                  ? 'Definujte přesné periodické kontroly a údržbu vyžadovanou pro tento konkrétní model.'
                  : 'Přehled předepsaných periodických kontrol a údržby stanovených správcem.'}
              </p>
            </div>
            {editingModel.needsAdminReview && isAdmin && (
              <span className="text-xs font-semibold text-amber-700">
                Nově vytvořený model — čeká na potvrzení správce
              </span>
            )}
          </div>

          {!isAdmin && (
            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <Lock className="h-4 w-4 shrink-0 text-slate-400" />
              <span>
                Úpravy přesných periodických kontrol a údržby globálních modelů může provádět pouze správce (Admin).
              </span>
            </div>
          )}

          {modelError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{modelError}</span>
            </div>
          )}

          <form onSubmit={handleModelSubmit} className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="mod-name" className="block text-sm font-medium text-slate-700">
                  Přesný název modelu
                </label>
                <input
                  id="mod-name"
                  type="text"
                  disabled={!isAdmin}
                  value={editingModel.name}
                  onChange={(e) => setEditingModel({ ...editingModel, name: e.target.value })}
                  placeholder="např. ECHO CS-281WES"
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="mod-mfr" className="block text-sm font-medium text-slate-700">
                  Výrobce
                </label>
                <input
                  id="mod-mfr"
                  type="text"
                  disabled={!isAdmin}
                  value={editingModel.manufacturer || ''}
                  onChange={(e) =>
                    setEditingModel({ ...editingModel, manufacturer: e.target.value })
                  }
                  placeholder="např. ECHO, Stihl, Dräger"
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="mod-cat" className="block text-sm font-medium text-slate-700">
                  Kategorie / typ
                </label>
                <select
                  id="mod-cat"
                  disabled={!isAdmin}
                  value={editingModel.categoryId}
                  onChange={(e) => handleModelCategorySwitch(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="mod-interval" className="block text-sm font-medium text-slate-700">
                  Hlavní perioda kontroly (dny)
                </label>
                <input
                  id="mod-interval"
                  type="number"
                  min={1}
                  max={3650}
                  disabled={!isAdmin}
                  value={editingModel.checkIntervalDays}
                  onChange={(e) =>
                    setEditingModel({
                      ...editingModel,
                      checkIntervalDays: Number.parseInt(e.target.value, 10) || 1,
                    })
                  }
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-50 disabled:text-slate-600 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>
            </div>

            {/* Exact Periodical Checks & Maintenance Task Builder */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Přesné periodické kontroly a údržba modelu
                  </h2>
                  <p className="text-xs text-slate-500">
                    Zobrazí se jako kontrolní seznam při každé kontrole tohoto modelu.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleAddModelTask}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Přidat úkon</span>
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-3">
                {editingModel.periodicalChecks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                    Zatím nejsou zadány žádné periodické úkony.
                  </div>
                ) : (
                  editingModel.periodicalChecks.map((task, index) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                        <div className="sm:col-span-6">
                          <label className="block text-xs font-medium text-slate-600">
                            Úkon #{index + 1}
                          </label>
                          <input
                            type="text"
                            disabled={!isAdmin}
                            value={task.title}
                            onChange={(e) =>
                              handleUpdateModelTask(task.id, { title: e.target.value })
                            }
                            placeholder="např. Kontrola napnutí řetězu a brzdy"
                            required
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-xs font-medium text-slate-600">Typ</label>
                          <select
                            disabled={!isAdmin}
                            value={task.kind}
                            onChange={(e) =>
                              handleUpdateModelTask(task.id, {
                                kind: e.target.value as 'check' | 'maintenance',
                              })
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                          >
                            <option value="check">Pravidelná kontrola</option>
                            <option value="maintenance">Údržba / servis</option>
                          </select>
                        </div>

                        <div className="flex items-end gap-2 sm:col-span-3">
                          <div className="flex-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Perioda (dny)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={3650}
                              title="0 = bez pevné časové periody (např. před/po použití)"
                              disabled={!isAdmin}
                              value={task.intervalDays}
                              onChange={(e) => {
                                const parsed =
                                  e.target.value === '' ? 0 : Number.parseInt(e.target.value, 10);
                                handleUpdateModelTask(task.id, {
                                  intervalDays: Number.isFinite(parsed) ? Math.max(0, parsed) : 0,
                                });
                              }}
                              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                            />
                          </div>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleRemoveModelTask(task.id)}
                              title="Odebrat úkon"
                              aria-label="Odebrat úkon"
                              className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
                        <div className="sm:col-span-5">
                          <label className="block text-xs font-medium text-slate-600">
                            Kdo provádí
                          </label>
                          <input
                            type="text"
                            list="performer-roles-list"
                            disabled={!isAdmin}
                            value={task.performedByRole || ''}
                            onChange={(e) =>
                              handleUpdateModelTask(task.id, { performedByRole: e.target.value })
                            }
                            placeholder="např. Uživatel (hasič), Strojník, Revizní technik..."
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-xs font-medium text-slate-600">
                            Poznámka / předpis
                          </label>
                          <input
                            type="text"
                            disabled={!isAdmin}
                            value={task.instructions || ''}
                            onChange={(e) =>
                              handleUpdateModelTask(task.id, { instructions: e.target.value })
                            }
                            placeholder="Přesný postup, norma nebo limitní hodnota..."
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            title="Vyžadováno po každém použití vybavení"
                            className={`inline-flex h-[32px] w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                              task.afterEachUsage
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                                : 'border-slate-200 bg-white text-slate-700'
                            } ${isAdmin ? 'cursor-pointer hover:bg-slate-50' : 'cursor-default opacity-80'}`}
                          >
                            <input
                              type="checkbox"
                              disabled={!isAdmin}
                              checked={Boolean(task.afterEachUsage)}
                              onChange={(e) =>
                                handleUpdateModelTask(task.id, { afterEachUsage: e.target.checked })
                              }
                              className="h-4 w-4 rounded border-slate-300 accent-red-600"
                            />
                            <span className="whitespace-nowrap">Po použití</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <datalist id="performer-roles-list">
                  {COMMON_PERFORMER_ROLES.map((role) => (
                    <option key={role} value={role} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label htmlFor="mod-notes" className="block text-sm font-medium text-slate-700">
                Obecné pokyny k údržbě modelu
              </label>
              <textarea
                id="mod-notes"
                rows={3}
                disabled={!isAdmin}
                value={editingModel.maintenanceNotes}
                onChange={(e) =>
                  setEditingModel({ ...editingModel, maintenanceNotes: e.target.value })
                }
                placeholder="Doporučené palivo, typ řetězu, náhradní díly, kontakt na autorizovaný servis..."
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>

            {isAdmin && !isNewModel && linkedUnits > 0 && (
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={syncToUnits}
                  onChange={(e) => setSyncToUnits(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-red-600"
                />
                <span>
                  Aktualizovat interval kontroly u stávajících kusů v inventáři ({linkedUnits}{' '}
                  {linkedUnits === 1 ? 'kus' : linkedUnits <= 4 ? 'kusy' : 'kusů'})
                </span>
              </label>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              {isAdmin && !isNewModel && linkedUnits === 0 ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteModel(editingModel);
                    setEditingModel(null);
                  }}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Odstranit model</span>
                </button>
              ) : (
                <div className="text-xs text-slate-500">
                  {linkedUnits > 0 && `Přiřazeno k ${linkedUnits} ks v inventáři`}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingModel(null)}
                  className="min-h-[42px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {isAdmin ? 'Zrušit' : 'Zavřít'}
                </button>
                {isAdmin && (
                  <button
                    type="submit"
                    className="min-h-[42px] whitespace-nowrap rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700"
                  >
                    Uložit a schválit model
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // --- RENDER: CATEGORY EDITOR VIEW ---
  if (editingCategory) {
    return (
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={() => setEditingCategory(null)}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Zpět na kategorie</span>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="border-b border-slate-100 pb-5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {isNewCategory
                ? 'Nová globální kategorie'
                : `Výchozí nastavení kategorie — ${editingCategory.name}`}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Každý nový model založený v této kategorii automaticky nabídne níže nastavený interval a výchozí kontroly.
            </p>
          </div>

          {categoryError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{categoryError}</span>
            </div>
          )}

          <form onSubmit={handleCategorySubmit} className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cat-name" className="block text-sm font-medium text-slate-700">
                  Název kategorie / typu
                </label>
                <input
                  id="cat-name"
                  type="text"
                  disabled={!isAdmin}
                  value={editingCategory.name}
                  onChange={(e) =>
                    setEditingCategory({ ...editingCategory, name: e.target.value })
                  }
                  placeholder="např. Motorová pila, Plovoucí čerpadlo"
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cat-interval" className="block text-sm font-medium text-slate-700">
                  Výchozí interval kontroly (dny)
                </label>
                <input
                  id="cat-interval"
                  type="number"
                  min={1}
                  max={3650}
                  disabled={!isAdmin}
                  value={editingCategory.defaultCheckIntervalDays}
                  onChange={(e) =>
                    setEditingCategory({
                      ...editingCategory,
                      defaultCheckIntervalDays: Number.parseInt(e.target.value, 10) || 1,
                    })
                  }
                  required
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums disabled:bg-slate-50 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Výchozí periodické kontroly pro kategorii
                  </h2>
                  <p className="text-xs text-slate-500">
                    Automaticky se zkopírují jako šablona při založení nového modelu.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingCategory({
                        ...editingCategory,
                        defaultTasks: [
                          ...editingCategory.defaultTasks,
                          createEmptyTask(editingCategory.defaultCheckIntervalDays),
                        ],
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Přidat bod</span>
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-2.5">
                {editingCategory.defaultTasks.map((task) => (
                  <div
                    key={task.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={task.title}
                        onChange={(e) =>
                          setEditingCategory({
                            ...editingCategory,
                            defaultTasks: editingCategory.defaultTasks.map((t) =>
                              t.id === task.id ? { ...t, title: e.target.value } : t
                            ),
                          })
                        }
                        placeholder="Popis výchozí kontroly..."
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:col-span-6 focus:border-red-600 focus:outline-none"
                      />
                      <select
                        disabled={!isAdmin}
                        value={task.kind}
                        onChange={(e) =>
                          setEditingCategory({
                            ...editingCategory,
                            defaultTasks: editingCategory.defaultTasks.map((t) =>
                              t.id === task.id
                                ? { ...t, kind: e.target.value as 'check' | 'maintenance' }
                                : t
                            ),
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 sm:col-span-3 focus:border-red-600 focus:outline-none"
                      >
                        <option value="check">Kontrola</option>
                        <option value="maintenance">Údržba</option>
                      </select>
                      <div className="flex gap-2 sm:col-span-3">
                        <input
                          type="number"
                          min={0}
                          max={3650}
                          title="0 = bez pevné časové periody (např. před/po použití)"
                          disabled={!isAdmin}
                          value={task.intervalDays}
                          onChange={(e) => {
                            const parsed =
                              e.target.value === '' ? 0 : Number.parseInt(e.target.value, 10);
                            setEditingCategory({
                              ...editingCategory,
                              defaultTasks: editingCategory.defaultTasks.map((t) =>
                                t.id === task.id
                                  ? {
                                      ...t,
                                      intervalDays: Number.isFinite(parsed)
                                        ? Math.max(0, parsed)
                                        : 0,
                                    }
                                  : t
                              ),
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-red-600 focus:outline-none"
                        />
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingCategory({
                                ...editingCategory,
                                defaultTasks: editingCategory.defaultTasks.filter(
                                  (t) => t.id !== task.id
                                ),
                              })
                            }
                            aria-label="Odebrat výchozí bod"
                            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-1 items-center gap-2">
                        <UserCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <input
                          type="text"
                          list="performer-roles-list-cat"
                          disabled={!isAdmin}
                          value={task.performedByRole || ''}
                          onChange={(e) =>
                            setEditingCategory({
                              ...editingCategory,
                              defaultTasks: editingCategory.defaultTasks.map((t) =>
                                t.id === task.id ? { ...t, performedByRole: e.target.value } : t
                              ),
                            })
                          }
                          placeholder="Kdo provádí (např. Strojník, Technik TS, Revizní technik)..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100 focus:border-red-600 focus:outline-none"
                        />
                      </div>
                      <label
                        title="Vyžadováno po každém použití vybavení"
                        className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          task.afterEachUsage
                            ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                            : 'border-slate-200 bg-white text-slate-700'
                        } ${isAdmin ? 'cursor-pointer hover:bg-slate-50' : 'cursor-default opacity-80'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={Boolean(task.afterEachUsage)}
                          onChange={(e) =>
                            setEditingCategory({
                              ...editingCategory,
                              defaultTasks: editingCategory.defaultTasks.map((t) =>
                                t.id === task.id
                                  ? { ...t, afterEachUsage: e.target.checked }
                                  : t
                              ),
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-red-600"
                        />
                        <span className="whitespace-nowrap">Po použití</span>
                      </label>
                    </div>
                  </div>
                ))}
                <datalist id="performer-roles-list-cat">
                  {COMMON_PERFORMER_ROLES.map((role) => (
                    <option key={role} value={role} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label htmlFor="cat-notes" className="block text-sm font-medium text-slate-700">
                Výchozí poznámky k údržbě kategorie
              </label>
              <textarea
                id="cat-notes"
                rows={3}
                disabled={!isAdmin}
                value={editingCategory.defaultMaintenanceNotes}
                onChange={(e) =>
                  setEditingCategory({
                    ...editingCategory,
                    defaultMaintenanceNotes: e.target.value,
                  })
                }
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="min-h-[42px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {isAdmin ? 'Zrušit' : 'Zavřít'}
              </button>
              {isAdmin && (
                <button
                  type="submit"
                  className="min-h-[42px] whitespace-nowrap rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  Uložit kategorii
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCsvError(null);
    setCsvImporting(true);
    try {
      const content = await file.text();
      const parsed = parseCatalogCsv(content);
      await onImportCatalogCsv(parsed.categories, file.name);
    } catch (err) {
      setCsvError(
        err instanceof Error && err.message
          ? err.message
          : 'Soubor CSV se nepodařilo zpracovat.'
      );
    } finally {
      setCsvImporting(false);
    }
  };

  // --- RENDER: MAIN CATALOG LIST VIEW ---
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Globální katalog modelů
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Správa globálních typů vybavení, přesných modelů a jejich povinných periodických kontrol.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => exportCatalogToCsv(categories)}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={csvImporting}
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{csvImporting ? 'Importuji CSV...' : 'Import CSV'}</span>
            </button>
            {tab === 'models' ? (
              <button
                type="button"
                onClick={openNewModelEditor}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
              >
                <Plus className="h-4 w-4" />
                <span>Nový globální model</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewCategoryEditor}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
              >
                <Plus className="h-4 w-4" />
                <span>Nová kategorie</span>
              </button>
            )}
          </div>
        )}
      </div>

      {csvError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{csvError}</span>
          </div>
          <button
            type="button"
            onClick={() => setCsvError(null)}
            aria-label="Zavřít chybu"
            className="rounded-lg p-1 text-red-600 transition-colors hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Top Catalog Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('models')}
            className={`inline-flex min-h-[36px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'models'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Globální modely ({models.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('categories')}
            className={`inline-flex min-h-[36px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'categories'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderCog className="h-3.5 w-3.5" />
            <span>Kategorie a výchozí periody ({categories.length})</span>
          </button>
        </div>

        {pendingReviewCount > 0 && tab === 'models' && (
          <button
            type="button"
            onClick={() => setOnlyPendingReview((v) => !v)}
            className={`min-h-[36px] whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              onlyPendingReview
                ? 'border-amber-600 bg-amber-50 text-amber-800'
                : 'border-amber-200 bg-white text-amber-700 hover:bg-amber-50'
            }`}
          >
            Čeká na doplnění správce: {pendingReviewCount}
          </button>
        )}
      </div>

      {tab === 'models' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Hledat model (např. ECHO CS-281WES, Stihl, Dräger)..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filtrovat modely podle kategorie"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            >
              <option value="All">Všechny kategorie</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {filteredModels.length === 0 ? (
              <div className="px-6 py-14 text-center text-sm text-slate-500">
                Žádný globální model neodpovídá zvolenému filtru.
              </div>
            ) : (
              filteredModels.map((model) => {
                const cat = categoryMap[model.categoryId];
                const units = unitCountsByModel[model.id] || 0;
                const checkCount = model.periodicalChecks.filter((t) => t.kind === 'check').length;
                const maintCount = model.periodicalChecks.filter(
                  (t) => t.kind === 'maintenance'
                ).length;
                const afterUsageCount = model.periodicalChecks.filter(
                  (t) => t.afterEachUsage
                ).length;

                return (
                  <div
                    key={model.id}
                    className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {cat?.name ?? 'Ostatní'}
                        </span>
                        {model.manufacturer && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{model.manufacturer}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        {model.needsAdminReview ? (
                          <span className="font-semibold text-amber-700">
                            Čeká na upřesnění správce
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Nastaveno</span>
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1 text-base font-semibold text-slate-900">{model.name}</h3>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                        <span>Hlavní interval: {formatIntervalDays(model.checkIntervalDays)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {checkCount} kontrol / {maintCount} údržeb
                        </span>
                        {afterUsageCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-amber-700">
                              {afterUsageCount} po použití
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{units} ks v inventáři</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openExistingModelEditor(model)}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                          model.needsAdminReview && isAdmin
                            ? 'bg-red-600 text-white hover:bg-red-700'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>
                          {isAdmin
                            ? model.needsAdminReview
                              ? 'Nastavit kontroly'
                              : 'Upravit kontroly'
                            : 'Zobrazit detail'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{cat.name}</h3>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      Výchozí kontrola každých {formatIntervalDays(cat.defaultCheckIntervalDays)} ·{' '}
                      {modelCountsByCategory[cat.id] || 0} modelů v katalogu
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openExistingCategoryEditor(cat)}
                    className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    {isAdmin ? 'Upravit výchozí' : 'Detail'}
                  </button>
                </div>

                {cat.defaultTasks.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    {cat.defaultTasks.map((task) => {
                      const primaryInterval = formatTaskPrimaryInterval(task);
                      return (
                        <li key={task.id} className="space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate font-medium text-slate-700">
                              {task.title}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                              {primaryInterval}
                              {task.afterEachUsage && (
                                <>
                                  {primaryInterval ? ' · ' : ''}
                                  <span className="font-sans font-semibold text-amber-700">
                                    Po použití
                                  </span>
                                </>
                              )}
                            </span>
                          </div>
                          {task.performedByRole && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-400">
                              <UserCheck className="h-3 w-3 shrink-0" />
                              <span className="truncate">Provádí: {task.performedByRole}</span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default GlobalCatalog;
