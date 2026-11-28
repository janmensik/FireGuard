import { addDays, isValid, parseISO } from 'date-fns';
import { buildCategoriesFromJsdhoRules, JsdhoRawRule } from '../data/jsdhoDefaults';
import { EquipmentCategory, SheetSyncConfig, SheetSyncInterval } from '../types';

const SYNC_CONFIG_STORAGE_KEY = 'fireguard_sheets_sync_config';

export const DEFAULT_SHEET_SYNC_CONFIG: SheetSyncConfig = {
  spreadsheetUrlOrId: '',
  spreadsheetId: '',
  spreadsheetTitle: undefined,
  sheetName: undefined,
  availableSheets: [],
  checkInterval: 'weekly',
  lastCheckedAt: null,
  lastUpdatedAt: null,
  lastContentHash: null,
  lastRowCount: undefined,
  lastCategoryCount: undefined,
};

export function readSheetSyncConfig(): SheetSyncConfig {
  try {
    const raw = localStorage.getItem(SYNC_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHEET_SYNC_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SheetSyncConfig>;
    return {
      ...DEFAULT_SHEET_SYNC_CONFIG,
      ...parsed,
      checkInterval: parsed.checkInterval === 'monthly' ? 'monthly' : 'weekly',
    };
  } catch {
    return { ...DEFAULT_SHEET_SYNC_CONFIG };
  }
}

export function saveSheetSyncConfig(config: SheetSyncConfig): SheetSyncConfig {
  localStorage.setItem(SYNC_CONFIG_STORAGE_KEY, JSON.stringify(config));
  return config;
}

/**
 * Extracts a Google Spreadsheet ID from either a full Google Sheets URL or a raw ID.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/i);
  if (idParamMatch?.[1]) {
    return idParamMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return '';
}

export function getSyncIntervalDays(interval: SheetSyncInterval): number {
  return interval === 'monthly' ? 30 : 7;
}

export function getNextScheduledSyncIso(config: SheetSyncConfig): string | null {
  if (!config.spreadsheetId || !config.lastCheckedAt) return null;
  const parsed = parseISO(config.lastCheckedAt);
  if (!isValid(parsed)) return null;
  return addDays(parsed, getSyncIntervalDays(config.checkInterval)).toISOString();
}

export function isSheetSyncDue(config: SheetSyncConfig, now: Date = new Date()): boolean {
  if (!config.spreadsheetId) return false;
  if (!config.lastCheckedAt) return true;
  const last = parseISO(config.lastCheckedAt);
  if (!isValid(last)) return true;
  const thresholdMs = getSyncIntervalDays(config.checkInterval) * 24 * 60 * 60 * 1000;
  return now.getTime() - last.getTime() >= thresholdMs;
}

/**
 * Computes a deterministic fingerprint over the parsed rules so we only overwrite
 * the global catalog when the Google Sheet content actually changed.
 */
export function computeRulesFingerprint(rules: JsdhoRawRule[]): string {
  const serialized = JSON.stringify(rules);
  let h1 = 0xdeadbeef ^ serialized.length;
  let h2 = 0x41c6ce57 ^ serialized.length;
  for (let i = 0; i < serialized.length; i++) {
    const ch = serialized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface SpreadsheetMetadata {
  title: string;
  sheetNames: string[];
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties.title`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (response.status === 403) {
    throw new Error(
      'K tabulce Google Sheets nemáte oprávnění ke čtení. Zkontrolujte sdílení tabulky pro váš Google účet.'
    );
  }
  if (response.status === 404) {
    throw new Error('Tabulka Google Sheets nebyla nalezena. Zkontrolujte zadanou URL nebo ID.');
  }
  if (!response.ok) {
    throw new Error(`Nepodařilo se načíst metadata tabulky (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const sheetNames = (data.sheets ?? [])
    .map((s) => s.properties?.title?.trim())
    .filter((t): t is string => Boolean(t));

  if (sheetNames.length === 0) {
    throw new Error('Tabulka neobsahuje žádné listy.');
  }

  return {
    title: data.properties?.title || 'Google Sheets',
    sheetNames,
  };
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parsePeriodDays(raw: string | undefined): number {
  if (!raw) return 0;
  const digitsOnly = String(raw).replace(/[\s\u00A0\u202F]/g, '').replace(/[^0-9-]/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(3650, parsed);
}

/**
 * Parses values returned by Google Sheets API v4 into JsdhoRawRule objects.
 * Supports matching columns by Czech header names with positional A–I fallback
 * matching the "Lhůtník" spreadsheet schema.
 */
export function parseSheetValuesToRules(rows: string[][]): JsdhoRawRule[] {
  if (!rows || rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((cell) => normalizeHeader(String(cell ?? '')));

  const findCol = (patterns: string[], fallbackIndex: number): number => {
    const idx = headers.findIndex((h) => patterns.some((p) => h.includes(p)));
    return idx >= 0 ? idx : fallbackIndex;
  };

  const colId = findCol(['^id', 'id'], 0);
  const colCategory = findCol(['kategorie'], 1);
  const colItem = findCol(['polozka', 'komponenta', 'vybaveni'], 2);
  const colActivity = findCol(['druh kontroly', 'popis', 'cinnost'], 3);
  const colPerformer = findCol(['kdo provadi', 'provadi'], 4);
  const colIntervalLabel = findCol(['interval'], 5);
  const colPeriodDays = findCol(['perioda', 'dny'], 6);
  const colRegulation = findCol(['predpis', 'norma'], 7);
  const colNote = findCol(['poznamka'], 8);

  const parsed: JsdhoRawRule[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const getCell = (idx: number) => String(row[idx] ?? '').trim();

    const kategorie = getCell(colCategory);
    const cinnost = getCell(colActivity);
    if (!kategorie || !cinnost) continue;

    const rawId = getCell(colId) || `ROW-${i}`;
    parsed.push({
      id: rawId,
      kategorie,
      polozka: getCell(colItem),
      cinnost,
      provadi: getCell(colPerformer),
      interval_popis: getCell(colIntervalLabel),
      perioda_dny: parsePeriodDays(getCell(colPeriodDays)),
      predpis_norma: getCell(colRegulation),
      poznamka: getCell(colNote),
    });
  }

  return parsed;
}

export interface SheetFetchResult {
  spreadsheetTitle: string;
  sheetName: string;
  availableSheets: string[];
  rules: JsdhoRawRule[];
  categories: EquipmentCategory[];
  contentHash: string;
}

export async function fetchLhunikFromGoogleSheet(
  spreadsheetId: string,
  preferredSheetName: string | undefined,
  accessToken: string
): Promise<SheetFetchResult> {
  const metadata = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);

  let targetSheet = preferredSheetName;
  if (!targetSheet || !metadata.sheetNames.includes(targetSheet)) {
    // Prefer a tab containing "lhůtník" / "lhutnik" if available, otherwise the first tab
    const lhutnikTab = metadata.sheetNames.find((name) =>
      normalizeHeader(name).includes('lhutnik')
    );
    targetSheet = lhutnikTab ?? metadata.sheetNames[0];
  }

  const escapedSheet = targetSheet.replace(/'/g, "''");
  const range = `'${escapedSheet}'!A1:I500`;
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(range)}`;

  const valuesResponse = await fetch(valuesUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (valuesResponse.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!valuesResponse.ok) {
    throw new Error(`Nepodařilo se načíst data z listu „${targetSheet}“ (HTTP ${valuesResponse.status}).`);
  }

  const payload = (await valuesResponse.json()) as { values?: string[][] };
  const rules = parseSheetValuesToRules(payload.values ?? []);
  if (rules.length === 0) {
    throw new Error(
      `List „${targetSheet}“ neobsahuje žádné platné řádky pravidel (očekávány sloupce Kategorie, Druh kontroly, Kdo provádí, Perioda).`
    );
  }

  const categories = buildCategoriesFromJsdhoRules(rules);
  const contentHash = computeRulesFingerprint(rules);

  return {
    spreadsheetTitle: metadata.title,
    sheetName: targetSheet,
    availableSheets: metadata.sheetNames,
    rules,
    categories,
    contentHash,
  };
}
