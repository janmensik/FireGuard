import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, ClipboardList, Search, User as UserIcon } from 'lucide-react';
import {
  CheckOutcome,
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  MaintenanceLog,
} from '../types';
import { formatCzechDate, getStatusLabel, getStatusTextClass } from '../utils';

interface MaintenanceHistoryProps {
  logs: MaintenanceLog[];
  equipmentMap: Record<string, Equipment>;
  categoryMap?: Record<string, EquipmentCategory>;
  modelMap?: Record<string, GlobalEquipmentModel>;
  equipment?: Equipment | null;
  onClose?: () => void;
  onSelectEquipmentCheck?: (item: Equipment) => void;
}

const MaintenanceHistory: React.FC<MaintenanceHistoryProps> = ({
  logs,
  equipmentMap,
  categoryMap = {},
  modelMap = {},
  equipment,
  onClose,
  onSelectEquipmentCheck,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'All' | CheckOutcome>('All');

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      if (outcomeFilter !== 'All' && log.statusAfter !== outcomeFilter) {
        return false;
      }
      if (!q) return true;
      const item = equipmentMap[log.equipmentId];
      const model = item ? modelMap[item.modelId] : undefined;
      return (
        log.performedBy.toLowerCase().includes(q) ||
        log.notes.toLowerCase().includes(q) ||
        log.equipmentId.toLowerCase().includes(q) ||
        (item?.name.toLowerCase().includes(q) ?? false) ||
        (item?.inventoryNumber?.toLowerCase().includes(q) ?? false) ||
        (item?.serialNumber?.toLowerCase().includes(q) ?? false) ||
        (model?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, equipmentMap, modelMap, searchTerm, outcomeFilter]);

  return (
    <div className="space-y-5">
      {equipment && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Zpět do inventáře</span>
        </button>
      )}

      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            {equipment ? `Historie kontrol — ${equipment.name}` : 'Protokol kontrol stanice'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {equipment ? (
              <>
                <span className="font-mono font-semibold text-slate-700">{equipment.id}</span>
                {equipment.inventoryNumber ? (
                  <>
                    {' '}
                    · <span className="font-mono text-slate-700">ev.č. {equipment.inventoryNumber}</span>
                  </>
                ) : null}
                {equipment.serialNumber ? (
                  <>
                    {' '}
                    · <span className="font-mono text-slate-600">Výr. č.: {equipment.serialNumber}</span>
                  </>
                ) : null}{' '}
                · {categoryMap[equipment.categoryId]?.name ?? 'Ostatní'}
                {modelMap[equipment.modelId] ? ` · ${modelMap[equipment.modelId].name}` : ''} ·{' '}
                {equipment.location} · Záznamů:{' '}
                <span className="tabular-nums">{logs.length}</span>
              </>
            ) : (
              <>
                Kompletní chronologický přehled všech provedených kontrol (
                <span className="tabular-nums">{logs.length}</span> záznamů).
              </>
            )}
          </p>
        </div>

        {equipment && onSelectEquipmentCheck && (
          <button
            type="button"
            onClick={() => onSelectEquipmentCheck(equipment)}
            className="min-h-[42px] self-start whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:self-auto"
          >
            Provést novou kontrolu
          </button>
        )}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              equipment
                ? 'Hledat v poznámkách nebo podle osoby...'
                : 'Hledat vybavení, model, ID, hasiče...'
            }
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
          {(
            [
              { value: 'All', label: 'Vše' },
              { value: 'Good', label: 'V pořádku' },
              { value: 'Needs Repair', label: 'K opravě' },
              { value: 'Out of Service', label: 'Mimo provoz' },
            ] as const
          ).map((tab) => {
            const active = outcomeFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setOutcomeFilter(tab.value)}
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

      {/* Log entries */}
      {filteredLogs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
          <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-900">Žádné záznamy k zobrazení</p>
          <p className="mt-1 text-sm text-slate-500">
            {logs.length === 0
              ? 'Pro tuto položku zatím nebyla zaznamenána žádná kontrola.'
              : 'Zkuste upravit hledaný výraz nebo zvolený filtr.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {filteredLogs.map((log) => {
            const linkedItem = equipmentMap[log.equipmentId];
            return (
              <div key={log.id} className="p-5 transition-colors hover:bg-slate-50/70">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatCzechDate(log.checkDate, 'd. M. yyyy · HH:mm')}
                    </span>
                    {!equipment && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-600">
                          {log.equipmentId}
                        </span>
                        {linkedItem && (
                          <span className="text-sm font-semibold text-slate-900">
                            {linkedItem.name}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <span
                    className={`whitespace-nowrap text-xs font-semibold ${getStatusTextClass(log.statusAfter)}`}
                  >
                    {getStatusLabel(log.statusAfter)}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                  <span>Provedl: {log.performedBy}</span>
                </div>

                {log.completedTasks && log.completedTasks.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs text-slate-600">
                    {log.completedTasks.map((taskTitle, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{taskTitle}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {log.notes && (
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{log.notes}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MaintenanceHistory;
