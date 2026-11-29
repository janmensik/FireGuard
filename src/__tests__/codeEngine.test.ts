import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT_CODE_ALPHABET,
  EXCLUDED_CODE_CHARS,
  buildEquipmentCheckUrl,
  computeEquipmentCheckChar,
  diagnoseEquipmentId,
  extractEquipmentIdFromUrl,
  findExcludedCodeChars,
  generateEquipmentId,
  isStructuredEquipmentId,
  isValidEquipmentId,
  isValidPlacePrefix,
  parseScannedEquipmentId,
  sanitizePlacePrefix,
  suggestPlacePrefix,
} from '../utils.ts';

describe('Structured 6-character equipment code engine', () => {
  it('uses an ultra-strict 25-char safe alphabet allowing L while excluding 11 lookalikes (including 2, Z, U)', () => {
    expect(EQUIPMENT_CODE_ALPHABET).toHaveLength(25);
    expect(new Set(EQUIPMENT_CODE_ALPHABET.split('')).size).toBe(25);
    expect(EQUIPMENT_CODE_ALPHABET).toContain('L');
    expect(EQUIPMENT_CODE_ALPHABET).not.toContain('2');
    expect(EQUIPMENT_CODE_ALPHABET).not.toContain('Z');
    expect(EQUIPMENT_CODE_ALPHABET).not.toContain('U');
    expect(EXCLUDED_CODE_CHARS).toHaveLength(11);
    for (const ch of EXCLUDED_CODE_CHARS) {
      expect(EQUIPMENT_CODE_ALPHABET).not.toContain(ch);
    }
  });

  it('derives human-intuitive unique Place prefixes strictly from the safe alphabet', () => {
    expect(suggestPlacePrefix('CAS 30R')).toBe('CA');
    expect(suggestPlacePrefix('DA (Dopravní automobil)')).toBe('DA');
    expect(suggestPlacePrefix('Člun')).toBe('CL');
    expect(suggestPlacePrefix('Stanice · Garáž')).toBe('GA');
    expect(suggestPlacePrefix('Stanice · Sklad')).toBe('KL');
    expect(suggestPlacePrefix('Technický přívěs')).toBe('TP');

    // Avoids collisions with already-used prefixes
    const second = suggestPlacePrefix('CAS 20', ['CA']);
    expect(second).not.toBe('CA');
    expect(isValidPlacePrefix(second)).toBe(true);
  });

  it('sanitizes prefixes and reports excluded ambiguous characters (allowing L, forbidding 2, Z, U)', () => {
    expect(sanitizePlacePrefix('s0b1u2z')).toBe('');
    expect(sanitizePlacePrefix('člun')).toBe('CL');
    expect(findExcludedCodeChars('S081ILU5OB2Z')).toEqual([
      'S',
      '0',
      '8',
      '1',
      'I',
      'U',
      '5',
      'O',
      'B',
      '2',
      'Z',
    ]);
  });

  it('generates valid structured codes matching Place prefix and avoiding collisions', () => {
    const generated: string[] = [];
    for (let i = 0; i < 60; i++) {
      const code = generateEquipmentId(generated, 'CL');
      expect(code).toHaveLength(6);
      expect(code.startsWith('CL')).toBe(true);
      expect(isStructuredEquipmentId(code)).toBe(true);
      expect(generated).not.toContain(code);
      generated.push(code);
    }
  });

  it('detects 100% of single-character typos via weighted Mod 25 check char', () => {
    const valid = generateEquipmentId([], 'CL');
    for (let pos = 0; pos < 6; pos++) {
      for (const alt of EQUIPMENT_CODE_ALPHABET) {
        if (alt === valid[pos]) continue;
        const mutated = valid.slice(0, pos) + alt + valid.slice(pos + 1);
        const diag = diagnoseEquipmentId(mutated);
        expect(diag.validStructured).toBe(false);
        expect(diag.checkCharMismatch).toBe(true);
      }
    }
  });

  it('detects 100% of adjacent character transpositions across all positions', () => {
    const samples = ['CL7M4', 'CA7M4', 'KL9L3', 'DA4X9', 'TP3L7'];
    for (const base5 of samples) {
      const valid = `${base5}${computeEquipmentCheckChar(base5)}`;
      expect(isStructuredEquipmentId(valid)).toBe(true);

      for (let pos = 0; pos < 5; pos++) {
        if (valid[pos] === valid[pos + 1]) continue;
        const chars = valid.split('');
        [chars[pos], chars[pos + 1]] = [chars[pos + 1], chars[pos]];
        const swapped = chars.join('');
        expect(isStructuredEquipmentId(swapped)).toBe(false);
      }
    }
  });

  it('preserves legacy compatibility for older 6-char alphanumeric codes', () => {
    const diag = diagnoseEquipmentId('IDP001');
    expect(diag.validLegacyFormat).toBe(true);
    expect(diag.validStructured).toBe(false);
    expect(diag.excludedChars).toEqual(['I', '0', '1']);
    expect(isValidEquipmentId('IDP001')).toBe(true);
  });

  it('builds canonical /item/:id QR links and extracts IDs from URLs and raw codes', () => {
    expect(buildEquipmentCheckUrl('ca7m4r', 'https://fireguard.example.com/')).toBe(
      'https://fireguard.example.com/item/CA7M4R'
    );
    expect(extractEquipmentIdFromUrl('/item/ca7m4r', '')).toBe('CA7M4R');
    expect(extractEquipmentIdFromUrl('/item/CA7M4R/', '')).toBe('CA7M4R');
    expect(extractEquipmentIdFromUrl('/', '?id=da9k3t')).toBe('DA9K3T');
    expect(extractEquipmentIdFromUrl('/', '')).toBeNull();

    expect(parseScannedEquipmentId('CA7M4R')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('FIREGUARD:CA7M4R')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('https://fireguard.example.com/item/ca7m4r')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('https://fireguard.example.com/?id=ca7m4r')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('https://fireguard.example.com/app?foo=1&id=DA9K3T')).toBe(
      'DA9K3T'
    );
  });
});
