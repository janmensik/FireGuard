import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  isSessionToken,
  needsPasswordRehash,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../lib/authCrypto.ts';
import {
  canChangeEquipmentCodeRole,
  canEditEquipmentRole,
  canManageStationRole,
  computeEquipmentStatus,
  getRoleLabel,
} from '../utils.ts';
import {
  requireEquipmentCodeChange,
  requireSpecialist,
  type AuthRequest,
} from '../middleware/auth.ts';
import type { Equipment, UserRole } from '../types.ts';

describe('Auth crypto primitives', () => {
  it('hashes and verifies passwords with async scrypt N=32768', async () => {
    const hash = await hashPassword('BezpecneHeslo2026!');
    expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(needsPasswordRehash(hash)).toBe(false);

    expect(await verifyPassword('BezpecneHeslo2026!', hash)).toBe(true);
    expect(await verifyPassword('SpatneHeslo2026!', hash)).toBe(false);
  });

  it('verifies legacy 3-part scrypt hashes and flags them for transparent rehash', async () => {
    const salt = '0123456789abcdef0123456789abcdef';
    const derived = crypto.scryptSync('LegacyPass123', salt, 64).toString('hex');
    const legacyHash = `scrypt$${salt}$${derived}`;

    expect(needsPasswordRehash(legacyHash)).toBe(true);
    expect(await verifyPassword('LegacyPass123', legacyHash)).toBe(true);
    expect(await verifyPassword('WrongPass', legacyHash)).toBe(false);
  });

  it('signs and verifies HMAC session tokens with tokenVersion and rejects tampering', () => {
    const token = signSessionToken({
      uid: 'local-abc123',
      email: 'velitel@jsdh.cz',
      tokenVersion: 3,
    });
    expect(isSessionToken(token)).toBe(true);

    const payload = verifySessionToken(token);
    expect(payload).not.toBeNull();
    expect(payload?.uid).toBe('local-abc123');
    expect(payload?.email).toBe('velitel@jsdh.cz');
    expect(payload?.tv).toBe(3);

    // Tamper signature
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
    expect(verifySessionToken(tampered)).toBeNull();
  });
});

describe('Equipment status calculation', () => {
  const baseEquipment: Equipment = {
    id: 'CA7M4R',
    name: 'Dräger PSS 4000',
    categoryId: 'cat-idp',
    modelId: 'mod-pss4000',
    lastCheckDate: '2026-05-01T08:00:00.000Z',
    nextCheckDate: '2026-05-31T08:00:00.000Z',
    maintenanceFrequency: 30,
    location: 'CAS 30R',
    status: 'Good',
    notes: '',
    createdAt: '2026-01-01T08:00:00.000Z',
  };

  it('returns Good when nextCheckDate is beyond warning window', () => {
    expect(computeEquipmentStatus(baseEquipment, new Date('2026-05-20T12:00:00.000Z'), 3)).toBe(
      'Good'
    );
  });

  it('returns Needs Check when within warningDaysBeforeDue window', () => {
    expect(computeEquipmentStatus(baseEquipment, new Date('2026-05-29T12:00:00.000Z'), 3)).toBe(
      'Needs Check'
    );
  });

  it('returns Overdue when past nextCheckDate', () => {
    expect(computeEquipmentStatus(baseEquipment, new Date('2026-06-02T12:00:00.000Z'), 3)).toBe(
      'Overdue'
    );
  });

  it('preserves explicit Needs Repair and Out of Service holds regardless of due date', () => {
    expect(
      computeEquipmentStatus(
        { ...baseEquipment, status: 'Needs Repair' },
        new Date('2026-05-10T12:00:00.000Z'),
        3
      )
    ).toBe('Needs Repair');

    expect(
      computeEquipmentStatus(
        { ...baseEquipment, status: 'Out of Service' },
        new Date('2026-05-10T12:00:00.000Z'),
        3
      )
    ).toBe('Out of Service');
  });
});

describe('RBAC permissions and middleware', () => {
  function runMiddleware(
    mw: (req: AuthRequest, res: any, next: () => void) => void,
    role: UserRole,
    stationId: string | null = 'station-01'
  ): { allowed: boolean; status?: number } {
    let allowed = false;
    let status: number | undefined;
    const req = {
      dbUser: { uid: 'u-1', role, stationId },
    } as unknown as AuthRequest;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    };
    mw(req, res, () => {
      allowed = true;
    });
    return { allowed, status };
  }

  it('prevents user (Člen jednotky) from adding, editing, deleting, or renaming equipment', () => {
    expect(getRoleLabel('user')).toBe('Člen jednotky');
    expect(canEditEquipmentRole('user')).toBe(false);
    expect(canChangeEquipmentCodeRole('user')).toBe(false);
    expect(canManageStationRole('user')).toBe(false);

    expect(runMiddleware(requireSpecialist, 'user')).toEqual({ allowed: false, status: 403 });
    expect(runMiddleware(requireEquipmentCodeChange, 'user')).toEqual({
      allowed: false,
      status: 403,
    });
  });

  it('restricts existing item code/QR changes strictly to Admin and Technik (specialist)', () => {
    expect(canEditEquipmentRole('manager')).toBe(true);
    expect(canChangeEquipmentCodeRole('manager')).toBe(false);
    expect(canChangeEquipmentCodeRole('specialist')).toBe(true);
    expect(canChangeEquipmentCodeRole('admin')).toBe(true);

    expect(runMiddleware(requireEquipmentCodeChange, 'manager')).toEqual({
      allowed: false,
      status: 403,
    });
    expect(runMiddleware(requireEquipmentCodeChange, 'specialist')).toEqual({
      allowed: true,
      status: undefined,
    });
    expect(runMiddleware(requireEquipmentCodeChange, 'admin')).toEqual({
      allowed: true,
      status: undefined,
    });
    // Without station membership, even admin/specialist cannot mutate station inventory
    expect(runMiddleware(requireEquipmentCodeChange, 'specialist', null)).toEqual({
      allowed: false,
      status: 403,
    });
  });
});
