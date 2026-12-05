import { buildCategoriesFromJsdhoRules, JsdhoRawRule } from '../data/jsdhoDefaults';
import { EquipmentCategory } from '../types';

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
 * Detects whether a CSV file uses semicolons (common in Czech Excel exports) or commas.
 */
function detectDelimiter(text: string): ',' | ';' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;

  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semicolons += 1;
    }
  }

  return semicolons > commas ? ';' : ',';
}

/**
 * RFC 4180 compliant CSV parser supporting UTF-8 BOM, quoted fields, embedded newlines,
 * and automatic comma/semicolon delimiter detection.
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

export interface ParsedCatalogCsv {
  rules: JsdhoRawRule[];
  categories: EquipmentCategory[];
}

/**
 * Parses a global catalog CSV file into JsdhoRawRule entries and grouped EquipmentCategory objects.
 */
export function parseCatalogCsv(csvText: string): ParsedCatalogCsv {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('Soubor CSV neobsahuje hlavičku a datové řádky.');
  }

  const headers = rows[0].map((cell) => normalizeHeader(String(cell ?? '')));

  const findCol = (patterns: string[], fallbackIndex: number): number => {
    const idx = headers.findIndex((h) => patterns.some((p) => h.includes(p)));
    return idx >= 0 ? idx : fallbackIndex;
  };

  const colId = findCol(['id'], 0);
  const colCategory = findCol(['kategorie'], 1);
  const colItem = findCol(['polozka', 'komponenta', 'vybaveni'], 2);
  const colActivity = findCol(['druh kontroly', 'popis', 'cinnost'], 3);
  const colPerformer = findCol(['kdo provadi', 'provadi'], 4);
  const colIntervalLabel = findCol(['interval'], 5);
  const colPeriodDays = findCol(['perioda', 'dny'], 6);
  const colRegulation = findCol(['predpis', 'norma'], 7);
  const colNote = findCol(['poznamka'], 8);

  const rules: JsdhoRawRule[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const getCell = (idx: number) => String(row[idx] ?? '').trim();

    const kategorie = getCell(colCategory);
    const cinnost = getCell(colActivity);
    if (!kategorie || !cinnost) continue;

    const rawId = getCell(colId) || `ROW-${i}`;
    rules.push({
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

  if (rules.length === 0) {
    throw new Error(
      'Soubor CSV neobsahuje žádné platné řádky pravidel (očekávány sloupce Kategorie, Druh kontroly, Kdo provádí, Perioda).'
    );
  }

  const categories = buildCategoriesFromJsdhoRules(rules);
  return { rules, categories };
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports the current global catalog categories & default inspection rules to a CSV file
 * compatible with manual editing and re-import.
 */
export function exportCatalogToCsv(categories: EquipmentCategory[]): void {
  const header = [
    'ID',
    'Kategorie',
    'Položka / komponenta',
    'Druh kontroly / činnost',
    'Kdo provádí',
    'Interval',
    'Perioda (dny)',
    'Předpis / norma',
    'Poznámka',
  ];

  const lines: string[] = [header.map(escapeCsvCell).join(';')];

  for (const cat of categories) {
    cat.defaultTasks.forEach((task, idx) => {
      const codeMatch = task.title.trim().match(/^([A-Z0-9]{2,8}-\d{1,3})\s*:\s*(.*)$/i);
      const id = codeMatch ? codeMatch[1].toUpperCase() : `${cat.id.toUpperCase()}-${idx + 1}`;
      const activity = codeMatch ? codeMatch[2] : task.title;

      const instructionParts = (task.instructions ?? '')
        .split(' · ')
        .map((s) => s.trim())
        .filter(Boolean);

      let itemName = '';
      let regulation = '';
      const notes: string[] = [];

      for (const part of instructionParts) {
        if (part.startsWith('Předpis:')) {
          regulation = part.replace(/^Předpis:\s*/, '');
        } else if (!itemName) {
          itemName = part;
        } else {
          notes.push(part);
        }
      }

      const intervalLabel =
        task.intervalLabel ||
        (task.afterEachUsage
          ? 'Po každém použití'
          : task.intervalDays > 0
            ? `${task.intervalDays} dní`
            : 'Před každým použitím');

      lines.push(
        [
          id,
          cat.name,
          itemName,
          activity,
          task.performedByRole ?? '',
          intervalLabel,
          task.intervalDays,
          regulation,
          notes.join(' · '),
        ]
          .map(escapeCsvCell)
          .join(';')
      );
    });
  }

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'pozarni-evidence-globalni-katalog.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
