import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import { Equipment, EquipmentFormData, EquipmentType } from '../types';
import { generateEquipmentId, isValidEquipmentId, sanitizeEquipmentId } from '../utils';

interface EquipmentFormProps {
  initialData?: Equipment;
  initialId?: string;
  existingIds: string[];
  onSubmit: (data: EquipmentFormData) => void;
  onCancel: () => void;
  onDelete?: (item: Equipment) => void;
}

const INTERVAL_PRESETS = [
  { label: '7 dní', days: 7 },
  { label: '14 dní', days: 14 },
  { label: '30 dní', days: 30 },
  { label: '90 dní', days: 90 },
  { label: '180 dní', days: 180 },
  { label: '365 dní', days: 365 },
];

const EquipmentForm: React.FC<EquipmentFormProps> = ({
  initialData,
  initialId,
  existingIds,
  onSubmit,
  onCancel,
  onDelete,
}) => {
  const [id, setId] = useState(
    initialData?.id ||
      (initialId && isValidEquipmentId(initialId) ? initialId : generateEquipmentId(existingIds))
  );
  const [name, setName] = useState(initialData?.name || '');
  const [type, setType] = useState<EquipmentType>(initialData?.type || 'Tool');
  const [location, setLocation] = useState(initialData?.location || '');
  const [frequencyInput, setFrequencyInput] = useState(
    String(initialData?.maintenanceFrequency ?? 30)
  );
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [error, setError] = useState<string | null>(null);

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

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Vyplňte název vybavení.');
      return;
    }

    const trimmedLocation = location.trim();
    if (!trimmedLocation) {
      setError('Vyplňte umístění vybavení.');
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
      type,
      location: trimmedLocation,
      maintenanceFrequency: parsedFrequency,
      notes: notes.trim(),
    });
  };

  return (
    <div className="mx-auto max-w-2xl">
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
            {initialData ? 'Upravit vybavení' : 'Přidat nové vybavení'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {initialData
              ? 'Změna intervalu údržby automaticky přepočítá termín příští kontroly.'
              : 'Zadejte údaje o technickém prostředku. Kód ID se použije pro QR štítek.'}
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

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="eq-id" className="block text-sm font-medium text-slate-700">
                ID vybavení (6 znaků)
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
              <p className="mt-1 text-xs text-slate-500">
                Můžete upravit tak, aby odpovídalo fyzickému štítku.
              </p>
            </div>

            <div>
              <label htmlFor="eq-type" className="block text-sm font-medium text-slate-700">
                Kategorie
              </label>
              <select
                id="eq-type"
                value={type}
                onChange={(e) => setType(e.target.value as EquipmentType)}
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              >
                <option value="Vehicle">Vozidlo</option>
                <option value="Personal">Osobní výstroj</option>
                <option value="Tool">Nářadí</option>
                <option value="Medical">Zdravotnické vybavení</option>
                <option value="Other">Jiné</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="eq-name" className="block text-sm font-medium text-slate-700">
              Název a označení
            </label>
            <input
              id="eq-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="např. Dýchací přístroj Dräger #4"
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="eq-location" className="block text-sm font-medium text-slate-700">
              Umístění na stanici / ve vozidle
            </label>
            <input
              id="eq-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="např. CAS 20 · Levý boční prostor"
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="eq-freq" className="block text-sm font-medium text-slate-700">
              Interval pravidelné kontroly (dny)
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
              Poznámky a specifikace
            </label>
            <textarea
              id="eq-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sériové číslo, specifické požadavky na revizi nebo umístění příslušenství..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            {initialData && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(initialData)}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Odstranit položku</span>
              </button>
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
