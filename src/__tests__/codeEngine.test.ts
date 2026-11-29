import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT_CODE_ALPHABET,
  EXCLUDED_CODE_CHARS,
  computeEquipmentCheckChar,
  diagnoseEquipmentId,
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
  it('uses an ultra-strict 26-char safe alphabet excluding all 10 lookalikes', () => {
    expect(EQUIPMENT_CODE_ALPHABET).toHaveLength(26);
    expect(new Set(EQUIPMENT_CODE_ALPHABET.split('')).size).toBe(26);
    for (const ch of EXCLUDED_CODE_CHARS) {
      expect(EQUIPMENT_CODE_ALPHABET).not.toContain(ch);
    }
  });

  it('derives human-intuitive unique Place prefixes strictly from the safe alphabet', () => {
    expect(suggestPlacePrefix('CAS 30R')).toBe('CA');
    expect(suggestPlacePrefix('DA (Dopravní automobil)')).toBe('DA');
    expect(suggestPlacePrefix('Člun')).toBe('CN');
    expect(suggestPlacePrefix('Stanice · Garáž')).toBe('GA');
    expect(suggestPlacePrefix('Technický přívěs')).toBe('TP');

    // Avoids collisions with already-used prefixes
    const second = suggestPlacePrefix('CAS 20', ['CA']);
    expect(second).not.toBe('CA');
    expect(isValidPlacePrefix(second)).toBe(true);
  });

  it('sanitizes prefixes and reports excluded ambiguous characters', () => {
    expect(sanitizePlacePrefix('s0b1')).toBe('');
    expect(sanitizePlacePrefix('člun')).toBe('CN');
    expect(findExcludedCodeChars('S081ILU5OB')).toEqual([
      'S',
      '0',
      '8',
      '1',
      'I',
      'L',
      'U',
      '5',
      'O',
      'B',
    ]);
  });

  it('generates valid structured codes matching Place prefix and avoiding collisions', () => {
    const generated: string[] = [];
    for (let i = 0; i < 60; i++) {
      const code = generateEquipmentId(generated, 'CA');
      expect(code).toHaveLength(6);
      expect(code.startsWith('CA')).toBe(true);
      expect(isStructuredEquipmentId(code)).toBe(true);
      expect(generated).not.toContain(code);
      generated.push(code);
    }
  });

  it('detects 100% of single-character typos via ISO 7064 Mod 27,26 check char', () => {
    const valid = generateEquipmentId([], 'DA');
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

  it('detects adjacent character transpositions', () => {
    const base5 = 'CA7M4';
    const valid = `${base5}${computeEquipmentCheckChar(base5)}`;
    expect(isStructuredEquipmentId(valid)).toBe(true);

    for (let pos = 0; pos < 5; pos++) {
      if (valid[pos] === valid[pos + 1]) continue;
      const chars = valid.split('');
      [chars[pos], chars[pos + 1]] = [chars[pos + 1], chars[pos]];
      const swapped = chars.join('');
      expect(isStructuredEquipmentId(swapped)).toBe(false);
    }
  });

  it('preserves legacy compatibility for older 6-char alphanumeric codes', () => {
    const diag = diagnoseEquipmentId('IDP001');
    expect(diag.validLegacyFormat).toBe(true);
    expect(diag.validStructured).toBe(false);
    expect(diag.excludedChars).toEqual(['I', '0', '1']);
    expect(isValidEquipmentId('IDP001')).toBe(true);
  });

  it('extracts equipment IDs from raw codes, prefixed QR strings, and deep-link URLs', () => {
    expect(parseScannedEquipmentId('CA7M4R')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('FIREGUARD:CA7M4R')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('https://fireguard.example.com/?id=ca7m4r')).toBe('CA7M4R');
    expect(parseScannedEquipmentId('https://fireguard.example.com/app?foo=1&id=DA9K3T')).toBe(
      'DA9K3T'
    );
  });
});
