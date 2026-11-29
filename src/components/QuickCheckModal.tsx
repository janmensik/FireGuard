import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus, ScanLine, Search, X } from 'lucide-react';
import { Equipment, EquipmentCategory, GlobalEquipmentModel } from '../types';
import {
  STATUS_PRIORITY,
  formatRelativeDue,
  getStatusLabel,
  getStatusTextClass,
} from '../utils';

interface QuickCheckModalProps {
  open: boolean;
  inventory: Equipment[];
  categoryMap: Record<string, EquipmentCategory>;
  modelMap: Record<string, GlobalEquipmentModel>;
  onSelectEquipment: (item: Equipment) => void;
  onOpenScanner: () => void;
  onAddEquipment?: () => void;
  onClose: () => void;
}

const QuickCheckModal: React.FC<QuickCheckModalProps> = ({
  open,
  inventory,
  categoryMap,
  modelMap,
  onSelectEquipment,
  onOpenScanner,
  onAddEquipment,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const sortedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...inventory]
      .filter((item) => {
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
          modName.includes(q)
        );
      })
      .sort((a, b) => {
        const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
        if (prioDiff !== 0) return prioDiff;
        const dateA = a.nextCheckDate
          ? new Date(a.nextCheckDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        const dateB = b.nextCheckDate
          ? new Date(b.nextCheckDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        return dateA - dateB;
      });
  }, [inventory, query, categoryMap, modelMap]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-check-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 id="quick-check-modal-title" className="text-base font-semibold text-slate-900">
              Přidat novou kontrolu
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Vyberte položku pro zapsání revize nebo naskenujte QR štítek.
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

        <div className="flex items-center gap-2 border-b border-slate-100 px-6 py-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hledat název, model, ID, ev.č., výr. č. nebo umístění..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:bg-white focus:ring-2 focus:ring-red-600/15 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <ScanLine className="h-4 w-4 text-red-600" />
            <span>Skenovat</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {inventory.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                V inventáři zatím není žádné vybavení.
              </p>
              {onAddEquipment && (
                <button
                  type="button"
                  onClick={onAddEquipment}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Přidat první vybavení</span>
                </button>
              )}
            </div>
          ) : sortedItems.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              Pro „{query}“ nebyla nalezena žádná položka.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sortedItems.map((item) => {
                const cat = categoryMap[item.categoryId];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectEquipment(item)}
                    className="flex w-full items-center justify-between gap-3 px-6 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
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
                      <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                        {item.name}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {item.location} · {cat?.name ?? 'Ostatní'}
                        {item.serialNumber ? ` · Výr. č.: ${item.serialNumber}` : ''}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default QuickCheckModal;
