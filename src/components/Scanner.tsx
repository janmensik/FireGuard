import React, { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { Camera, Keyboard, Search, X } from 'lucide-react';
import {
  diagnoseEquipmentId,
  isValidEquipmentId,
  parseScannedEquipmentId,
  sanitizeEquipmentId,
} from '../utils';

interface ScannerProps {
  existingIds?: string[];
  onScan: (equipmentId: string) => void;
  onClose: () => void;
}

const Scanner: React.FC<ScannerProps> = ({ existingIds = [], onScan, onClose }) => {
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (mode !== 'camera') return;
    setCameraError(null);

    let active = true;
    try {
      const scanner = new Html5QrcodeScanner(
        'fireguard-qr-reader',
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          rememberLastUsedCamera: true,
        },
        false
      );
      scannerRef.current = scanner;

      scanner.render(
        (decodedText) => {
          if (!active) return;
          const parsedId = parseScannedEquipmentId(decodedText);
          active = false;
          scanner
            .clear()
            .catch(() => {})
            .finally(() => {
              onScanRef.current(parsedId || decodedText.trim());
            });
        },
        () => {
          // Per-frame scan misses are expected; ignore noise.
        }
      );
    } catch {
      setCameraError(
        'Nepodařilo se spustit fotoaparát. Zkontrolujte oprávnění prohlížeče nebo zadejte kód ručně.'
      );
    }

    return () => {
      active = false;
      if (scannerRef.current) {
        const instance = scannerRef.current;
        scannerRef.current = null;
        instance.clear().catch(() => {});
      }
    };
  }, [mode]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeEquipmentId(manualCode);
    if (!isValidEquipmentId(cleaned)) {
      setManualError('Zadejte přesně 6 znaků (písmena a číslice ze štítku).');
      return;
    }

    // Legacy-safe: if code matches an existing item in the station inventory, open it immediately
    const existsInInventory = existingIds.some((id) => id.trim().toUpperCase() === cleaned);
    if (!existsInInventory) {
      const diag = diagnoseEquipmentId(cleaned);
      if (diag.excludedChars.length > 0) {
        setManualError(
          `Kód „${cleaned}“ nebyl nalezen a pravděpodobně obsahuje překlep (nové kódy nepoužívají znaky ${diag.excludedChars.join(', ')}). Zkontrolujte štítek.`
        );
        return;
      }
      if (diag.checkCharMismatch) {
        setManualError(
          `Kód „${cleaned}“ nebyl nalezen a neprošel kontrolním znakem — pravděpodobně jde o překlep. Zkontrolujte prosím štítek.`
        );
        return;
      }
    }

    setManualError(null);
    onScan(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="scanner-modal-title" className="text-base font-semibold text-slate-900">
              Identifikace vybavení
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Naskenujte QR štítek nebo zadejte 6znakové ID
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít skener"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode switcher */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('camera')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              mode === 'camera'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Fotoaparát</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              mode === 'manual'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Ruční zadání</span>
          </button>
        </div>

        {mode === 'camera' ? (
          <div className="mt-4">
            {cameraError ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p>{cameraError}</p>
                <button
                  type="button"
                  onClick={() => setMode('manual')}
                  className="mt-3 text-xs font-semibold text-red-700 underline"
                >
                  Přepnout na ruční zadání ID
                </button>
              </div>
            ) : (
              <>
                <div
                  id="fireguard-qr-reader"
                  className="min-h-[260px] w-full overflow-hidden rounded-xl bg-slate-50"
                />
                <p className="mt-3 text-center text-xs text-slate-500">
                  Namiřte fotoaparát na QR štítek na vybavení. Po načtení se ihned otevře kontrola.
                </p>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={handleManualSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="manual-eq-id" className="block text-sm font-medium text-slate-700">
                ID kód ze štítku
              </label>
              <input
                id="manual-eq-id"
                type="text"
                autoFocus
                maxLength={6}
                value={manualCode}
                onChange={(e) => {
                  setManualCode(sanitizeEquipmentId(e.target.value));
                  setManualError(null);
                }}
                placeholder="např. CA7M4R"
                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-center font-mono text-lg font-semibold tracking-[0.25em] text-slate-900 uppercase placeholder:tracking-normal placeholder:text-slate-400 focus:border-red-600 focus:ring-2 focus:ring-red-600/15 focus:outline-none"
              />
              {manualError && <p className="mt-1.5 text-xs text-red-600">{manualError}</p>}
              {!manualError && (
                <p className="mt-1.5 text-center text-[11px] text-slate-400">
                  Nové 6znakové kódy nepoužívají matoucí znaky 0, O, 1, I, 2, Z, 5, S, 8, B, U.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
            >
              <Search className="h-4 w-4" />
              <span>Vyhledat vybavení</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Scanner;
