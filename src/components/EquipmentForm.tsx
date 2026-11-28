import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckSquare,
  Copy,
  MapPin,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  Equipment,
  EquipmentCategory,
  EquipmentFormData,
  GlobalEquipmentModel,
  StationLocation,
} from '../types';
import {
  formatIntervalDays,
  formatTaskPrimaryInterval,
  generateEquipmentId,
  isValidEquipmentId,
  sanitizeEquipmentId,
} from '../utils';

interface EquipmentFormProps {
  initialData?: Equipment;
  duplicateFrom?: Equipment;
  initialId?: string;
  existingIds: string[];
  categories: EquipmentCategory[];
  models: GlobalEquipmentModel[];
  stationLocations: StationLocation[];
  isAdmin: boolean;
  onSubmit: (data: EquipmentFormData) => void;
  onCancel: () => void;
  onDelete?: (item: Equipment) => void;
  onDuplicate?: (item: Equipment) => void;
  onEditModelInCatalog?: (modelId: string) => void;
  onManageLocations?: () => void;
}

const INTERVAL_PRESETS = [
  { label: '7 dní', days: 7 },
  { label: '14 dní', days: 14 },
  { label: '30 dní', days: 30 },
  { label: '90 dní', days: 90 },
  { label: '180 dní', days: 180 },
  { label: '365 dní', days: 365 },
];

const NEW_MODEL_SENTINEL = '__CREATE_NEW_MODEL__';

const EquipmentForm: React.FC<EquipmentFormProps> = ({
  initialData,
  duplicateFrom,
  initialId,
  existingIds,
  categories,
  models,
  stationLocations,
  isAdmin,
  onSubmit,
  onCancel,
  onDelete,
  onDuplicate,
  onEditModelInCatalog,
  onManageLocations,
}) => {
  const sourceItem = initialData ?? duplicateFrom;
  const defaultCategoryId = sourceItem?.categoryId || categories[0]?.id || '';
  const initialModelsForCat = models.filter((m) => m.categoryId === defaultCategoryId);
  const defaultModelId =
    sourceItem?.modelId || initialModelsForCat[0]?.id || NEW_MODEL_SENTINEL;

  const initialCat = categories.find((c) => c.id === defaultCategoryId);
  const initialMod = models.find((m) => m.id === defaultModelId);

  const [id, setId] = useState(
    initialData?.id ||
      (initialId && isValidEquipmentId(initialId) ? initialId : generateEquipmentId(existingIds))
  );
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [modelSelection, setModelSelection] = useState(defaultModelId);
  const [newModelName, setNewModelName] = useState('');
  const [newModelManufacturer, setNewModelManufacturer] = useState('');
  const [name, setName] = useState(sourceItem?.name || initialMod?.name || '');
  const [nameWasEditedManually, setNameWasEditedManually] = useState(Boolean(sourceItem));
  // Intentionally leave Evidenční číslo and Výrobní číslo empty when creating a copy
  const [inventoryNumber, setInventoryNumber] = useState(initialData?.inventoryNumber || '');
  const [serialNumber, setSerialNumber] = useState(initialData?.serialNumber || '');
  const resolvedInitialLocationId = (() => {
    if (
      sourceItem?.locationId &&
      stationLocations.some((loc) => loc.id === sourceItem.locationId)
    ) {
      return sourceItem.locationId;
    }
    if (sourceItem?.location) {
      const byName = stationLocations.find(
        (loc) => loc.name.trim().toLowerCase() === sourceItem.location.trim().toLowerCase()
      );
      if (byName) return byName.id;
      return '__LEGACY__';
    }
    return stationLocations[0]?.id || '';
  })();

  const [locationId, setLocationId] = useState(resolvedInitialLocationId);
  const legacyLocationName =
    resolvedInitialLocationId === '__LEGACY__' ? sourceItem?.location?.trim() || '' : '';
  const [frequencyInput, setFrequencyInput] = useState(
    String(
      sourceItem?.maintenanceFrequency ??
        initialMod?.checkIntervalDays ??
        initialCat?.defaultCheckIntervalDays ??
        30
    )
  );
  const [notes, setNotes] = useState(sourceItem?.notes || '');
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) || null,
    [categories, categoryId]
  );

  const categoryModels = useMemo(
    () =>
      models
        .filter((m) => m.categoryId === categoryId)
        .sort((a, b) => a.name.localeCompare(b.name, 'cs')),
    [models, categoryId]
  );

  const isCreatingNewModel = modelSelection === NEW_MODEL_SENTINEL;

  const selectedModel = useMemo(
    () => (isCreatingNewModel ? null : models.find((m) => m.id === modelSelection) || null),
    [isCreatingNewModel, models, modelSelection]
  );

  const previewTasks = selectedModel
    ? selectedModel.periodicalChecks
    : selectedCategory?.defaultTasks ?? [];

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    setError(null);
    const nextCat = categories.find((c) => c.id === nextCategoryId);
    const nextModels = models
      .filter((m) => m.categoryId === nextCategoryId)
      .sort((a, b) => a.name.localeCompare(b.name, 'cs'));

    if (nextModels.length > 0) {
      const firstModel = nextModels[0];
      setModelSelection(firstModel.id);
      setFrequencyInput(String(firstModel.checkIntervalDays));
      if (!nameWasEditedManually) {
        setName(firstModel.name);
      }
    } else {
      setModelSelection(NEW_MODEL_SENTINEL);
      setFrequencyInput(String(nextCat?.defaultCheckIntervalDays ?? 30));
      if (!nameWasEditedManually) {
        setName('');
      }
    }
  };

  const handleModelChange = (nextModelValue: string) => {
    setModelSelection(nextModelValue);
    setError(null);

    if (nextModelValue === NEW_MODEL_SENTINEL) {
      if (selectedCategory) {
        setFrequencyInput(String(selectedCategory.defaultCheckIntervalDays));
      }
      if (!nameWasEditedManually) {
        setName(newModelName);
      }
      return;
    }

    const chosen = models.find((m) => m.id === nextModelValue);
    if (chosen) {
      setFrequencyInput(String(chosen.checkIntervalDays));
      if (!nameWasEditedManually) {
        setName(chosen.name);
      }
    }
  };

  const handleNewModelNameChange = (val: string) => {
    setNewModelName(val);
    if (!nameWasEditedManually) {
      setName(val);
    }
  };

  const handleGenerateId = () => {
    setId(generateEquipmentId(existingIds));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedId = sanitizeEquipmentId(id);
    if (!isValidEquipmentId(normalizedId)) {
      setError('ID vybavení musí mít přesně 6 znaků (velká písmena A–Z a číslice 0–9).');
      return;
    }

    const isDuplicate =
      existingIds.some((existing) => existing.toUpperCase() === normalizedId) &&
      normalizedId !== initialData?.id;
    if (isDuplicate) {
      setError('Toto ID již v inventáři existuje. Zadejte nebo vygenerujte unikátní ID.');
      return;
    }

    if (!categoryId) {
      setError('Vyberte kategorii vybavení.');
      return;
    }

    const trimmedNewModelName = newModelName.trim();
    if (isCreatingNewModel && !trimmedNewModelName) {
      setError('Zadejte přesný název nového modelu (např. ECHO CS-281WES).');
      return;
    }

    const trimmedName = (name.trim() || trimmedNewModelName).trim();
    if (!trimmedName) {
      setError('Vyplňte název / označení kusu.');
      return;
    }

    const selectedLocationObj = stationLocations.find((loc) => loc.id === locationId);
    const resolvedLocationName =
      selectedLocationObj?.name.trim() ||
      (locationId === '__LEGACY__' ? legacyLocationName : '');
    if (!resolvedLocationName) {
      setError('Vyberte umístění vybavení.');
      return;
    }

    const parsedFrequency = Number.parseInt(frequencyInput, 10);
    if (!Number.isFinite(parsedFrequency) || parsedFrequency < 1 || parsedFrequency > 3650) {
      setError('Interval údržby musí být celé číslo mezi 1 a 3650 dny.');
      return;
    }

    onSubmit({
      id: normalizedId,
      name: trimmedName,
      inventoryNumber: inventoryNumber.trim() || undefined,
      serialNumber: serialNumber.trim() || undefined,
      categoryId,
      modelId: isCreatingNewModel ? '' : modelSelection,
      newModelName: isCreatingNewModel ? trimmedNewModelName : undefined,
      newModelManufacturer: isCreatingNewModel ? newModelManufacturer.trim() || undefined : undefined,
      locationId: selectedLocationObj ? selectedLocationObj.id : null,
      location: resolvedLocationName,
      maintenanceFrequency: parsedFrequency,
      notes: notes.trim(),
    });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <button
        type="button"
        onClick={onCancel}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Zpět do inventáře</span>
      </button>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="border-b border-slate-100 pb-5">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {initialData
              ? 'Upravit vybavení'
              : duplicateFrom
                ? 'Přidat nové vybavení (kopie)'
                : 'Přidat nové vybavení'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {duplicateFrom && !initialData
              ? `Předvyplněno podle položky „${duplicateFrom.name}“ (${duplicateFrom.id}). Doplňte případně ev.č. a výrobní číslo — nový kus se uloží až po kliknutí na „Přidat do inventáře“.`
              : 'Vyberte kategorii a přesný model z globálního katalogu, nebo založte nový model s výchozími periodickými kontrolami.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Section 1: Category & Global Model */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="eq-category" className="block text-sm font-medium text-slate-700">
                  Typ / kategorie vybavení
                </label>
                <select
                  id="eq-category"
                  value={categoryId}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} (výchozí {formatIntervalDays(cat.defaultCheckIntervalDays)})
                    </option>
                  ))}
                </select>
                {selectedCategory && (
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    Výchozí pro typ: kontrola každých {formatIntervalDays(selectedCategory.defaultCheckIntervalDays)} ·{' '}
                    {selectedCategory.defaultTasks.length} kontrolních bodů
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="eq-model" className="block text-sm font-medium text-slate-700">
                  Přesný model (globální seznam)
                </label>
                <select
                  id="eq-model"
                  value={modelSelection}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                >
                  {categoryModels.map((mod) => (
                    <option key={mod.id} value={mod.id}>
                      {mod.name} ({formatIntervalDays(mod.checkIntervalDays)})
                    </option>
                  ))}
                  <option value={NEW_MODEL_SENTINEL}>+ Vytvořit nový model v této kategorii...</option>
                </select>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  {!isCreatingNewModel ? (
                    <button
                      type="button"
                      onClick={() => handleModelChange(NEW_MODEL_SENTINEL)}
                      className="inline-flex items-center gap-1 font-medium text-red-600 hover:text-red-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Model není v seznamu? Přidat nový</span>
                    </button>
                  ) : (
                    <span className="text-slate-500">
                      Vytvoří se globální položka pod typem {selectedCategory?.name}
                    </span>
                  )}

                  {selectedModel && isAdmin && onEditModelInCatalog && (
                    <button
                      type="button"
                      onClick={() => onEditModelInCatalog(selectedModel.id)}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      <span>Upravit model</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Inline New Global Model Creation */}
            {isCreatingNewModel && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Nový globální model v kategorii {selectedCategory?.name}
                  </h2>
                  <span className="text-xs text-slate-500">
                    Zdědí výchozí interval a kontroly kategorie
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-model-name"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Přesný název modelu *
                    </label>
                    <input
                      id="new-model-name"
                      type="text"
                      value={newModelName}
                      onChange={(e) => handleNewModelNameChange(e.target.value)}
                      placeholder="např. ECHO CS-281WES"
                      required
                      className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-model-mfr"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Výrobce (volitelné)
                    </label>
                    <input
                      id="new-model-mfr"
                      type="text"
                      value={newModelManufacturer}
                      onChange={(e) => setNewModelManufacturer(e.target.value)}
                      placeholder="např. ECHO"
                      className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                    />
                  </div>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                  Po uložení vznikne globální položka modelu v katalogu. Správce (Admin) k ní poté může doplnit přesné periodické kontroly a údržbu platné pro všechny kusy tohoto modelu.
                </p>
              </div>
            )}

            {/* Preview of Periodical Checks & Maintenance for chosen model/category */}
            {previewTasks.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <CheckSquare className="h-3.5 w-3.5 text-slate-500" />
                    <span>
                      {selectedModel
                        ? `Předepsané kontroly pro ${selectedModel.name}`
                        : `Výchozí kontroly pro typ ${selectedCategory?.name}`}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {previewTasks.length} úkonů
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600">
                  {previewTasks.map((task) => {
                    const primaryInterval = formatTaskPrimaryInterval(task);
                    return (
                      <li key={task.id} className="space-y-0.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate font-medium text-slate-700">{task.title}</span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                            {task.kind === 'maintenance' ? 'Údržba' : 'Kontrola'}
                            {primaryInterval ? ` · ${primaryInterval}` : ''}
                            {task.afterEachUsage && (
                              <>
                                {' '}
                                ·{' '}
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
                            <span>Provádí: {task.performedByRole}</span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <hr className="border-slate-100" />

          {/* Section 2: Station Instance Details */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="eq-id" className="block text-sm font-medium text-slate-700">
                ID kusu / QR kód (6 znaků)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="eq-id"
                  type="text"
                  value={id}
                  onChange={(e) => setId(sanitizeEquipmentId(e.target.value))}
                  maxLength={6}
                  required
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-semibold tracking-widest text-slate-900 uppercase focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleGenerateId}
                  title="Vygenerovat náhodné ID"
                  aria-label="Vygenerovat náhodné ID"
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="eq-name" className="block text-sm font-medium text-slate-700">
                Označení kusu na stanici
              </label>
              <input
                id="eq-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameWasEditedManually(true);
                }}
                placeholder="např. ECHO CS-281WES #1"
                required
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="eq-inventory-number" className="block text-sm font-medium text-slate-700">
                Evidenční číslo (ev.č.)
                <span className="ml-1.5 text-xs font-normal text-slate-400">volitelné</span>
              </label>
              <input
                id="eq-inventory-number"
                type="text"
                value={inventoryNumber}
                onChange={(e) => setInventoryNumber(e.target.value)}
                maxLength={100}
                placeholder="např. EV-2024-015"
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="eq-serial-number" className="block text-sm font-medium text-slate-700">
                Výrobní číslo
                <span className="ml-1.5 text-xs font-normal text-slate-400">volitelné</span>
              </label>
              <input
                id="eq-serial-number"
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                maxLength={100}
                placeholder="např. SN 8492014"
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="eq-location" className="block text-sm font-medium text-slate-700">
                Umístění na stanici / ve vozidle
              </label>
              {isAdmin && onManageLocations && (
                <button
                  type="button"
                  onClick={onManageLocations}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 transition-colors hover:text-red-600"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Upravit seznam umístění</span>
                </button>
              )}
            </div>
            <select
              id="eq-location"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            >
              {!locationId && (
                <option value="" disabled>
                  Vyberte umístění...
                </option>
              )}
              {stationLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
              {legacyLocationName && (
                <option value="__LEGACY__">{legacyLocationName} (původní)</option>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="eq-freq" className="block text-sm font-medium text-slate-700">
              Interval pravidelné kontroly tohoto kusu (dny)
            </label>
            <input
              id="eq-freq"
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              value={frequencyInput}
              onChange={(e) => setFrequencyInput(e.target.value)}
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none sm:w-48"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {INTERVAL_PRESETS.map((preset) => {
                const active = Number(frequencyInput) === preset.days;
                return (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => setFrequencyInput(String(preset.days))}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="eq-notes" className="block text-sm font-medium text-slate-700">
              Poznámky ke konkrétnímu kusu
            </label>
            <textarea
              id="eq-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Datum nákupu, příslušenství nebo specifické poznámky..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            {initialData && (onDelete || onDuplicate) ? (
              <div className="flex flex-wrap items-center gap-2">
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(initialData)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Odstranit položku</span>
                  </button>
                )}
                {onDuplicate && (
                  <button
                    type="button"
                    onClick={() => onDuplicate(initialData)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Copy className="h-4 w-4" />
                    <span>Vytvořit kopii</span>
                  </button>
                )}
              </div>
            ) : (
              <div />
            )}

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[42px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="min-h-[42px] whitespace-nowrap rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                {initialData ? 'Uložit změny' : 'Přidat do inventáře'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EquipmentForm;
