import { describe, expect, it } from 'vitest';
import {
  bulkCheckBodySchema,
  changePasswordBodySchema,
  importCatalogCsvBodySchema,
  registerBodySchema,
} from '../server/schemas.ts';

describe('API Zod request validation schemas', () => {
  it('enforces minimum 10-character password on registration', () => {
    const tooShort = registerBodySchema.safeParse({
      name: 'Jan Novák',
      email: 'jan@jsdh.cz',
      password: 'short890',
    });
    expect(tooShort.success).toBe(false);

    const valid = registerBodySchema.safeParse({
      name: 'Jan Novák',
      email: 'jan@jsdh.cz',
      password: 'BezpecneHeslo10',
    });
    expect(valid.success).toBe(true);
  });

  it('validates changePasswordBodySchema', () => {
    expect(
      changePasswordBodySchema.safeParse({
        currentPassword: 'OldPassword123',
        newPassword: 'short',
      }).success
    ).toBe(false);

    expect(
      changePasswordBodySchema.safeParse({
        currentPassword: 'OldPassword123',
        newPassword: 'NewStrongPassword123',
      }).success
    ).toBe(true);
  });

  it('caps bulk check payloads at 500 equipment IDs', () => {
    const overLimit = Array.from({ length: 501 }, (_, i) => `CA${String(i).padStart(4, '2')}`);
    const res = bulkCheckBodySchema.safeParse({
      equipmentIds: overLimit,
      logData: {
        performedBy: 'Technik',
        notes: '',
        statusAfter: 'Good',
        completedTasks: [],
      },
    });
    expect(res.success).toBe(false);
  });

  it('caps CSV catalog imports at 200 categories', () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      id: `cat-${i}`,
      name: `Category ${i}`,
      defaultCheckIntervalDays: 30,
      defaultTasks: [],
      defaultMaintenanceNotes: '',
    }));
    expect(importCatalogCsvBodySchema.safeParse({ categories: tooMany }).success).toBe(false);
  });
});
