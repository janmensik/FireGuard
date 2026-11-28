import React, { useState } from 'react';
import { addDays } from 'date-fns';
import { ArrowLeft, CheckCircle2, OctagonAlert, Wrench } from 'lucide-react';
import { CheckFormData, CheckOutcome, Equipment } from '../types';
import { formatCzechDate, getStatusLabel, getStatusTextClass, getTypeLabel } from '../utils';

interface CheckFormProps {
  equipment: Equipment;
  defaultPerformer?: string;
  onSubmit: (log: CheckFormData) => void;
  onCancel: () => void;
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
    description: 'Plně funkční a připraveno k zásahu',
    icon: CheckCircle2,
    activeClass: 'border-emerald-600 bg-emerald-50/70 text-emerald-900',
  },
  {
    value: 'Needs Repair',
    label: 'Vyžaduje opravu',
    description: 'Zjištěna závada vyžadující servis',
    icon: Wrench,
    activeClass: 'border-amber-600 bg-amber-50/70 text-amber-900',
  },
  {
    value: 'Out of Service',
    label: 'Mimo provoz',
    description: 'Vyřazeno z výjezdu do vyřešení',
    icon: OctagonAlert,
    activeClass: 'border-red-600 bg-red-50/70 text-red-900',
  },
];

const CheckForm: React.FC<CheckFormProps> = ({
  equipment,
  defaultPerformer = '',
  onSubmit,
  onCancel,
}) => {
  const [performedBy, setPerformedBy] = useState(defaultPerformer);
  const [notes, setNotes] = useState('');
  const [statusAfter, setStatusAfter] = useState<CheckOutcome>('Good');

  const nextScheduledIso = addDays(new Date(), equipment.maintenanceFrequency).toISOString();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPerformer = performedBy.trim();
    if (!trimmedPerformer) return;
    onSubmit({
      performedBy: trimmedPerformer,
      notes: notes.trim(),
      statusAfter,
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
        <span>Zpět</span>
      </button>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="border-b border-slate-100 pb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {equipment.id}
            </span>
            <span aria-hidden="true">·</span>
            <span>{getTypeLabel(equipment.type)}</span>
            <span aria-hidden="true">·</span>
            <span>{equipment.location}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${getStatusTextClass(equipment.status)}`}>
              Aktuálně: {getStatusLabel(equipment.status)}
            </span>
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
            Záznam kontroly — {equipment.name}
          </h1>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Poslední kontrola: {formatCzechDate(equipment.lastCheckDate)} · Příští termín po
            zapsání: {formatCzechDate(nextScheduledIso)} (interval {equipment.maintenanceFrequency}{' '}
            dní)
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          <div>
            <label htmlFor="check-performer" className="block text-sm font-medium text-slate-700">
              Kontrolu provedl
            </label>
            <input
              id="check-performer"
              type="text"
              value={performedBy}
              onChange={(e) => setPerformedBy(e.target.value)}
              placeholder="Jméno a příjmení hasiče"
              required
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-slate-700">Výsledek kontroly</legend>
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
                    className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                      isSelected
                        ? option.activeClass
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="mt-2 text-sm font-semibold">{option.label}</span>
                    <span className="mt-0.5 text-xs opacity-80">{option.description}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="check-notes" className="block text-sm font-medium text-slate-700">
              Poznámky ke kontrole
              {statusAfter !== 'Good' && (
                <span className="ml-1 text-xs font-normal text-slate-500">(doporučeno popsat závadu)</span>
              )}
            </label>
            <textarea
              id="check-notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Naměřené hodnoty, stav baterie/tlaku, zjištěné závady nebo vyměněné díly..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-5">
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
              Zapsat kontrolu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CheckForm;
