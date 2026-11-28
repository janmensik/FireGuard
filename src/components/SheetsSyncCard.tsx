import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { SheetSyncConfig, SheetSyncInterval } from '../types';
import {
  extractSpreadsheetId,
  getNextScheduledSyncIso,
  isSheetSyncDue,
} from '../services/sheetsSync';
import { formatCzechDate } from '../utils';

interface SheetsSyncCardProps {
  config: SheetSyncConfig;
  isAdmin: boolean;
  googleConnected: boolean;
  googleUserEmail: string | null;
  isAuthenticating: boolean;
  isSyncing: boolean;
  syncError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onUpdateConfig: (patch: Partial<SheetSyncConfig>) => void;
  onCheckNow: (override?: {
    spreadsheetUrlOrId?: string;
    sheetName?: string;
    forceApply?: boolean;
  }) => Promise<void>;
}

const SheetsSyncCard: React.FC<SheetsSyncCardProps> = ({
  config,
  isAdmin,
  googleConnected,
  googleUserEmail,
  isAuthenticating,
  isSyncing,
  syncError,
  onGoogleSignIn,
  onGoogleSignOut,
  onUpdateConfig,
  onCheckNow,
}) => {
  const [urlInput, setUrlInput] = useState(config.spreadsheetUrlOrId);
  const [localError, setLocalError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(
    !config.spreadsheetId || isSheetSyncDue(config) || Boolean(syncError)
  );

  useEffect(() => {
    setUrlInput(config.spreadsheetUrlOrId);
  }, [config.spreadsheetUrlOrId]);

  const isDue = isSheetSyncDue(config);
  const nextSyncIso = getNextScheduledSyncIso(config);
  const effectiveError = localError || syncError;

  const handleSaveAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const extracted = extractSpreadsheetId(urlInput);
    if (!extracted) {
      setLocalError(
        'Zadejte platný odkaz na tabulku Google Sheets (např. https://docs.google.com/spreadsheets/d/...) nebo její ID.'
      );
      return;
    }

    const changedSheet = extracted !== config.spreadsheetId;
    onUpdateConfig({
      spreadsheetUrlOrId: urlInput.trim(),
      spreadsheetId: extracted,
      ...(changedSheet ? { sheetName: undefined, availableSheets: [] } : {}),
    });

    if (googleConnected) {
      await onCheckNow({
        spreadsheetUrlOrId: urlInput.trim(),
        sheetName: changedSheet ? undefined : config.sheetName,
        forceApply: changedSheet,
      });
    }
  };

  const handleIntervalChange = (next: SheetSyncInterval) => {
    onUpdateConfig({ checkInterval: next });
  };

  const handleSheetTabChange = async (nextTab: string) => {
    onUpdateConfig({ sheetName: nextTab });
    if (googleConnected && config.spreadsheetId) {
      await onCheckNow({ sheetName: nextTab, forceApply: true });
    }
  };

  return (
    <section
      aria-label="Synchronizace s Google Sheets Lhůtník"
      className="rounded-2xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Hlavní zdroj: Google Sheets „{config.spreadsheetTitle || 'Lhůtník'}“
              </h2>
              {config.spreadsheetId && (
                <span
                  className={`text-xs font-semibold ${
                    isDue ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  · {isDue ? 'Čeká na kontrolu aktualizací' : 'Synchronizováno'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {config.spreadsheetId ? (
                <>
                  Kontrola:{' '}
                  {config.checkInterval === 'weekly' ? '1x týdně (7 dní)' : '1x měsíčně (30 dní)'}
                  {config.lastCheckedAt && (
                    <> · Poslední kontrola: {formatCzechDate(config.lastCheckedAt, 'd. M. yyyy HH:mm')}</>
                  )}
                  {nextSyncIso && <> · Příští: {formatCzechDate(nextSyncIso)}</>}
                </>
              ) : (
                'Připojte sdílenou tabulku „Lhůtník“ pro pravidelnou týdenní nebo měsíční aktualizaci globálního seznamu.'
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isAdmin && config.spreadsheetId && googleConnected && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onCheckNow()}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Kontroluji...' : 'Zkontrolovat nyní'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <span>{expanded ? 'Skrýt nastavení' : 'Nastavení zdroje'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-slate-100 px-5 py-4">
          {effectiveError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{effectiveError}</span>
            </div>
          )}

          {/* Google Account Connection Row */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800">
                {googleConnected ? 'Připojeno k Google Sheets' : 'Připojení účtu Google'}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {googleConnected
                  ? `Přihlášený účet: ${googleUserEmail || 'Google účet'} (přístup pouze ke čtení tabulek)`
                  : 'Pro čtení a automatickou kontrolu aktualizací tabulky „Lhůtník“ se přihlaste účtem Google.'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {googleConnected ? (
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Odpojit Google</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isAuthenticating || !isAdmin}
                  onClick={onGoogleSignIn}
                  className="inline-flex min-h-[40px] items-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98-6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                  <span>{isAuthenticating ? 'Přihlašování...' : 'Sign in with Google'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Spreadsheet URL & Schedule Form */}
          <form onSubmit={handleSaveAndSync} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-6">
                <label
                  htmlFor="sheets-url-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Odkaz nebo ID tabulky Google Sheets („Lhůtník“)
                </label>
                <input
                  id="sheets-url-input"
                  type="text"
                  disabled={!isAdmin}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="sheets-interval-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Frekvence kontroly
                </label>
                <select
                  id="sheets-interval-select"
                  disabled={!isAdmin}
                  value={config.checkInterval}
                  onChange={(e) => handleIntervalChange(e.target.value as SheetSyncInterval)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 focus:border-red-600 focus:outline-none"
                >
                  <option value="weekly">1x týdně (každých 7 dní)</option>
                  <option value="monthly">1x měsíčně (každých 30 dní)</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                {isAdmin && (
                  <button
                    type="submit"
                    disabled={isSyncing}
                    className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>
                      {googleConnected ? 'Uložit a synchronizovat' : 'Uložit odkaz'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {config.availableSheets && config.availableSheets.length > 1 && (
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="sheets-tab-select"
                  className="text-xs font-medium text-slate-600"
                >
                  List v tabulce:
                </label>
                <select
                  id="sheets-tab-select"
                  disabled={!isAdmin || isSyncing}
                  value={config.sheetName || ''}
                  onChange={(e) => handleSheetTabChange(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-red-600 focus:outline-none"
                >
                  {config.availableSheets.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form>

          {/* Sync Status Summary Footer */}
          {config.spreadsheetId && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {config.lastUpdatedAt ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      Aktualizováno: {formatCzechDate(config.lastUpdatedAt, 'd. M. yyyy HH:mm')}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>Zatím neproběhla žádná synchronizace</span>
                  </span>
                )}
                {typeof config.lastCategoryCount === 'number' &&
                  typeof config.lastRowCount === 'number' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {config.lastCategoryCount} kategorií / {config.lastRowCount} pravidel
                      </span>
                    </>
                  )}
                {config.sheetName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>List: {config.sheetName}</span>
                  </>
                )}
              </div>

              <a
                href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(
                  config.spreadsheetId
                )}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 transition-colors hover:text-red-600"
              >
                <span>Otevřít v Google Sheets</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default SheetsSyncCard;
