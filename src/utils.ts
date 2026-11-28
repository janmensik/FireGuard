import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import { cs } from 'date-fns/locale';
import { CheckOutcome, Equipment, EquipmentStatus, EquipmentType } from './types';

export const STATUS_PRIORITY: Record<EquipmentStatus, number> = {
  Overdue: 0,
  'Needs Repair': 1,
  'Needs Check': 2,
  'Out of Service': 3,
  Good: 4,
};

export function generateEquipmentId(existingIds: string[] = []): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const existingSet = new Set(existingIds.map((id) => id.toUpperCase()));

  for (let attempt = 0; attempt < 50; attempt++) {
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (!existingSet.has(result)) {
      return result;
    }
  }
  return Date.now().toString(36).toUpperCase().slice(-6).padStart(6, '0');
}

export function isValidEquipmentId(id: string): boolean {
  return /^[0-9A-Z]{6}$/.test(id);
}

export function sanitizeEquipmentId(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
}

export function parseScannedEquipmentId(raw: string): string {
  const trimmed = raw.trim();
  // Support FireGuard prefixed QR payload e.g. "FIREGUARD:A1B2C3"
  const prefixMatch = trimmed.match(/FIREGUARD[:/ -]([0-9A-Za-z]{6})/i);
  if (prefixMatch) {
    return prefixMatch[1].toUpperCase();
  }
  // Support URL query parameter e.g. "?id=A1B2C3"
  const queryMatch = trimmed.match(/[?&]id=([0-9A-Za-z]{6})/i);
  if (queryMatch) {
    return queryMatch[1].toUpperCase();
  }
  // Fallback to exact 6-char sanitized code
  return trimmed.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
}

/**
 * Computes effective operational status based on nextCheckDate while
 * preserving explicit maintenance holds (Out of Service, Needs Repair).
 */
export function computeEquipmentStatus(item: Equipment, now: Date = new Date()): EquipmentStatus {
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

  // Flag approaching inspections (within 3 days or never inspected yet)
  if (!item.lastCheckDate || daysRemaining <= 3) {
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

export function getTypeLabel(type: EquipmentType | string): string {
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
      return type;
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

export function exportInventoryToCsv(items: Equipment[], stationName: string): void {
  const headers = [
    'ID',
    'Název',
    'Typ',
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
    item.name,
    getTypeLabel(item.type),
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
