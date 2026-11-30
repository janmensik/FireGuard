import React, { useEffect, useMemo, useState } from 'react';
import { addDays } from 'date-fns';
import { CheckCircle2, OctagonAlert, UserCheck, Wrench, X } from 'lucide-react';
import {
  CheckFormData,
  CheckOutcome,
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  PeriodicalCheckTask,
} from '../types';
import { formatCzechDate, formatIntervalDays, formatTaskPrimaryInterval } from '../utils';

interface BulkCheckModalProps {
  open: boolean;
  items: Equipment[];
  categoryMap: Record<string, EquipmentCategory>;
  modelMap: Record<string, GlobalEquipmentModel>;
  defaultPerformer?: string;
  onSubmit: (data: Omit<CheckFormData, 'checkDate'>) => Promise<void>;
  onClose: () => void;
}

const OUTCOME_OPTIONS: {
  value: CheckOutcome;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}[] = [
  {
    value: 'Good',
    label: 'V pořádku',
    description: 'Všechny kusy připraveny',
    icon: CheckCircle2,
    activeClass: 'border-emerald-600 bg-emerald-50/70 text-emerald-900',
  },
  {
    value: 'Needs Repair',
    label: 'Vyžaduje opravu',
    description: 'Nutný servis vybraných kusů',
    icon: Wrench,
    activeClass: 'border-amber-600 bg-amber-50/70 text-amber-900',
  },
  {
    value: 'Out of Service',
    label: 'Mimo provoz',
    description: 'Vyřazeno z výjezdu',
    icon: OctagonAlert,
    activeClass: 'border-red-600 bg-red-50/70 text-red-900',
  },
];

const BulkCheckModal: React.FC<BulkCheckModalProps> = ({
  open,
  items,
  categoryMap,
  modelMap,
  defaultPerformer = '',
  onSubmit,
  onClose,
}) => {
  const sharedTasks = useMemo<PeriodicalCheckTask[]>(() => {
    if (items.length === 0) return [];
    if (items.length === 1 && items[0].customChecks && items[0].customChecks.length > 0) {
      return items[0].customChecks;
    }
    const uniqueModelIds = Array.from(new Set<string>(items.map((i) => i.modelId)));
    if (uniqueModelIds.length === 1) {
      const mod = modelMap[uniqueModelIds[0]];
      if (mod?.periodicalChecks.length) return mod.periodicalChecks;
    }
    const uniqueCatIds = Array.from(new Set<string>(items.map((i) => i.categoryId)));
    if (uniqueCatIds.length === 1) {
      const cat = categoryMap[uniqueCatIds[0]];
      if (cat?.defaultTasks.length) return cat.defaultTasks;
    }
    return [];
  }, [items, modelMap, categoryMap]);

  const [performedBy, setPerformedBy] = useState(defaultPerformer);
  const [statusAfter, setStatusAfter] = useState<CheckOutcome>('Good');
  const [notes, setNotes] = useState('');
  const [checkedTitles, setCheckedTitles] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPerformedBy(defaultPerformer);
    setStatusAfter('Good');
    setNotes('');
    setCheckedTitles(sharedTasks.filter((t) => t.kind === 'check').map((t) => t.title));
  }, [open, defaultPerformer, sharedTasks]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || items.length === 0) return null;

  const sharedInterval = items[0].maintenanceFrequency;
  const nextScheduledIso = addDays(new Date(), sharedInterval).toISOString();

  const toggleTask = (title: string) => {
    setCheckedTitles((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPerformer = performedBy.trim();
    if (!trimmedPerformer) return;
    setSubmitting(true);
    try {
      await onSubmit({
        performedBy: trimmedPerformer,
        notes: notes.trim(),
        statusAfter,
        completedTasks: checkedTitles,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const countLabel =
    items.length === 1
      ? '1 položku'
      : items.length >= 2 && items.length <= 4
        ? `${items.length} položky`
        : `${items.length} položek`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-check-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="bulk-check-modal-title" className="text-base font-semibold text-slate-900">
              Hromadná kontrola ({countLabel})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Společný interval: {formatIntervalDays(sharedInterval)} · Příští kontrola:{' '}
              {formatCzechDate(nextScheduledIso)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Selected equipment preview */}
          <div>
            <div className="text-xs font-semibold text-slate-700">
              Vybrané vybavení ({items.length})
            </div>
            <div className="mt-2 max-h-36 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      {item.id}
                    </span>
                    <span className="truncate font-medium text-slate-900">{item.name}</span>
                  </div>
                  <span className="shrink-0 truncate text-slate-500">{item.location}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Shared periodical checklist if applicable */}
          {sharedTasks.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-700">
                  Společné kontrolní úkony ({checkedTitles.length}/{sharedTasks.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCheckedTitles(
                      checkedTitles.length === sharedTasks.length
                        ? []
                        : sharedTasks.map((t) => t.title)
                    )
                  }
                  className="text-xs font-medium text-red-600 hover:text-red-700"
                >
                  {checkedTitles.length === sharedTasks.length ? 'Zrušit vše' : 'Označit vše'}
                </button>
              </div>
              <div className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                {sharedTasks.map((task) => {
                  const primaryInterval = formatTaskPrimaryInterval(task);
                  return (
                    <label
                      key={task.id}
                      className="flex cursor-pointer items-start gap-3 bg-white px-3.5 py-2.5 text-sm transition-colors hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checkedTitles.includes(task.title)}
                        onChange={() => toggleTask(task.title)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs text-slate-800">{task.title}</span>
                        {task.performedByRole && (
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <UserCheck className="h-3 w-3 shrink-0 text-slate-400" />
                            <span>Provádí: {task.performedByRole}</span>
                          </span>
                        )}
                      </div>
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
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="bulk-performer" className="block text-sm font-medium text-slate-700">
              Kontrolu provedl
            </label>
            <input
              id="bulk-performer"
              type="text"
              value={performedBy}
              onChange={(e) => setPerformedBy(e.target.value)}
              placeholder="Jméno a příjmení hasiče"
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-slate-700">
              Výsledek pro všechny vybrané kusy
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {OUTCOME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isSelected = statusAfter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setStatusAfter(option.value)}
                    aria-pressed={isSelected}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? option.activeClass
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="mt-1.5 text-sm font-semibold">{option.label}</span>
                    <span className="mt-0.5 text-xs opacity-80">{option.description}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="bulk-notes" className="block text-sm font-medium text-slate-700">
              Společná poznámka ke kontrole
            </label>
            <textarea
              id="bulk-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bude zaznamenáno do protokolu každé vybrané položky..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Zrušit
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] whitespace-nowrap rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? 'Ukládání...' : `Zaznamenat kontrolu (${items.length})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BulkCheckModal;
