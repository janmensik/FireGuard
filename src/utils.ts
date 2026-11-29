import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import { cs } from 'date-fns/locale';
import type {
  CheckOutcome,
  Equipment,
  EquipmentCategory,
  EquipmentStatus,
  EquipmentType,
  GlobalEquipmentModel,
  PeriodicalCheckTask,
  UserRole,
} from './types.ts';

export function getRoleLabel(role: UserRole | string): string {
  switch (role) {
    case 'admin':
      return 'Admin';
    case 'manager':
      return 'Správce';
    case 'specialist':
      return 'Technik';
    case 'user':
    default:
      return 'Uživatel';
  }
}

export function getRoleDescription(role: UserRole | string): string {
  switch (role) {
    case 'admin':
      return 'Globální katalog, všichni uživatelé a plná správa stanice';
    case 'manager':
      return 'Správa stanice, umístění, členů týmu a vybavení';
    case 'specialist':
      return 'Úprava vybavení stanice, vlastních kontrol a hromadné kontroly';
    case 'user':
    default:
      return 'Prohlížení inventáře a zapisování jednotlivých kontrol';
  }
}

export function canManageStationRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'manager';
}

export function canEditEquipmentRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'manager' || role === 'specialist';
}

export const STATUS_PRIORITY: Record<EquipmentStatus, number> = {
  Overdue: 0,
  'Needs Repair': 1,
  'Needs Check': 2,
  'Out of Service': 3,
  Good: 4,
};

/**
 * Ultra-strict 26-character safe alphabet for newly generated 6-character equipment codes
 * and 2-character Place prefixes.
 * Excludes all 10 visually ambiguous characters: 0, O, 1, I, L, U, 5, S, 8, B.
 */
export const EQUIPMENT_CODE_ALPHABET = '234679ACDEFGHJKMNPQRTVWXYZ';
export const EXCLUDED_CODE_CHARS = ['0', 'O', '1', 'I', 'L', 'U', '5', 'S', '8', 'B'] as const;

const SAFE_CHAR_SET = new Set(EQUIPMENT_CODE_ALPHABET.split(''));
const SAFE_DIGITS = ['2', '3', '4', '6', '7', '9'];

export function isSafeCodeChar(ch: string): boolean {
  return ch.length === 1 && SAFE_CHAR_SET.has(ch.toUpperCase());
}

export function sanitizePlacePrefix(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split('')
    .filter((ch) => SAFE_CHAR_SET.has(ch))
    .join('')
    .slice(0, 2);
}

export function findExcludedCodeChars(raw: string): string[] {
  const seen = new Set<string>();
  const excluded: string[] = [];
  for (const ch of raw.toUpperCase()) {
    if (/[0-9A-Z]/.test(ch) && !SAFE_CHAR_SET.has(ch) && !seen.has(ch)) {
      seen.add(ch);
      excluded.push(ch);
    }
  }
  return excluded;
}

export function isValidPlacePrefix(prefix: string | null | undefined): boolean {
  if (!prefix) return false;
  const upper = prefix.trim().toUpperCase();
  return upper.length === 2 && SAFE_CHAR_SET.has(upper[0]) && SAFE_CHAR_SET.has(upper[1]);
}

/**
 * Derives a human-intuitive, unique 2-character Place prefix strictly from the
 * 26-character safe alphabet (stripping diacritics and skipping excluded lookalikes).
 */
export function suggestPlacePrefix(name: string, usedPrefixes: Iterable<string> = []): string {
  const used = new Set(Array.from(usedPrefixes, (p) => p.trim().toUpperCase()).filter(Boolean));
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const tokens = ascii.split(/[^A-Z0-9]+/).filter(Boolean);
  const safeOf = (str: string) =>
    str
      .split('')
      .filter((ch) => SAFE_CHAR_SET.has(ch));

  const candidates: string[] = [];
  const pushCandidate = (c: string) => {
    if (c.length === 2 && isValidPlacePrefix(c) && !candidates.includes(c)) {
      candidates.push(c);
    }
  };

  // If named "Stanice · Garáž" / "Stanice · Sklad", prioritize the distinguishing sub-location word
  if (tokens.length >= 2 && tokens[0] === 'STANICE') {
    const subSafe = safeOf(tokens[1]);
    if (subSafe.length >= 2) {
      pushCandidate(`${subSafe[0]}${subSafe[1]}`);
      pushCandidate(`${subSafe[0]}${subSafe[subSafe.length - 1]}`);
    }
  }

  // Short vehicle/unit acronyms or short words (e.g., CAS, DA, Člun -> CN)
  if (tokens.length >= 1) {
    const firstSafe = safeOf(tokens[0]);
    if (tokens[0].length <= 4 && firstSafe.length >= 2) {
      pushCandidate(`${firstSafe[0]}${firstSafe[1]}`);
    }
  }

  // Initials from the first two meaningful words (e.g., Technický přívěs -> TP)
  if (tokens.length >= 2) {
    const s0 = safeOf(tokens[0]);
    const s1 = safeOf(tokens[1]);
    if (s0.length > 0 && s1.length > 0) {
      pushCandidate(`${s0[0]}${s1[0]}`);
    }
  }

  // Fallback combinations from all safe characters in the Place name
  const allSafe = safeOf(ascii);
  if (allSafe.length >= 2) {
    pushCandidate(`${allSafe[0]}${allSafe[1]}`);
    for (let i = 1; i < allSafe.length; i++) {
      pushCandidate(`${allSafe[0]}${allSafe[i]}`);
    }
  }

  // First safe char + safe digit (e.g., C2, C3...)
  if (allSafe.length >= 1) {
    for (const d of SAFE_DIGITS) {
      pushCandidate(`${allSafe[0]}${d}`);
    }
  }

  for (const c of candidates) {
    if (!used.has(c)) return c;
  }

  // Guaranteed deterministic fallback across safe letters + digits
  const letters = EQUIPMENT_CODE_ALPHABET.slice(6); // A..Z safe letters
  for (const a of letters) {
    for (const b of EQUIPMENT_CODE_ALPHABET) {
      const pair = `${a}${b}`;
      if (!used.has(pair)) return pair;
    }
  }

  return 'AA';
}

/**
 * ISO/IEC 7064 Mod 27,26 check character over the 26-character safe alphabet.
 * Computes 1 check symbol from a 5-character payload (P1 P2 R1 R2 R3).
 * Guarantees 100% detection of single-character typos and >99.6% of adjacent swaps.
 */
export function computeEquipmentCheckChar(fiveCharBase: string): string {
  const upper = fiveCharBase.toUpperCase();
  if (upper.length !== 5) return '';
  const M = EQUIPMENT_CODE_ALPHABET.length; // 26
  const M_PLUS_1 = M + 1; // 27
  let p = M;
  for (let i = 0; i < 5; i++) {
    const val = EQUIPMENT_CODE_ALPHABET.indexOf(upper[i]);
    if (val < 0) return '';
    let s = (p + val) % M;
    if (s === 0) s = M;
    p = (s * 2) % M_PLUS_1;
  }
  const checkVal = (M_PLUS_1 - p) % M;
  return EQUIPMENT_CODE_ALPHABET[checkVal];
}

export interface EquipmentIdDiagnostics {
  /** Legacy-compatible 6-char alphanumeric check (accepts older existing codes) */
  validLegacyFormat: boolean;
  /** True only when strictly using the 26-char safe alphabet AND matching the check character */
  validStructured: boolean;
  /** Any characters from the 10 excluded lookalikes found in the input */
  excludedChars: string[];
  /** True when all 6 chars are in the safe alphabet, but the 6th check character does not match */
  checkCharMismatch: boolean;
  /** Expected 6th check character if first 5 chars are valid safe symbols */
  expectedCheckChar: string | null;
}

export function diagnoseEquipmentId(rawId: string): EquipmentIdDiagnostics {
  const upper = rawId.trim().toUpperCase();
  const validLegacyFormat = /^[0-9A-Z]{6}$/.test(upper);
  const excludedChars = findExcludedCodeChars(upper);

  if (!validLegacyFormat || excludedChars.length > 0) {
    const base5 = upper.slice(0, 5);
    const expectedCheckChar =
      base5.length === 5 && findExcludedCodeChars(base5).length === 0 && /^[0-9A-Z]{5}$/.test(base5)
        ? computeEquipmentCheckChar(base5)
        : null;
    return {
      validLegacyFormat,
      validStructured: false,
      excludedChars,
      checkCharMismatch: false,
      expectedCheckChar,
    };
  }

  const expected = computeEquipmentCheckChar(upper.slice(0, 5));
  const validStructured = expected.length === 1 && upper[5] === expected;
  return {
    validLegacyFormat: true,
    validStructured,
    excludedChars: [],
    checkCharMismatch: !validStructured,
    expectedCheckChar: expected || null,
  };
}

export function isStructuredEquipmentId(id: string): boolean {
  return diagnoseEquipmentId(id).validStructured;
}

function isTrivialRun(body3: string): boolean {
  const [a, b, c] = body3.split('');
  // Reject identical triplets (e.g. AAA, 777)
  if (a === b && b === c) return true;
  // Reject direct sequential alphabet runs (e.g. 234, CDE, FED)
  const ia = EQUIPMENT_CODE_ALPHABET.indexOf(a);
  const ib = EQUIPMENT_CODE_ALPHABET.indexOf(b);
  const ic = EQUIPMENT_CODE_ALPHABET.indexOf(c);
  if (ib - ia === 1 && ic - ib === 1) return true;
  if (ia - ib === 1 && ib - ic === 1) return true;
  // Reject direct ASCII sequential runs (e.g. 234, 678, ABC)
  const ca = a.charCodeAt(0);
  const cb = b.charCodeAt(0);
  const cc = c.charCodeAt(0);
  if (cb - ca === 1 && cc - cb === 1) return true;
  if (ca - cb === 1 && cb - cc === 1) return true;
  return false;
}

/**
 * Generates a structured 6-character code: [P1][P2][R1][R2][R3][K]
 * - P1, P2: 2-character Place prefix from the 26-char safe alphabet (or semi-random safe pair if omitted)
 * - R1, R2, R3: 3 semi-random safe characters avoiding sequential runs / triplets
 * - K: ISO 7064 Mod 27,26 check character for instant typo detection
 */
export function generateEquipmentId(
  existingIds: string[] = [],
  placePrefix?: string | null
): string {
  const existingSet = new Set(existingIds.map((id) => id.trim().toUpperCase()));
  const validPrefix = isValidPlacePrefix(placePrefix)
    ? placePrefix!.trim().toUpperCase()
    : null;

  const pickChar = () =>
    EQUIPMENT_CODE_ALPHABET.charAt(Math.floor(Math.random() * EQUIPMENT_CODE_ALPHABET.length));

  for (let attempt = 0; attempt < 250; attempt++) {
    const p = validPrefix ?? `${pickChar()}${pickChar()}`;
    const body = `${pickChar()}${pickChar()}${pickChar()}`;
    if (isTrivialRun(body)) continue;

    const base5 = `${p}${body}`;
    const check = computeEquipmentCheckChar(base5);
    const candidate = `${base5}${check}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }

  // Deterministic collision-safe fallback if random attempts exhausted
  const fallbackPrefix = validPrefix ?? 'AA';
  for (let i = 0; i < EQUIPMENT_CODE_ALPHABET.length; i++) {
    for (let j = 0; j < EQUIPMENT_CODE_ALPHABET.length; j++) {
      for (let k = 0; k < EQUIPMENT_CODE_ALPHABET.length; k++) {
        const body = `${EQUIPMENT_CODE_ALPHABET[i]}${EQUIPMENT_CODE_ALPHABET[j]}${EQUIPMENT_CODE_ALPHABET[k]}`;
        const base5 = `${fallbackPrefix}${body}`;
        const candidate = `${base5}${computeEquipmentCheckChar(base5)}`;
        if (!existingSet.has(candidate)) {
          return candidate;
        }
      }
    }
  }

  const base5 = `${fallbackPrefix}2A7`;
  return `${base5}${computeEquipmentCheckChar(base5)}`;
}

/** Legacy-compatible format check (accepts both existing legacy codes and new structured codes) */
export function isValidEquipmentId(id: string): boolean {
  return /^[0-9A-Z]{6}$/.test(id.trim().toUpperCase());
}

export function sanitizeEquipmentId(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
}

export function parseScannedEquipmentId(raw: string): string {
  const trimmed = raw.trim();
  const prefixMatch = trimmed.match(/FIREGUARD[:/ -]([0-9A-Za-z]{6})/i);
  if (prefixMatch) {
    return prefixMatch[1].toUpperCase();
  }
  const queryMatch = trimmed.match(/[?&]id=([0-9A-Za-z]{6})/i);
  if (queryMatch) {
    return queryMatch[1].toUpperCase();
  }
  return trimmed.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
}

/**
 * Computes effective operational status based on nextCheckDate while
 * preserving explicit maintenance holds (Out of Service, Needs Repair).
 */
export function computeEquipmentStatus(
  item: Equipment,
  now: Date = new Date(),
  warningDaysBeforeDue = 3
): EquipmentStatus {
  if (item.status === 'Out of Service' || item.status === 'Needs Repair') {
    return item.status;
  }

  if (!item.nextCheckDate) {
    return 'Needs Check';
  }

  const nextDate = parseISO(item.nextCheckDate);
  if (!isValid(nextDate)) {
    return item.status;
  }

  const daysRemaining = differenceInCalendarDays(nextDate, now);

  if (daysRemaining < 0) {
    return 'Overdue';
  }

  if (!item.lastCheckDate || daysRemaining <= warningDaysBeforeDue) {
    return 'Needs Check';
  }

  return 'Good';
}

export function getStatusLabel(status: EquipmentStatus | CheckOutcome | string): string {
  switch (status) {
    case 'Good':
      return 'V pořádku';
    case 'Needs Check':
      return 'Vyžaduje kontrolu';
    case 'Overdue':
      return 'Po termínu';
    case 'Needs Repair':
      return 'Vyžaduje opravu';
    case 'Out of Service':
      return 'Mimo provoz';
    default:
      return status;
  }
}

export function getStatusTextClass(status: EquipmentStatus | CheckOutcome): string {
  switch (status) {
    case 'Good':
      return 'text-emerald-700';
    case 'Needs Check':
      return 'text-amber-700';
    case 'Needs Repair':
      return 'text-orange-700';
    case 'Overdue':
      return 'text-red-700';
    case 'Out of Service':
      return 'text-slate-600';
    default:
      return 'text-slate-600';
  }
}

export function getLegacyTypeLabel(type?: EquipmentType | string): string {
  switch (type) {
    case 'Vehicle':
      return 'Vozidlo';
    case 'Personal':
      return 'Osobní výstroj';
    case 'Tool':
      return 'Nářadí';
    case 'Medical':
      return 'Zdravotnické vybavení';
    case 'Other':
      return 'Jiné';
    default:
      return 'Ostatní';
  }
}

export function formatCzechDate(isoDate: string | null, pattern = 'd. M. yyyy'): string {
  if (!isoDate) return '—';
  const parsed = parseISO(isoDate);
  if (!isValid(parsed)) return '—';
  return format(parsed, pattern, { locale: cs });
}

export function formatRelativeDue(isoDate: string | null, now: Date = new Date()): string {
  if (!isoDate) return 'Bez termínu';
  const parsed = parseISO(isoDate);
  if (!isValid(parsed)) return 'Bez termínu';

  const days = differenceInCalendarDays(parsed, now);
  if (days < -1) return `${Math.abs(days)} dnů po termínu`;
  if (days === -1) return '1 den po termínu';
  if (days === 0) return 'Kontrola dnes';
  if (days === 1) return 'Zítra';
  if (days <= 4) return `Za ${days} dny`;
  return `Za ${days} dní`;
}

export function formatIntervalDays(days: number): string {
  if (days <= 0) return 'Dle použití';
  if (days === 1) return '1 den';
  if (days >= 2 && days <= 4) return `${days} dny`;
  return `${days} dní`;
}

export function formatTaskPrimaryInterval(
  task: Pick<PeriodicalCheckTask, 'intervalDays' | 'afterEachUsage' | 'intervalLabel'>
): string | null {
  if (task.intervalDays > 0) {
    return formatIntervalDays(task.intervalDays);
  }
  if (task.intervalLabel === 'Před použitím') {
    return 'Před použitím';
  }
  if (task.afterEachUsage) {
    return null;
  }
  return task.intervalLabel || 'Před použitím';
}

export function formatTaskSchedule(
  task: Pick<PeriodicalCheckTask, 'intervalDays' | 'afterEachUsage' | 'intervalLabel'>
): string {
  const primary = formatTaskPrimaryInterval(task);
  if (primary && task.afterEachUsage) return `${primary} · Po použití`;
  if (task.afterEachUsage) return 'Po použití';
  return primary ?? 'Dle použití';
}

export function exportInventoryToCsv(
  items: Equipment[],
  stationName: string,
  categoryMap: Record<string, EquipmentCategory>,
  modelMap: Record<string, GlobalEquipmentModel>
): void {
  const headers = [
    'ID',
    'Evidenční číslo (ev.č.)',
    'Výrobní číslo',
    'Název',
    'Kategorie',
    'Globální model',
    'Umístění',
    'Stav',
    'Interval (dny)',
    'Poslední kontrola',
    'Příští kontrola',
    'Poznámky',
  ];

  const escapeCsv = (val: string | number | null | undefined) => {
    const str = String(val ?? '');
    if (/[",;\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = items.map((item) => [
    item.id,
    item.inventoryNumber ?? '',
    item.serialNumber ?? '',
    item.name,
    categoryMap[item.categoryId]?.name ?? getLegacyTypeLabel(item.type),
    modelMap[item.modelId]?.name ?? '—',
    item.location,
    getStatusLabel(item.status),
    item.maintenanceFrequency,
    formatCzechDate(item.lastCheckDate),
    formatCzechDate(item.nextCheckDate),
    item.notes ?? '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateStamp = format(new Date(), 'yyyy-MM-dd');
  const safeStation = stationName.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');

  const link = document.createElement('a');
  link.href = url;
  link.download = `fireguard-inventar-${safeStation || 'stanice'}-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
